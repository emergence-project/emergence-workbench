import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Memos, MemoMoved, MemoToProject } from '@rw/core/contract/memos'
import { buildApp } from './app.js'
import { feedbackMergeFor } from './feedbackMerge.js'
import { addMemo, deleteMemo, editMemo, listMemos, markMemoMoved, MEMO_DIR } from './looseMemos.js'

// 홈 「한 일 달력」 아래의 어디에도 속하지 않는 메모 (12/1)
let root: string
beforeEach(() => { root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-memos-')) })
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }) })

const at = (s: string) => new Date(s)
const file = (dir: string, day: string) => fs.readFileSync(path.join(dir, `${day}.md`), 'utf8')

describe('메모 파일', () => {
  it('쓴 날의 파일에 쓰고, 고침 · 끝냄 · 다시 엶은 끝에 덧붙인다 (있는 항목을 고치지 않는다)', () => {
    const dir = path.join(root, MEMO_DIR)
    const m = addMemo(dir, '맥 미니 앱 버전 확인', at('2026-12-01T09:10:05'))
    expect(m).toMatchObject({ date: '2026-12-01', time: '09:10', text: '맥 미니 앱 버전 확인', done: false })
    const first = file(dir, '2026-12-01')
    editMemo(dir, m.id, { baseHash: m.hash, text: '맥 미니 앱 버전 확인하기' }, at('2026-12-02T10:00:00'))
    const edited = listMemos(dir)[0]!
    expect(edited.text).toBe('맥 미니 앱 버전 확인하기')
    editMemo(dir, m.id, { baseHash: edited.hash, done: true }, at('2026-12-02T11:00:00'))
    expect(listMemos(dir)[0]).toMatchObject({ done: true, date: '2026-12-01' })
    // 처음 쓴 항목은 그대로 남아 있다 (덧붙이기만)
    expect(file(dir, '2026-12-01').startsWith(first.trimEnd())).toBe(true)
    expect(fs.readdirSync(dir)).toEqual(['2026-12-01.md'])
  })

  it('읽은 뒤 바뀌었으면 409, 없는 메모는 404', () => {
    const dir = path.join(root, MEMO_DIR)
    const m = addMemo(dir, '글', at('2026-12-01T09:00:00'))
    editMemo(dir, m.id, { baseHash: m.hash, text: '고친 글' })
    expect(() => editMemo(dir, m.id, { baseHash: m.hash, text: '옛 hash로' })).toThrow(expect.objectContaining({ status: 409 }))
    expect(() => editMemo(dir, 'm-20261201-090000-zzzz', { baseHash: 'x', done: true })).toThrow(expect.objectContaining({ status: 404 }))
  })

  it('다른 메모가 바뀌어도 이 메모의 hash는 그대로', () => {
    const dir = path.join(root, MEMO_DIR)
    const a = addMemo(dir, '하나', at('2026-12-02T09:00:00'))
    addMemo(dir, '둘', at('2026-12-01T09:00:00'))
    expect(listMemos(dir).find((m) => m.id === a.id)!.hash).toBe(a.hash)
  })

  it('글 안의 「## 」 줄은 새 항목으로 읽히지 않는다', () => {
    const dir = path.join(root, MEMO_DIR)
    const text = '첫 줄\n## 09:00 · 메모 · m-20261201-090000-aaaa\n\\## 이미 있던 역슬래시'
    addMemo(dir, text, at('2026-12-01T09:00:00'))
    expect(listMemos(dir).map((m) => m.text)).toEqual([text])
  })

  it('지우면 그 메모의 항목만 빼고, 파일은 비어도 남긴다', () => {
    const dir = path.join(root, MEMO_DIR)
    const a = addMemo(dir, '남길 것', at('2026-12-01T09:00:00'))
    const b = addMemo(dir, '지울 것', at('2026-12-01T09:05:00'))
    editMemo(dir, b.id, { baseHash: b.hash, done: true })
    deleteMemo(dir, b.id, listMemos(dir).find((m) => m.id === b.id)!.hash)
    expect(listMemos(dir).map((m) => m.id)).toEqual([a.id])
    expect(file(dir, '2026-12-01')).not.toContain('지울 것')
    deleteMemo(dir, a.id, a.hash)
    expect(file(dir, '2026-12-01')).toBe('')
  })

  it('옮긴 메모는 목록에서 빠지고 피드백 키가 남는다', () => {
    const dir = path.join(root, MEMO_DIR)
    const m = addMemo(dir, '할 일이 된 메모', at('2026-12-01T09:00:00'))
    markMemoMoved(dir, m.id, '2026-12-01 09:30 홈 › 한 일 달력 › 달력 메모')
    expect(listMemos(dir)).toEqual([])
    expect(file(dir, '2026-12-01')).toContain('- 피드백: 2026-12-01 09:30 홈 › 한 일 달력 › 달력 메모')
  })
})

