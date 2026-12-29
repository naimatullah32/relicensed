import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { findRelicensed, judge, rank, readProject, sameLicense } from '../src/index.js'
import { nameOfText, ofNpm, ofPypi } from '../src/license.js'

const made = []
after(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })))

test('puts licenses in order', () => {
  const groups = [
    ['MIT', 'ISC', 'BSD-3-Clause', 'Apache-2.0', 'BlueOak-1.0.0', 'Unlicense', '0BSD', 'BSL-1.0', 'Python-2.0', 'The MIT License', 'CC-BY-4.0'],
    ['LGPL-2.1-only', 'MPL-2.0', 'EPL-2.0'],
    ['GPL-3.0-or-later', 'GPLv2'],
    ['AGPL-3.0-only', 'OSL-3.0'],
    ['BUSL-1.1', 'SSPL-1.0', 'Elastic-2.0', 'FSL-1.1-Apache-2.0', 'UNLICENSED', 'PolyForm-Noncommercial-1.0.0', 'CC-BY-NC-4.0', 'Other/Proprietary', 'LicenseRef-NVIDIA-Proprietary']
  ]
  groups.forEach((list, n) => list.forEach((l) => assert.equal(rank(l), n, l)))
  for (const l of [undefined, '', 'SEE LICENSE IN LICENSE.md', 'Custom']) assert.equal(rank(l), undefined)
})

test('with OR the easier one counts, with AND the harder one', () => {
  assert.equal(rank('(MIT OR GPL-3.0)'), 0)
  assert.equal(rank('MIT AND GPL-3.0'), 2)
  assert.equal(rank('(MIT OR AGPL-3.0) AND LGPL-3.0'), 1)
  assert.equal(rank('GPL-2.0 OR Custom'), undefined)
})

