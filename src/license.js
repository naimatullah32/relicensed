/* What a license asks of somebody who uses the package. A rough order, not legal advice. */

export const KINDS = [
  { id: 'free', name: 'permissive', note: 'Keep the copyright notice. That is mostly all.' },
  { id: 'weak', name: 'weak copyleft', note: 'Changes to the package itself have to be shared.' },
  { id: 'strong', name: 'copyleft', note: 'Software that you give to others together with it may have to be shared under the same terms.' },
  { id: 'network', name: 'network copyleft', note: 'Even software that people only use over the internet may have to be shared.' },
  { id: 'closed', name: 'not open source', note: 'Limits who may use it or for what. Often no production use, or no competing product, without paying.' }
]
const RULES = [
  [4, /^(busl|bsl-1\.1|sspl|elastic|elv2|fsl|functional source|polyform|unlicensed$|cc-by-nc|commons.clause|prosperity|parity|business source|server side public|proprietary|commercial|sustainable use|fair.?code|confluent|timescale)|commons.clause|non-?commercial|\bproprietary\b|^licenseref-nvidia/i],
  [3, /^(agpl|gnu affero|affero|osl|eupl)/i],
  [1, /^(lgpl|mpl|epl|cddl|cpl|ms-rl|gnu lesser|gnu library|mozilla|eclipse|artistic-2|cc-by-sa|ofl)/i],
  [2, /^(gpl|gnu general|gnu gpl|cecill|sleepycat)/i],
  [0, /^(mit|isc|bsd|0bsd|apache|unlicense$|the unlicense|cc0|cc-by-\d|zlib|wtfpl|blueoak|python|psf|bsl-1\.0|boost|x11|ncsa|public domain|artistic-1|postgresql|hpnd|unicode|w3c|ruby|afl|upl|mulan|expat|new bsd|simplified bsd|3-clause|2-clause)/i]
]

/** 0 to 4 as in KINDS, or undefined for something that is not known, like "SEE LICENSE IN LICENSE.md". */
export function rank(license) {
  const s = String(license ?? '').trim().replace(/^\((.*)\)$/s, (all, inner) => (/^[^()]*(\([^()]*\)[^()]*)*$/.test(inner) ? inner : all))
  if (!s) return
  const split = (word) => {
    const out = ['']
    let deep = 0
    for (const part of s.split(/(\(|\)|\s+(?:OR|AND)\s+)/)) {
      if (part === '(') deep++
      if (part === ')') deep--
      if (!deep && new RegExp(`^\\s+${word}\\s+$`).test(part)) out.push('')
      else out[out.length - 1] += part
    }
    return out.map((x) => x.trim())
  }
  // With "OR" you may pick the easier one, with "AND" all of them count.
  for (const [word, pick] of [['OR', Math.min], ['AND', Math.max]]) {
    const parts = split(word)
    if (parts.length < 2) continue
    const known = parts.map(rank)
    return known.includes(undefined) ? undefined : pick(...known)
  }
  return RULES.find(([, fits]) => fits.test(s.replace(/^the\s+/i, '')))?.[0]
}

/** npm has had three ways to write it. */
export function ofNpm(p) {
  const one = (x) => (typeof x === 'string' ? x : (x?.type ?? x?.name))
  const l = Array.isArray(p?.license) ? p.license : p?.license ? [p.license] : (p?.licenses ?? [])
  return [l].flat().map(one).filter(Boolean).join(' OR ') || undefined
}

/** PyPI too: a proper field, a free text that can hold the whole license, and classifiers. */
export function ofPypi(info) {
  if (info?.license_expression) return info.license_expression
  const classes = (info?.classifiers ?? []).filter((c) => /^License :: (OSI Approved :: )?./.test(c) && c !== 'License :: OSI Approved').map((c) => c.split(' :: ').at(-1))
  const text = (info?.license ?? '').trim()
  if (text && text.length < 60 && !/^(see |license|unknown|other)/i.test(text) && !text.includes('\n')) return text
  if (classes.length) return classes.map((c) => /\(([\w.+-]+)\)$/.exec(c)?.[1] ?? c.replace(/ (Software )?License$/, '')).join(' OR ')
  return text ? nameOfText(text) : undefined
}

/** Which license a text is, for packages whose license field says something else or nothing. */
export function nameOfText(text) {
  const t = text.slice(0, 6000).replace(/\s+/g, ' ')
  const has = (r) => r.test(t)
  if (has(/commons clause/i)) return 'Commons Clause'
  if (has(/business source license/i)) return 'BUSL-1.1'
  if (has(/server side public license/i)) return 'SSPL-1.0'
  if (has(/functional source license/i)) return 'FSL'
  if (has(/elastic license/i)) return 'Elastic-2.0'
  if (has(/polyform/i)) return 'PolyForm'
  if (has(/sustainable use license/i)) return 'Sustainable Use License'
  if (has(/gnu affero general public license/i)) return 'AGPL-3.0'
  if (has(/gnu lesser general public license/i)) return 'LGPL'
  if (has(/gnu general public license/i)) return 'GPL'
  if (has(/mozilla public license/i)) return 'MPL-2.0'
  if (has(/apache license/i)) return 'Apache-2.0'
  if (has(/permission is hereby granted, free of charge/i)) return 'MIT'
  if (has(/permission to use, copy, modify, and\/?(or)? distribute this software/i)) return 'ISC'
  if (has(/redistribution and use in source and binary forms/i)) return 'BSD'
}
const plain = (s) => String(s ?? '').toLowerCase().replace(/^the\s+/, '').replace(/\blicen[cs]e\b|\bsoftware\b|-only|-or-later|\+$|[()]/g, '').replace(/[\s,_-]+/g, '-').replace(/^-|-$|\.0(?=$|-)/g, '').replace(/^apache-?(v?2)?$/, 'apache-2').replace(/^new-bsd|^modified-bsd|^bsd-3.*|^3-clause-bsd$/, 'bsd-3')
/** "MIT" and "MIT License" are one license, written in two ways. */
export const sameLicense = (a, b) => plain(a) === plain(b)
