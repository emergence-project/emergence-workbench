// 정본(확인한 노트)의 보호와 ✓ (명세 156 C2 · C18 · C19): 개념노트와 프로젝트 노트가 같다
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import YAML from 'yaml'
import { buildApp } from './app.js'
import { bodyHash, splitFrontmatter } from './conceptNotes.js'
import { hashOf, localDate } from './fsutil.js'
import { writtenText } from './mcpConceptEdit.js'
import { listNotes } from './noteList.js'
import { fixture } from './testkit.js'
import { Workbench } from './workbench.js'

const RID = 'sample-research'
const OLD = '2026-10-01'
const BODY = '# Lemma\n\nAlpha.\n\nBeta.\n'
const FILE = 'workbench/notes/canon/note.md'

let tmp: string, app: ReturnType<typeof buildApp>
const conceptPath = () => path.join(tmp, 'library/concepts/canon.md')
const notePath = () => path.join(tmp, RID, FILE)
const yamlPath = () => path.join(tmp, RID, 'workbench/notes/canon/note.yaml')
const get = async (url: string) => (await app.inject({ method: 'GET', url })).json()
const row = () => listNotes(new Workbench(path.join(tmp, RID, 'workbench')), true).find((n) => n.file === FILE)!

/** 노트의 두 갈래: 확인한 본문은 checkedBody, 지금 본문은 BODY */
const kinds = {
  개념노트: {
    target: { kind: 'concept', id: 'canon' },
    put: (checkedBody: string) => fs.writeFileSync(conceptPath(), `---\n${YAML.stringify({ title: 'Lemma', checked: { at: OLD, hash: bodyHash(checkedBody) } })}---\n${BODY}`),
    text: () => splitFrontmatter(fs.readFileSync(conceptPath(), 'utf8')).body.trimStart(),
    hash: async () => (await get('/api/concepts/canon')).hash as string,
    checked: () => (splitFrontmatter(fs.readFileSync(conceptPath(), 'utf8')).fm as { checked?: unknown }).checked,
    kept: {},
  },
  '프로젝트 노트': {
    target: { kind: 'note', rid: RID, file: FILE },
    put: (checkedBody: string) => {
      fs.mkdirSync(path.dirname(notePath()), { recursive: true })
      fs.writeFileSync(notePath(), BODY)
      fs.writeFileSync(yamlPath(), YAML.stringify({ name: 'Lemma', checked: { at: OLD, hash: bodyHash(checkedBody) } }))
    },
    text: () => fs.readFileSync(notePath(), 'utf8'),
    hash: async () => hashOf(fs.readFileSync(notePath(), 'utf8')),
    checked: () => (YAML.parse(fs.readFileSync(yamlPath(), 'utf8')) as { checked?: unknown }).checked,
    // 프로젝트 노트는 제안을 승인해 확인한 날만 옮길 때, 기댄 글을 견주던 날을 남긴다 (C31, leanChanges.test.ts)
    kept: { leansAt: OLD },
  },
}

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-canon-'))
  fs.mkdirSync(path.join(tmp, 'library/concepts'), { recursive: true })
  fs.cpSync(fixture, path.join(tmp, RID), { recursive: true, filter: (s) => !s.includes('.build') })
  fs.mkdirSync(path.join(tmp, RID, '.git'), { recursive: true })
  fs.mkdirSync(path.join(tmp, 'config'))
  fs.writeFileSync(path.join(tmp, 'config/config.yaml'), `library: ${path.join(tmp, 'library')}\nresearches: []\n`)
  app = buildApp({ configDir: path.join(tmp, 'config') })
  expect((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: path.join(tmp, RID) } })).statusCode).toBe(200)
})
afterEach(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }) })

const suggest = async (k: (typeof kinds)[keyof typeof kinds], old: string, next: string) =>
  (await app.inject({ method: 'POST', url: '/api/agent-edits/write', payload: { target: k.target, baseHash: await k.hash(), edits: [{ old, new: next }], agent: 'claude' } })).json()
