// 보관과 쓰는 곳, 블록이 많을 때 (명세 123 C12)
import fs from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { VerificationBlock } from '@rw/core/contract/verification'
import { app, makeRepo, useSampleApp } from '../../testkit.js'
import { ARCHIVE_FILE } from './archive.js'

useSampleApp()

const block = (title: string, label: string, more = '') => `> [!theorem] ${title}\n> Body of ${title}\n${more}${label && `<!-- rw-claim: ${label} -->\n`}\n`
let R = '', proj = ''
const open = async () => { R = `/api/researches/${(await app.inject({ method: 'POST', url: '/api/researches', payload: { path: proj } })).json().id}` }
const note = (name: string) => path.join(proj, `workbench/notes/${name}/note.md`)
const put = (name: string, text: string) => { fs.mkdirSync(path.dirname(note(name)), { recursive: true }); fs.writeFileSync(note(name), text) }
const list = async () => (await app.inject({ method: 'GET', url: `${R}/verification` })).json().blocks as VerificationBlock[]
const of = async (title: string) => (await list()).find((b) => b.title === title)!
const archive = ({ doc, n, kind, title, body }: VerificationBlock, on: boolean, headers = {}) => app.inject({ method: 'POST', url: `${R}/verification/archive`, headers, payload: { block: { doc, n, kind, title, body }, on } })

beforeAll(async () => {
  proj = makeRepo('archive')
  put('a', `# A\n\n${block('First', 'aa111')}${block('Second', '', '> Uses: [[#^aa111]]\n')}`)
  put('b', `# B\n\n![[A#^aa111]]\n\n${block('Third', 'cc333', '> Uses: [[A#^aa111]], [[A#^nope1]]\n')}`)
  await open()
  await app.inject({ method: 'PUT', url: '/api/plugins/verification', headers: { 'x-rw-screen': '1' }, payload: { installed: true } })
})

describe('보관', () => {
  it('참조하거나 끼워 넣은 곳을 센다', async () => {
    expect([(await of('First')).uses, (await of('Second')).uses, (await of('Third')).uses]).toEqual([3, 0, 0])
  })
  it('보관하면 표시만 붙고, 되돌리면 글과 상태가 그대로다', async () => {
    const before = await of('First'), text = fs.readFileSync(note('a'), 'utf8')
    expect((await archive(before, true)).statusCode).toBe(200)
    expect(await of('First')).toMatchObject({ archived: true, state: before.state, body: before.body })
    expect(fs.readFileSync(note('a'), 'utf8')).toBe(text)
    expect((await archive(before, false)).statusCode).toBe(200)
    expect(await of('First')).toEqual(before)
  })
  it('이름표가 없으면 붙여서 보관하고, 에이전트는 하지 못한다', async () => {
    expect((await archive(await of('Second'), true, { 'x-rw-agent': 'claude-code' })).statusCode).toBe(403)
    expect((await archive(await of('Second'), true)).statusCode).toBe(200)
    expect(await of('Second')).toMatchObject({ archived: true, label: expect.any(String) })
  })
  it('깨진 목록은 덮어쓰지 않고, 아무것도 숨기지 않는다', async () => {
    const file = path.join(proj, 'workbench', ARCHIVE_FILE), old = fs.readFileSync(file, 'utf8')
    fs.writeFileSync(file, '<<<<<<<')
    expect((await of('Second')).archived).toBeUndefined()
    expect((await archive(await of('First'), true)).statusCode).toBe(409)
    expect(fs.readFileSync(file, 'utf8')).toBe('<<<<<<<')
    fs.writeFileSync(file, old)
  })
})

it('블록 500개의 목록을 읽는다', async () => {
  proj = makeRepo('many')
  const label = (i: number) => `z${String(i).padStart(4, '0')}`
  for (let k = 0; k < 25; k++) put(`many-${k}`, `# Many ${k}\n\n${Array.from({ length: 20 }, (_, j) => { const i = k * 20 + j; return block(`M${i}`, label(i), `${i ? `> Uses: [[#^${label(i - 1)}]]\n` : ''}> #tag${i % 7} #tag${i % 11}\n`) }).join('')}`)
  await open()
  const at = performance.now(), got = (await list()).filter((b) => /^M\d/.test(b.title)), ms = performance.now() - at
  expect(got).toHaveLength(500)
  console.info(`블록 500개 · 노트 25개: 처음 ${Math.round(ms)}ms`)
  const again = performance.now()
  await list()
  console.info(`다시 ${Math.round(performance.now() - again)}ms`)
  expect(ms).toBeLessThan(10_000)
})
