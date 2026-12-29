#!/usr/bin/env node
import { parseArgs, styleText } from 'node:util'
import { KINDS, findRelicensed, rank, readProject } from './index.js'

const HELP = `relicensed finds packages whose newest version has another license than the one you use

  relicensed [folder]

  --direct       only the packages in your own package.json
  --all          also show changes that ask no more of you, like ISC to MIT
  --json         print everything as JSON
  --help

It reads your lockfile and asks the npm and PyPI registries. Nothing is installed.
Exit code 1 means that a newer version has stricter or unclear terms.`

const fail = (message) => {
  console.error(message)
  process.exit(2)
}
let args
try {
  args = parseArgs({ allowPositionals: true, options: { direct: { type: 'boolean' }, all: { type: 'boolean' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } })
} catch (e) {
  fail(e.message)
}
const { values, positionals } = args
if (values.help) {
  console.log(HELP)
  process.exit(0)
}
let project
try {
  project = readProject(positionals[0] ?? '.')
} catch (e) {
  fail(e.message)
}
const packages = values.direct ? project.packages.filter((p) => p.direct !== false) : project.packages
const r = await findRelicensed(packages, { onProgress: process.stderr.isTTY ? (n, all) => (n % 20 === 0 || n === all) && process.stderr.write(n === all ? '\r\x1b[K' : `\rAsking about ${n}/${all}`) : undefined })
const of = (...kinds) => r.changed.filter((c) => kinds.includes(c.change))

if (values.json) console.log(JSON.stringify(r, null, 2))
else {
  const paint = (style, s) => (process.stdout.isTTY || process.env.FORCE_COLOR ? styleText(style, s) : s)
  const count = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`
  const short = (l) => (l === undefined ? 'nothing said' : l.length > 48 ? `${l.slice(0, 45)}...` : l)
  console.log(`${count(packages.length, 'package')} in ${project.files.join(' and ')}.\n`)
  const show = (title, color, list, more) => {
    if (!list.length) return
    console.log(paint(['bold', color], `${title} (${list.length})`))
    for (const c of list) {
      console.log(`  ${paint('bold', `${c.name} ${c.version}`)}  ${short(c.from)} -> ${short(c.to)}${c.direct === false ? paint('dim', '  (comes in through another package)') : ''}`)
      if (!more) continue
      if (c.first) console.log(`      since ${c.first}${c.date ? `, ${c.date}` : ''}`)
      if (c.inRange) console.log(paint('red', `      your range ${c.range} already lets ${c.next} in, so the next update brings the new license`))
      else if (c.next) console.log(`      your range ${c.range} stays on the old license`)
      const kind = rank(c.to)
      if (kind > 1) console.log(`      ${KINDS[kind].name}: ${KINDS[kind].note}`)
    }
    console.log()
  }
  show('Stricter', 'red', of('stricter'), true)
  show('Read these yourself', 'yellow', of('unclear'), true)
  show('Freer', 'green', of('freer'), true)
  if (values.all) show('Changed, but asks no more of you', 'cyan', of('other'))
  else if (of('other').length) console.log(`${of('other').length} more changed to a license of the same kind, like ISC to MIT. See them with --all.`)
  if (!r.changed.length) console.log(paint('green', 'No newer version has another license.'))
  if (r.failed.length) console.log(`${count(r.failed.length, 'package')} could not be checked: ${r.failed.slice(0, 5).map((f) => `${f.name}@${f.version}`).join(', ')}${r.failed.length > 5 ? ' and more' : ''}`)
}
process.exitCode = of('stricter', 'unclear').length ? 1 : 0