const decide = async (payload: Record<string, unknown>) => {
  const [s] = (await get('/api/agent-edits')).suggestions as { id: string }[]
  return app.inject({ method: 'POST', url: '/api/agent-edits/suggestions', payload: { id: s!.id, ...payload } })
}

describe.each(Object.entries(kinds))('확인한 %s', (_name, k) => {
  it('에이전트가 고치면 파일은 그대로이고 제안이 된다', async () => {
    k.put(BODY)
    expect(await suggest(k, 'Alpha.', 'Alpha!')).toMatchObject({ ok: true, changes: 0, suggested: 1 })
    expect(k.text()).toBe(BODY)
  })
  it('문단 끝의 빈칸이나 빈 줄만 바꾸면 제안도 없고 파일도 그대로다. 다른 문단의 제안과 함께 와도 같다', async () => {
    k.put(BODY)
    for (const [old, next] of [['Alpha.', 'Alpha. '], ['Alpha.\n\n', 'Alpha.\n\n\n']] as const) {
      const r = await suggest(k, old, next)
      expect(r).toMatchObject({ ok: true, hash: await k.hash(), changes: 0 })
      expect(r.suggested).toBeUndefined()
      expect(writtenText(r, await k.hash())).toMatch(/^Nothing changed/)
      expect(k.text()).toBe(BODY)
    }
    expect(await suggest(k, 'Alpha.\n\nBeta.', 'Alpha. \n\nBeta!')).toMatchObject({ changes: 0, suggested: 1 })
    expect(k.text()).toBe(BODY)
  })
  it('제안을 승인하면 ✓가 남고 확인한 날이 오늘이 된다. 다음 고침도 제안이다', async () => {
    k.put(BODY)
    await suggest(k, 'Alpha.', 'Alpha!')
    expect((await decide({ take: true })).statusCode).toBe(200)
    const next = BODY.replace('Alpha.', 'Alpha!')
    expect(k.text()).toBe(next)
    expect(k.checked()).toEqual({ at: localDate(), hash: bodyHash(next), ...k.kept })
    expect(await suggest(k, 'Beta.', 'Beta!')).toMatchObject({ changes: 0, suggested: 1 })
    expect(k.text()).toBe(next)
  })
  it('거절하면 확인한 날이 그대로다', async () => {
    k.put(BODY)
    await suggest(k, 'Alpha.', 'Alpha!')
    expect((await decide({ take: false })).statusCode).toBe(200)
    expect(k.checked()).toEqual({ at: OLD, hash: bodyHash(BODY) })
  })
  it('「확인 뒤 고침」이어도 제안이 되고, 승인해도 ✓가 다시 붙지 않는다', async () => {
    k.put('# Lemma\n\nOlder.\n')
    expect(await suggest(k, 'Alpha.', 'Alpha!')).toMatchObject({ changes: 0, suggested: 1 })
    expect(k.text()).toBe(BODY)
    expect((await decide({ take: true })).statusCode).toBe(200)
    expect(k.checked()).toEqual({ at: OLD, hash: bodyHash('# Lemma\n\nOlder.\n') })
    expect(await suggest(k, 'Beta.', 'Beta!')).toMatchObject({ changes: 0, suggested: 1 })
  })
})

describe('노트 목록의 확인 (C1)', () => {
  it('확인한 노트는 ok와 확인한 날, 본문을 고치면 changed, 확인 전이면 칸이 없다', () => {
    kinds['프로젝트 노트'].put(BODY)
    expect(row()).toMatchObject({ review: 'ok', reviewedAt: OLD })
    fs.writeFileSync(notePath(), `${BODY}\nMine.\n`)
    expect(row()).toMatchObject({ review: 'changed', reviewedAt: OLD })
    fs.writeFileSync(yamlPath(), 'name: Lemma\n')
    const plain = row()
    expect('review' in plain || 'reviewedAt' in plain).toBe(false)
  })
})
