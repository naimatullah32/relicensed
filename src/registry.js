import semver from 'semver'
import { nameOfText, ofNpm, ofPypi, rank } from './license.js'
import { untar } from './tar.js'

async function get(url, headers = {}) {
  for (let turn = 0; ; turn++) {
    const r = await fetch(url, { headers: { 'user-agent': 'relicensed', ...headers } }).catch((e) => ({ ok: false, status: 0, error: e.cause?.code ?? e.message }))
    if (r.ok) return r.json()
    if (r.status === 404 || turn === 2) throw Object.assign(new Error(r.status === 404 ? 'is not in the public registry, or this version is gone' : `could not be read (${r.error ?? r.status})`), { status: r.status })
    await new Promise((done) => setTimeout(done, 400 * (turn + 1)))
  }
}
const NPM = 'https://registry.npmjs.org'
const PYPI = 'https://pypi.org/pypi'
const npmPath = (name) => name.replace('/', '%2f')

/** "SEE LICENSE IN LICENSE.txt" says nothing, so the file itself is read. */
async function readFile(manifest) {
  const said = ofNpm(manifest)
  if (rank(said) !== undefined || !manifest.dist?.tarball || manifest.dist.unpackedSize > 60e6) return said
  try {
    const files = untar(Buffer.from(await (await fetch(manifest.dist.tarball)).arrayBuffer()))
    const named = /see licen[cs]e in (\S+)/i.exec(said ?? '')?.[1]
    const path = files.paths.find((p) => p === named) ?? files.paths.find((p) => /^(un)?licen[cs]e(\.\w+)?$|^copying(\.\w+)?$/i.test(p))
    return (path && nameOfText(files.read(path))) || said
  } catch {
    return said
  }
}

/** The license of the version you use and of the newest one. Two small requests for each package. */
export async function compareLatest({ eco, name, version }) {
  if (eco === 'pypi') {
    const [now, latest] = await Promise.all([get(`${PYPI}/${name}/${encodeURIComponent(version)}/json`), get(`${PYPI}/${name}/json`)])
    return { from: ofPypi(now.info), latest: latest.info.version, to: ofPypi(latest.info) }
  }
  const [now, latest] = await Promise.all([get(`${NPM}/${npmPath(name)}/${encodeURIComponent(version)}`), get(`${NPM}/${npmPath(name)}/latest`)])
  const same = now.version === latest.version
  // Where both say the same unclear thing, only the files can tell whether something changed.
  return { from: await readFile(now), latest: latest.version, to: same ? undefined : await readFile(latest) }
}

const byPython = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(/[.+-]|(?<=\d)(?=[a-z])/).map((n) => (/^\d+$/.test(n) ? Number(n) : -1)))
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/** Finds the first version with the new terms, and the newest one that your range lets in. `same` tells whether a license still counts as the old one. */
export async function history({ eco, name, version }, same, range) {
  if (eco === 'pypi') {
    const { releases } = await get(`${PYPI}/${name}/json`)
    const list = Object.keys(releases).filter((v) => /^\d+(\.\d+)*(\.post\d+)?$/.test(v) && releases[v].length).sort(byPython)
    const after = list.slice(list.indexOf(version) + 1)
    // Every version is a request of its own here, so this looks in the middle first.
    let [low, high] = [0, after.length - 1]
    while (low < high) {
      const mid = (low + high) >> 1
      if (same(ofPypi((await get(`${PYPI}/${name}/${after[mid]}/json`)).info))) low = mid + 1
      else high = mid
    }
    return { first: after[low], date: releases[after[low]]?.[0]?.upload_time_iso_8601?.slice(0, 10) }
  }
  const all = await get(`${NPM}/${npmPath(name)}`)
  const list = semver.sort(Object.keys(all.versions).filter((v) => !semver.prerelease(v) && semver.gt(v, version)))
  const first = list.find((v) => !same(ofNpm(all.versions[v])))
  const next = range && semver.validRange(range) ? semver.maxSatisfying(list, range) : undefined
  return { first, date: all.time?.[first]?.slice(0, 10), next: next ?? undefined, inRange: next ? !same(ofNpm(all.versions[next])) : false }
}
