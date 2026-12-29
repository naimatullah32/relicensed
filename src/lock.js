/* Reads the exact versions out of a lockfile. Every reader gives a list of { eco, name, version, from }. */

const tidy = (v) => String(v ?? '').replace(/^['"]|['"]$/g, '')
/** Turns "@scope/name@1.2.3" into its two parts. */
const cut = (s) => {
  const at = s.indexOf('@', 1)
  return at < 1 ? [s, ''] : [s.slice(0, at), s.slice(at + 1)]
}
const npm = (name, version, from) => ({ eco: 'npm', name, version, from })
/** PyPI treats "Foo_Bar", "foo.bar" and "foo-bar" as one name. */
export const pyName = (s) => s.toLowerCase().replace(/[-_.]+/g, '-')
const py = (name, version, from) => ({ eco: 'pypi', name: pyName(name), version, from })

function packageLock(text) {
  const lock = JSON.parse(text)
  const out = []
  for (const [path, p] of Object.entries(lock.packages ?? {})) {
    if (!path || p.link || !p.version || !path.includes('node_modules/')) continue
    out.push(npm(p.name ?? path.slice(path.lastIndexOf('node_modules/') + 13), p.version, p.resolved))
  }
  const walk = (deps) => {
    for (const [name, d] of Object.entries(deps ?? {})) {
      const alias = /^npm:(.+)$/.exec(d.version ?? '')
      const [real, version] = alias ? cut(alias[1]) : [name, d.version]
      if (/^\d/.test(version ?? '')) out.push(npm(real, version, d.resolved))
      walk(d.dependencies)
    }
  }
  if (!lock.packages) walk(lock.dependencies)
  return out
}

function yarn(text) {
  const out = []
  for (const block of text.split(/\n(?=\S)/)) {
    const head = /^"?((?:@[^/@"]+\/)?[^@"\s]+)@(?:npm:((?:@[^/@"]+\/)?[^@"\s\d^~*<>=][^@"\s]*)@)?/.exec(block)
    const version = /^\s+version:? "?([^"\s]+)"?/m.exec(block)?.[1]
    if (!head || !version) continue
    const resolution = /^\s+resolution: "?((?:@[^/@"]+\/)?[^@"]+)@npm:/m.exec(block)?.[1]
    if (/^\s+resolution: "?[^"]*@(workspace|link|portal|file):/m.test(block)) continue
    out.push(npm(resolution ?? head[2] ?? head[1], version, /^\s+resolved "?([^"\s]+)/m.exec(block)?.[1]))
  }
  return out
}

function pnpm(text) {
  const out = []
  // pnpm 12 writes two documents into one file, each with packages of its own.
  const parts = [...text.matchAll(/^packages:[ \t]*\n([\s\S]*?)(?=^\S|(?![\s\S]))/gm)].map((m) => m[1])
  for (const [, raw] of parts.join('\n').matchAll(/^ {2}(\S.*?):\s*(?:\{.*\})?$/gm)) {
    const key = tidy(raw).replace(/\(.*$/, '').replace(/^\//, '')
    let [name, version] = cut(key)
    // Old files write "/name/1.2.3_peer@4.5.6".
    const old = /^((?:@[^/]+\/)?[^/@]+)\/(\d[^_(/]*)/.exec(key)
    if (old) [name, version] = [old[1], old[2]]
    if (/^\d/.test(version)) out.push(npm(name, version))
  }
  return out
}

function bun(text) {
  const lock = JSON.parse(text.replace(/,(\s*[}\]])/g, '$1'))
  return Object.values(lock.packages ?? {}).flatMap(([id, from]) => {
    const [name, version] = cut(id)
    return /^\d/.test(version) ? [npm(name, version, typeof from === 'string' ? from : undefined)] : []
  })
}

/** poetry.lock and uv.lock. */
function toml(text) {
  return text.split(/^\[\[package\]\]\s*$/m).slice(1).flatMap((block) => {
    const get = (key) => new RegExp(`^${key} = "([^"]+)"`, 'm').exec(block.split(/^\[/m)[0])?.[1]
    const from = /(?:registry|url) = "([^"]+)"/.exec(block)?.[1]
    return get('name') && get('version') ? [py(get('name'), get('version'), from)] : []
  })
}

const pipfile = (text) => {
  const lock = JSON.parse(text)
  return ['default', 'develop'].flatMap((part) => Object.entries(lock[part] ?? {}).flatMap(([name, p]) => (p.version ? [py(name, p.version.replace(/^==/, ''))] : [])))
}

const requirements = (text) => [...text.matchAll(/^\s*([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*===?\s*([\w.!+-]+)/gm)].map(([, name, version]) => py(name, version))

const KINDS = [
  [/(^|\/)(package-lock|npm-shrinkwrap)\.json$/, packageLock],
  [/(^|\/)yarn\.lock$/, yarn],
  [/(^|\/)pnpm-lock\.yaml$/, pnpm],
  [/(^|\/)bun\.lock$/, bun],
  [/(^|\/)(poetry|uv)\.lock$/, toml],
  [/(^|\/)Pipfile\.lock$/, pipfile],
  [/(^|\/)requirements[^/]*\.txt$/, requirements]
]
/** What git should look for. */
export const LOCKFILES = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'poetry.lock', 'uv.lock', 'Pipfile.lock', 'requirements*.txt'].map((n) => `:(glob)**/${n}`)

/** Undefined when the file can not be read, for example one with merge conflicts in it. */
export function readLock(path, text) {
  const read = KINDS.find(([fits]) => fits.test(path))?.[1]
  try {
    return read?.(text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
  } catch {
    return undefined
  }
}