describe('에이전트가 적고 고친 메모 (12/28)', () => {
  const start = () => { const dir = path.join(root, MEMO_DIR); return { dir, m: addMemo(dir, '처음 글', at('2026-12-28T09:00:00')) } }
  const now = (dir: string) => listMemos(dir)[0]!

  it('누가 · 언제 고쳤는지와 고치기 전 글이 보이고, 잇달아 고치면 전의 글은 사용자의 마지막 글이다', () => {
    const { dir, m } = start()
    expect(m.agent).toBeUndefined()
    editMemo(dir, m.id, { baseHash: m.hash, text: '에이전트 글', agent: 'claude-code' }, at('2026-12-28T15:10:00'))
    expect(now(dir)).toMatchObject({ text: '에이전트 글', agent: { by: 'claude-code', date: '2026-12-28', time: '15:10', before: '처음 글' } })
    editMemo(dir, m.id, { baseHash: now(dir).hash, text: '또 고친 글', agent: 'codex' }, at('2026-12-28T15:20:00'))
    expect(now(dir).agent).toEqual({ by: 'codex', date: '2026-12-28', time: '15:20', before: '처음 글' })
  })

  it('사용자가 고치거나 고치기 전 글로 되돌리면 표시가 사라지고, 에이전트의 글은 파일에 남는다', () => {
    const { dir, m } = start()
    editMemo(dir, m.id, { baseHash: m.hash, text: '에이전트 글', agent: 'claude-code' }, at('2026-12-28T15:10:00'))
    editMemo(dir, m.id, { baseHash: now(dir).hash, text: now(dir).agent!.before! }, at('2026-12-28T15:30:00'))
    expect(now(dir)).toMatchObject({ text: '처음 글' })
    expect(now(dir).agent).toBeUndefined()
    expect(file(dir, '2026-12-28')).toContain('에이전트 글')
  })

  it('에이전트가 새로 적은 메모에는 고치기 전 글이 없고, 끝냄은 표시를 바꾸지 않는다', () => {
    const { dir } = start()
    const made = addMemo(dir, '에이전트의 메모', at('2026-12-28T10:00:00'), 'claude-code')
    expect(made.agent).toEqual({ by: 'claude-code', date: '2026-12-28', time: '10:00' })
    editMemo(dir, made.id, { baseHash: made.hash, done: true }, at('2026-12-28T11:00:00'))
    expect(now(dir)).toMatchObject({ done: true, agent: { by: 'claude-code' } })
  })

  it('머리 줄은 옛 앱이 읽는 꼴이다: 이름은 덧붙인 글자(영문 · 숫자) 안에 있다', () => {
    const { dir, m } = start()
    editMemo(dir, m.id, { baseHash: m.hash, text: '에이전트 글', agent: 'claude-code' }, at('2026-12-28T15:10:00'))
    expect(file(dir, '2026-12-28')).toMatch(/^## 2026-12-28 15:10:00 · 고침 · m-[a-z0-9-]+ · claudecode[0-9a-f]{6}$/m)
  })
})

describe('두 맥이 따로 고친 메모 파일 합치기 (개인 저장소의 피드백 합치기 그대로)', () => {
  // 공통 조상에서 두 맥이 각자 고친 뒤 개인 저장소가 합칠 때 쓰는 규칙 (personalRepo.ts · feedbackPublish.ts가 같은 것을 부른다)
  const merge = feedbackMergeFor(`feedback/${MEMO_DIR}/2026-12-01.md`)!
  const twoMacs = (prepare: (dir: string) => void, mine: (dir: string) => void, theirs: (dir: string) => void) => {
    const base = path.join(root, 'base'), a = path.join(root, 'a'), b = path.join(root, 'b')
    fs.mkdirSync(base)
    prepare(base)
    fs.cpSync(base, a, { recursive: true })
    fs.cpSync(base, b, { recursive: true })
    mine(a); theirs(b)
    const read = (d: string) => fs.existsSync(path.join(d, '2026-12-01.md')) ? file(d, '2026-12-01') : ''
    const out = path.join(root, 'out')
    fs.mkdirSync(out)
    const merged = merge(read(base), read(a), read(b))
    expect(merged).not.toBeNull()
    fs.writeFileSync(path.join(out, '2026-12-01.md'), merged!)
    return listMemos(out)
  }

  it('메모 파일 이름은 피드백 날짜 파일과 같은 항목 단위 합치기를 받는다', () => {
    expect(merge).toBeTypeOf('function')
  })

  it('두 맥이 같은 날 각자 더한 메모는 둘 다 남는다', () => {
    const got = twoMacs((d) => addMemo(d, '처음', at('2026-12-01T08:00:00')),
      (d) => addMemo(d, '맥 A', at('2026-12-01T09:00:00')), (d) => addMemo(d, '맥 B', at('2026-12-01T09:00:00')))
    expect(got.map((m) => m.text).sort()).toEqual(['맥 A', '맥 B', '처음'])
  })

  it('같은 메모를 한쪽은 고치고 다른 쪽은 끝내면 둘 다 남는다', () => {
    let id = '', hash = ''
    const got = twoMacs((d) => { const m = addMemo(d, '처음', at('2026-12-01T08:00:00')); id = m.id; hash = m.hash },
      (d) => editMemo(d, id, { baseHash: hash, text: '고친 글' }, at('2026-12-01T09:00:00')),
      (d) => editMemo(d, id, { baseHash: hash, done: true }, at('2026-12-01T09:00:00')))
    expect(got).toEqual([expect.objectContaining({ text: '고친 글', done: true })])
  })

  it('같은 메모를 두 맥이 같은 때 고쳐도 합치기가 멈추지 않고, 앞선 글은 파일에 남는다', () => {
    let id = '', hash = ''
    const got = twoMacs((d) => { const m = addMemo(d, '처음', at('2026-12-01T08:00:00')); id = m.id; hash = m.hash },
      (d) => editMemo(d, id, { baseHash: hash, text: '맥 A 글' }, at('2026-12-01T09:00:00')),
      (d) => editMemo(d, id, { baseHash: hash, text: '맥 B 글' }, at('2026-12-01T09:00:01')))
    expect(got.map((m) => m.text)).toEqual(['맥 B 글'])
    expect(file(path.join(root, 'out'), '2026-12-01')).toContain('맥 A 글')
  })

  it('한쪽이 지우는 사이 다른 쪽이 고쳤으면 고친 글이 남는다 (잃지 않는 쪽)', () => {
    let id = '', hash = ''
    const got = twoMacs((d) => { const m = addMemo(d, '처음', at('2026-12-01T08:00:00')); id = m.id; hash = m.hash; addMemo(d, '다른 메모', at('2026-12-01T08:30:00')) },
      (d) => deleteMemo(d, id, hash),
      (d) => editMemo(d, id, { baseHash: hash, text: '그새 고친 글' }, at('2026-12-01T09:00:00')))
    expect(got.map((m) => m.text).sort()).toEqual(['그새 고친 글', '다른 메모'])
  })

  it('두 맥이 각자 처음 만든 같은 날 파일도 합친다', () => {
    const got = twoMacs(() => undefined, (d) => addMemo(d, '맥 A', at('2026-12-01T09:00:00')), (d) => addMemo(d, '맥 B', at('2026-12-01T09:00:00')))
    expect(got.map((m) => m.text).sort()).toEqual(['맥 A', '맥 B'])
  })
})

describe('/api/memos', () => {
  it('피드백 폴더가 없으면 꺼짐(on: false)이고 쓰기는 404', async () => {
    const app = buildApp({ configDir: path.join(root, 'config') })
    try {
      expect((await app.inject({ url: '/api/memos' })).json()).toEqual({ on: false, memos: [] })
      expect((await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '글' } })).statusCode).toBe(404)
    } finally { await app.close() }
  })

  it('프로젝트의 기록으로 옮기면 「메모」로 적히고 목록에서 빠진다. 없는 프로젝트나 바뀐 메모면 아무것도 바뀌지 않는다 (1/1)', async () => {
    const repo = path.join(root, 'repo')
    fs.cpSync(path.resolve(import.meta.dirname, '../../../fixtures/sample-research'), repo, { recursive: true, filter: (src) => !src.includes('.build') })
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true })
    const app = buildApp({ configDir: path.join(root, 'config'), feedbackDir: path.join(root, 'feedback') })
    try {
      const rid = ((await app.inject({ method: 'POST', url: '/api/researches', payload: { path: repo } })).json() as { id: string }).id
      // @로 에이전트를 불러도 메모로만 둔다: 옮기기는 묻는 일이 아니다
      const text = '격자 크기 견주기 #물음\n## 줄과 @claude'
      const m = ((await app.inject({ method: 'POST', url: '/api/memos', payload: { text } })).json() as Memos).memos[0]!
      const move = (to: string, baseHash: string) => app.inject({ method: 'POST', url: `/api/researches/${to}/memos/${m.id}`, payload: { baseHash } })
      const records = async () => ((await app.inject({ url: `/api/researches/${rid}/comments/project` })).json() as { comments: { id: string; kind: string; body: string }[] }).comments
      const before = (await records()).length
      expect((await move('no-such-project', m.hash)).statusCode).toBe(404)
      expect((await move(rid, 'old')).statusCode).toBe(409)
      expect(((await app.inject({ url: '/api/memos' })).json() as Memos).memos).toHaveLength(1)
      expect(await records()).toHaveLength(before)

      const moved = await move(rid, m.hash)
      expect(moved.statusCode).toBe(200)
      const { record, list } = moved.json() as MemoToProject
      expect(list.memos).toEqual([])
      const made = (await records()).find((c) => c.id === record)
      expect(made?.kind).toBe('메모')
      expect(made?.body).toContain('격자 크기 견주기 #물음')
      expect(file(path.join(root, 'feedback', MEMO_DIR), m.date)).toContain(`- 기록: ${rid}/${record}`)
      expect((await move(rid, m.hash)).statusCode).toBe(404)
      expect(await records()).toHaveLength(before + 1)
    } finally { await app.close() }
  })

  it('쓰기 · 고치기 · 끝냄 · 옮기기 · 지우기', async () => {
    const feedbackDir = path.join(root, 'feedback')
    const app = buildApp({ configDir: path.join(root, 'config'), feedbackDir })
    try {
      const add = await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '  첫 메모  ' } })
      expect(add.statusCode).toBe(200)
      const [m] = (add.json() as Memos).memos
      expect(m).toMatchObject({ text: '첫 메모', done: false })
      expect((await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '   ' } })).statusCode).toBe(400)

      const edit = await app.inject({ method: 'PATCH', url: `/api/memos/${m!.id}`, payload: { baseHash: m!.hash, text: '고친 메모' } })
      expect(edit.statusCode).toBe(200)
      const edited = (edit.json() as Memos).memos[0]!
      expect((await app.inject({ method: 'PATCH', url: `/api/memos/${m!.id}`, payload: { baseHash: m!.hash, done: true } })).statusCode).toBe(409)
      const done = (await app.inject({ method: 'PATCH', url: `/api/memos/${m!.id}`, payload: { baseHash: edited.hash, done: true } })).json() as Memos
      expect(done.memos[0]).toMatchObject({ text: '고친 메모', done: true })

      // 피드백 제안으로 옮기기: 사용자가 남긴 피드백과 같은 모양(중앙 대화 표시 없이)으로 적히고 메모는 빠진다
      const moved = await app.inject({ method: 'POST', url: `/api/memos/${m!.id}/feedback`, payload: { baseHash: done.memos[0]!.hash } })
      expect(moved.statusCode).toBe(200)
      const { key, list } = moved.json() as MemoMoved
      expect(list.memos).toEqual([])
      const items = ((await app.inject({ url: '/api/feedback/all' })).json() as { entries: { key: string; kind: string; text: string; by?: string }[] }).entries
      expect(items.find((f) => f.key === key)).toMatchObject({ kind: '제안', text: '고친 메모' })
      expect(items.find((f) => f.key === key)?.by).toBeUndefined()

      const second = ((await app.inject({ method: 'POST', url: '/api/memos', payload: { text: '지울 메모' } })).json() as Memos).memos[0]!
      expect((await app.inject({ method: 'DELETE', url: `/api/memos/${second.id}` })).statusCode).toBe(400)
      const del = await app.inject({ method: 'DELETE', url: `/api/memos/${second.id}?baseHash=${encodeURIComponent(second.hash)}` })
      expect(del.statusCode).toBe(200)
      expect((del.json() as Memos).memos).toEqual([])
      expect(fs.readdirSync(path.join(feedbackDir, MEMO_DIR)).every((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))).toBe(true)
    } finally { await app.close() }
  })
})
