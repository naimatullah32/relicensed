import { posix } from 'node:path'
import { gunzipSync } from 'node:zlib'

/** The files of a .tgz, as a map from path to bytes. */
export function untar(tgz) {
  const tar = gunzipSync(tgz)
  const files = new Map()
  let long
  for (let at = 0; at + 512 <= tar.length; ) {
    const text = (from, size) => tar.toString('utf8', at + from, at + from + size).replace(/\0.*$/s, '')
    const name = text(0, 100)
    if (!name && !tar[at]) break
    const size = parseInt(text(124, 12).trim() || '0', 8)
    const type = String.fromCharCode(tar[at + 156])
    const body = tar.subarray(at + 512, at + 512 + size)
    if (type === 'x' || type === 'L') long = type === 'L' ? body.toString().replace(/\0.*$/s, '') : (/\d+ path=(.*)\n/.exec(body.toString())?.[1] ?? long)
    else {
      const prefix = text(257, 5) === 'ustar' ? text(345, 155) : ''
      const path = long ?? (prefix ? `${prefix}/${name}` : name)
      // Everything sits in one folder, mostly called "package".
      if (type === '0' || type === '\0') files.set(posix.normalize(path).split('/').slice(1).join('/'), body)
      long = undefined
    }
    at += 512 + Math.ceil(size / 512) * 512
  }
  return { paths: [...files.keys()], read: (p) => files.get(p)?.toString('utf8') }
}
