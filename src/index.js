import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { KINDS, rank, sameLicense } from './license.js'
import { readLock } from './lock.js'
import { compareLatest, history } from './registry.js'
export { KINDS, rank, sameLicense } from './license.js'

const FILES = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'uv.lock', 'poetry.lock', 'Pipfile.lock', 'requirements.txt']

/** The packages of a project, and the ranges that its package.json asks for. */
export function readProject(root) {
  const files = FILES.filter((f) => existsSync(join(root, f)))
  if (!files.length) throw new Error(`There is no lockfile in ${root}. Known are ${FILES.join(', ')}.`)
  const seen = new Map()
  for (const f of files) {
    const list = readLock(f, readFileSync(join(root, f), 'utf8'))
    if (!list) throw new Error(`${f} can not be read`)
    for (const { eco, name, version } of list) seen.set(`${eco} ${name}@${version}`, { eco, name, version })
  }
  const manifest = existsSync(join(root, 'package.json')) ? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) : {}
  const ranges = { ...manifest.peerDependencies, ...manifest.optionalDependencies, ...manifest.devDependencies, ...manifest.dependencies }
  return { files, packages: [...seen.values()].map((p) => ({ ...p, range: p.eco === 'npm' ? ranges[p.name] : undefined, direct: p.eco === 'npm' ? Object.hasOwn(ranges, p.name) : undefined })) }
}

/** stricter, freer, unclear, or other for a change between two licenses of the same kind. */
export function judge(from, to) {
  if (sameLicense(from, to)) return
  const [a, b] = [rank(from), rank(to)]
  if (b === undefined) return 'unclear'
  // Many old versions name no license at all. That is only worth a look if the new one asks for something.
  if (a === undefined) return b > 1 ? 'unclear' : 'other'
  return b > a ? 'stricter' : b < a ? 'freer' : 'other'
}

/** Compares every package with its newest version. */
export async function findRelicensed(packages, { onProgress } = {}) {
  const changed = []
  const failed = []
  const kinds = {}
  const queue = [...packages]
  let done = 0
  const work = async () => {
    for (let p; (p = queue.shift()); ) {
      try {
        const { from, to, latest } = await compareLatest(p)
        const kind = KINDS[rank(from)]?.id ?? 'unknown'
        kinds[kind] = (kinds[kind] ?? 0) + 1
        const change = latest !== p.version && judge(from, to)
        if (change) changed.push({ ...p, from, to, latest, change, ...(await history(p, (l) => judge(from, l) !== change, p.range).catch(() => ({}))) })
      } catch (e) {
        failed.push({ ...p, why: e.message })
      }
      onProgress?.(++done, packages.length)
    }
  }
  await Promise.all(Array.from({ length: 16 }, work))
  const order = ['stricter', 'unclear', 'freer', 'other']
  changed.sort((a, b) => order.indexOf(a.change) - order.indexOf(b.change) || Number(b.inRange ?? 0) - Number(a.inRange ?? 0) || Number(b.direct ?? 0) - Number(a.direct ?? 0) || a.name.localeCompare(b.name))
  return { changed, failed, kinds }
}