test('reads every way in which npm and PyPI write it', () => {
  assert.equal(ofNpm({ license: { type: 'MIT' } }), 'MIT')
  assert.equal(ofNpm({ licenses: [{ type: 'MIT' }, { type: 'GPL-2.0' }] }), 'MIT OR GPL-2.0')
  assert.equal(ofNpm({}), undefined)
  assert.equal(ofPypi({ license_expression: '0BSD', license: 'x' }), '0BSD')
  assert.equal(ofPypi({ license: '', classifiers: ['License :: OSI Approved :: GNU Affero General Public License v3 (AGPLv3)'] }), 'AGPLv3')
  assert.equal(ofPypi({ license: 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software, and so on' }), 'MIT')
  assert.equal(nameOfText('Business Source License 1.1\n\nParameters'), 'BUSL-1.1')
})

test('knows two spellings of one license', () => {
  for (const [a, b] of [['MIT', 'MIT License'], ['Apache-2.0', 'Apache 2.0'], ['Apache-2.0', 'Apache License 2.0'], ['GPL-3.0', 'GPL-3.0-only'], ['BSD-3-Clause', 'New BSD License']]) assert.ok(sameLicense(a, b), `${a} ${b}`)
  for (const [a, b] of [['MIT', 'ISC'], ['GPL-2.0', 'GPL-3.0'], ['GPL-3.0', 'LGPL-3.0'], ['BSD-2-Clause', 'BSD-3-Clause']]) assert.ok(!sameLicense(a, b), `${a} ${b}`)
})

test('judges a change', () => {
  assert.deepEqual([['MIT', 'AGPL-3.0'], ['LGPL-2.1', 'MIT'], ['ISC', 'MIT'], ['MIT', 'SEE LICENSE IN X'], [undefined, 'MIT'], [undefined, 'BUSL-1.1'], ['MIT', 'MIT License']].map(([a, b]) => judge(a, b)), ['stricter', 'freer', 'other', 'unclear', 'other', 'unclear', undefined])
})

/** A registry with a few packages, in place of the real one. */
function tgz(path, text) {
  const head = Buffer.alloc(512)
  head.write(`package/${path}`)
  head.write(Buffer.byteLength(text).toString(8).padStart(11, '0'), 124)
  head.write('0', 156)
  return gzipSync(Buffer.concat([head, Buffer.from(text.padEnd(Math.ceil(text.length / 512) * 512, '\0')), Buffer.alloc(1024)]))
}
const npm = {
  parser: { '1.0.0': 'MIT', '1.0.5': 'MIT', '2.0.0-beta.1': 'AGPL-3.0', '2.0.0': 'AGPL-3.0', '2.1.0': 'AGPL-3.0' },
  tool: { '2.0.0': 'BSD-3-Clause', '2.1.0': 'BSD-3-Clause', '2.1.1': 'FSL-1.1-MIT', '2.2.0': 'FSL-1.1-MIT' },
  quiet: { '1.0.0': 'ISC', '2.0.0': 'MIT' },
  same: { '1.0.0': 'MIT', '2.0.0': 'MIT' },
  file: { '1.0.0': 'MIT', '2.0.0': 'SEE LICENSE IN TERMS.txt' }
}
const pypi = { chars: { '5.2.0': 'LGPL', '6.0.0': 'LGPL', '7.0.0': 'MIT', '7.1.0': '0BSD' } }
globalThis.fetch = async (url) => {
  const { pathname } = new URL(url)
  const answer = (body) => ({ ok: true, status: 200, json: async () => body, arrayBuffer: async () => body })
  if (pathname.endsWith('.tgz')) return answer(tgz('TERMS.txt', 'Business Source License 1.1'))
  const [first, name, version] = pathname.startsWith('/pypi/') ? pathname.slice(1).split('/') : ['', ...pathname.slice(1).split('/')]
  const all = (first ? pypi : npm)[name]
  const versions = Object.keys(all ?? {})
  const latest = versions.at(-1)
  const pick = version === 'latest' || version === 'json' ? latest : version
  if (!all || (version && !all[pick])) return { ok: false, status: 404 }
  if (first) return answer({ info: { version: pick, license: all[pick] }, releases: Object.fromEntries(versions.map((v) => [v, [{ upload_time_iso_8601: '2026-03-04T00:00:00Z' }]])) })
  const one = (v) => ({ version: v, license: all[v], dist: { tarball: `https://registry.npmjs.org/${name}/-/${v}.tgz` } })
  return answer(version ? one(pick) : { versions: Object.fromEntries(versions.map((v) => [v, one(v)])), time: Object.fromEntries(versions.map((v) => [v, '2026-01-02T00:00:00Z'])) })
}
const ask = async (name, version, range, eco = 'npm') => {
  const { changed, failed } = await findRelicensed([{ eco, name, version, range }])
  return changed[0] ?? failed[0]
}

test('finds the version that changed it, and whether your range lets it in', async () => {
  const p = await ask('parser', '1.0.0', '^1.0.0')
  assert.deepEqual([p.change, p.from, p.to, p.first, p.date, p.next, p.inRange], ['stricter', 'MIT', 'AGPL-3.0', '2.0.0', '2026-01-02', '1.0.5', false])
  const t = await ask('tool', '2.0.0', '^2.0.0')
  assert.deepEqual([t.change, t.first, t.next, t.inRange], ['stricter', '2.1.1', '2.2.0', true])
})

test('searches PyPI for the first version with the new terms', async () => {
  const c = await ask('chars', '5.2.0', undefined, 'pypi')
  assert.deepEqual([c.change, c.to, c.first, c.date], ['freer', '0BSD', '7.0.0', '2026-03-04'])
})

test('reads the file when the license field only points to it', async () => {
  const f = await ask('file', '1.0.0', '*')
  assert.deepEqual([f.change, f.to], ['stricter', 'BUSL-1.1'])
})

test('is quiet about small changes, and says what it could not check', async () => {
  assert.equal((await ask('quiet', '1.0.0')).change, 'other')
  assert.equal(await ask('same', '1.0.0'), undefined)
  assert.match((await ask('ours', '1.0.0')).why, /not in the public registry/)
})

test('takes packages and ranges from a project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'relicensed-'))
  made.push(dir)
  assert.throws(() => readProject(dir), /no lockfile/)
  writeFileSync(join(dir, 'package.json'), '{"dependencies":{"a":"^1.0.0"}}')
  writeFileSync(join(dir, 'package-lock.json'), '{"packages":{"":{},"node_modules/a":{"version":"1.2.0"},"node_modules/b":{"version":"2.0.0"}}}')
  writeFileSync(join(dir, 'requirements.txt'), 'My_Lib==3.0\n')
  assert.deepEqual(readProject(dir).packages, [{ eco: 'npm', name: 'a', version: '1.2.0', range: '^1.0.0', direct: true }, { eco: 'npm', name: 'b', version: '2.0.0', range: undefined, direct: false }, { eco: 'pypi', name: 'my-lib', version: '3.0', range: undefined, direct: undefined }])
  const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.js', import.meta.url)), ...a], { encoding: 'utf8' })
  assert.equal(run('--help').status, 0)
  assert.equal(run(join(dir, 'nothing')).status, 2)
})
