import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { LIBRARY_RID } from '@rw/core'
import type { AskRunner } from './ask.js'
import { buildApp } from './app.js'
import { deleteComment, readComments } from './comments.js'
import { ensurePaperNotesMigrated, migratePaperNotes, readOldPaperNote, screenToZotero, zoteroToScreen } from './paperNotesMigrate.js'

// 옛 논문 정리(comments/<키>/c-….md, 쪽 0부터 · 왼쪽 아래 원점)를 기록 형식(.workbench/comments/paper-<키>.md, §6)으로 (11/29 사용자 결정 「논문 정리를 기록으로」)

let tmp: string
beforeAll(() => { tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-papernotes-')) })
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** 옛 앱이 쓰던 모양 그대로의 정리 파일 */
const OLD: Record<string, Record<string, string>> = {
  doeStructurePlanar2004: {
    'c-20261004-101200.md': '---\nid: c-20261004-101200\nkind: 코멘트\nproject: sample-research\ncreated: 2026-10-04T10:12:00+09:00\n---\n2절의 구조 정리를 우리 노트와 비교해 볼 것\n',
    'c-20261005-092500.md': '---\nid: c-20261005-092500\nkind: 하이라이트\ncolor: green\npage: 0\nrects: [[60, 643, 420, 655], [60, 629, 200, 641]]\npageHeight: 792\nquote:\n  exact: "a planar graph G has Kempe chains"\ncreated: 2026-10-05T09:25:00+09:00\n---\n',
    'c-20261005-093000.md': '---\nid: c-20261005-093000\nkind: 질문\nstate: 답함\nproject: sample-research\npage: 2\nrects: [[72, 688, 372, 700]]\npageHeight: 800\nquote:\n  exact: the main claim\ncreated: 2026-10-05T09:30:00+09:00\n---\n부호는?\n\n### 답 · claude · 2026-10-05 09:40\n식 (3) 때문입니다.\n\n## 근거\n- 3쪽\n\n### 답 · 사용자 · 2026-10-05 10:00\n고마워요\n',
    'c-20261005-093100.md': '---\nid: c-20261005-093100\nkind: 질문\npage: 0\nquote: plain quote\ncreated: 2026-10-05T09:31:00+09:00\n---\n> 이건 인용이 아니라 본문\n- 상태: 끝냄\n',
  },
  'exampleDischarging2022': {
    'c-20261006-080000.md': '---\nid: c-20261006-080000\nkind: 메모\ncolor: blue\npage: 4\nrects: [[10, 700, 110, 712]]\npageHeight: 792\nquote: {exact: "first line\\nsecond line"}\ncreated: 2026-10-06T08:00:00+09:00\n---\n다시 볼 곳\n',
  },
}

function makeLib(name: string, papers = OLD): string {
  const lib = path.join(tmp, name)
  for (const [key, files] of Object.entries(papers)) {
    fs.mkdirSync(path.join(lib, 'comments', key), { recursive: true })
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(lib, 'comments', key, f), text)
  }
  return lib
}
const root = (lib: string) => path.join(lib, '.workbench')
const recordFile = (lib: string, key: string) => path.join(lib, '.workbench', 'comments', `paper-${key}.md`)
const ids = (lib: string, key: string) => { const f = readComments(root(lib), `paper-${key}`); return [...f.comments, ...f.highlights].map((c) => c.id).sort() }

describe('옛 논문 정리 옮기기', () => {
  it('자리를 왼쪽 위 원점 [x, y, w, h]로, 쪽을 1부터로 바꾸고 id · 답 · 상태 · 색 · 프로젝트 · 시각 · 인용을 지킨다', () => {
    const lib = makeLib('normal')
    const report = migratePaperNotes(lib)
    expect(report.skipped).toEqual([])
    expect(report.moved.map((m) => [m.key, m.ids.length])).toEqual([['doeStructurePlanar2004', 4], ['exampleDischarging2022', 1]])

    const text = fs.readFileSync(recordFile(lib, 'doeStructurePlanar2004'), 'utf8')
    // 머리는 bib 키만 (두 컴퓨터의 bib가 달라도 같은 바이트), 옮긴 id 목록 한 줄
    expect(text.split('\n').slice(0, 3)).toEqual(['# 코멘트 · 논문 doeStructurePlanar2004', '<!-- rw-source: doeStructurePlanar2004.pdf -->',
      '<!-- rw-migrated: c-20261004-101200 c-20261005-092500 c-20261005-093000 c-20261005-093100 -->'])
    expect(text).toContain('<!-- rw: {"rects":[[72,100,300,12]],"pageHeight":800,"src":"user","project":"sample-research","created":"2026-10-05T09:30:00+09:00"} -->')
    const f = readComments(root(lib), 'paper-doeStructurePlanar2004')
    expect(f.source).toBe('doeStructurePlanar2004.pdf')
    // 코멘트 → 메모, 논문 전체
    expect(f.comments[0]).toMatchObject({ id: 'c-20261004-101200', kind: '메모', where: '전체', body: '2절의 구조 정리를 우리 노트와 비교해 볼 것', state: null, src: 'user' })
    expect(f.comments[0]!.noAuthor).toBeUndefined()
    // 질문: 쪽 2(0부터) → p.3, [72, 688, 372, 700] (높이 800) → [72, 100, 300, 12], 답 둘과 상태
    expect(f.comments[1]).toMatchObject({
      id: 'c-20261005-093000', kind: '질문', where: 'p.3', page: 3, rects: [[72, 100, 300, 12]], quote: 'the main claim', state: '답함', body: '부호는?',
      answers: [{ by: 'claude', at: '2026-10-05 09:40', body: '식 (3) 때문입니다.\n\n\\## 근거\n- 3쪽' }, { by: '사용자', at: '2026-10-05 10:00', body: '고마워요' }],
    })
    // 상태 줄 · 인용처럼 보이는 본문 줄은 본문 그대로 남는다 (앞에 \)
    expect(f.comments[2]).toMatchObject({ id: 'c-20261005-093100', kind: '질문', page: 1, quote: 'plain quote', state: '대기', body: '\\> 이건 인용이 아니라 본문\n\\- 상태: 끝냄' })
    // 하이라이트: 두 사각형, 색, 쪽 1
    expect(f.highlights).toEqual([expect.objectContaining({ id: 'c-20261005-092500', kind: '하이라이트', page: 1, color: 'green', quote: 'a planar graph G has Kempe chains', rects: [[60, 137, 360, 12], [60, 151, 140, 12]] })])
    // 프로젝트 · 시각은 정보 줄에
    expect(text).toContain('<!-- rw: {"src":"user","project":"sample-research","created":"2026-10-04T10:12:00+09:00"} -->')
    // 여러 줄 인용
    const g = readComments(root(lib), 'paper-exampleDischarging2022')
    expect(g.comments[0]).toMatchObject({ kind: '메모', page: 5, color: 'blue', quote: 'first line\nsecond line', rects: [[10, 80, 100, 12]], body: '다시 볼 곳' })
    // 옛 파일은 지우지 않고 보관으로, 옛 키 폴더는 비어 없어진다
    expect(fs.existsSync(path.join(lib, 'comments', 'doeStructurePlanar2004'))).toBe(false)
    expect(fs.readdirSync(path.join(lib, 'comments', '.migrated', 'doeStructurePlanar2004')).sort()).toEqual(Object.keys(OLD.doeStructurePlanar2004!).sort())
    expect(fs.readFileSync(path.join(lib, 'comments', '.migrated', 'doeStructurePlanar2004', 'c-20261005-093000.md'), 'utf8')).toBe(OLD.doeStructurePlanar2004!['c-20261005-093000.md'])
  })

  it('자리 바꾸기는 되돌릴 수 있다 (Zotero로 내보낼 때)', () => {
    for (const r of [[72, 688, 372, 700], [60.5, 643.25, 420, 655.75]]) expect(screenToZotero(zoteroToScreen(r, 792), 792)).toEqual(r)
  })

  it('두 번 돌려도 같다 (두 번째는 아무것도 쓰지 않는다)', () => {
    const lib = makeLib('twice')
    migratePaperNotes(lib)
    const once = fs.readFileSync(recordFile(lib, 'doeStructurePlanar2004'), 'utf8')
    expect(migratePaperNotes(lib)).toEqual({ moved: [], skipped: [], failed: [] })
    expect(fs.readFileSync(recordFile(lib, 'doeStructurePlanar2004'), 'utf8')).toBe(once)
  })

  it('같은 옛 파일이면 두 컴퓨터가 같은 바이트를 쓴다 (git 합치기에서 부딪히지 않게)', () => {
    const a = makeLib('mac-a'), b = makeLib('mac-b')
    migratePaperNotes(a); migratePaperNotes(b)
    for (const key of Object.keys(OLD)) expect(fs.readFileSync(recordFile(a, key), 'utf8')).toBe(fs.readFileSync(recordFile(b, key), 'utf8'))
  })

  it('중간에 멈춘 것을 잇는다: 기록 파일에 이미 있는 id는 다시 쓰지 않고, 옮기지 못한 옛 파일만 보관으로 옮긴다', () => {
    const key = 'doeStructurePlanar2004'
    const all = OLD[key]!
    const [first, ...rest] = Object.keys(all).sort()
    // 첫 실행: 한 파일만 있을 때 옮겼다
    const lib = makeLib('resume', { [key]: { [first!]: all[first!]! } })
    migratePaperNotes(lib)
    // 보관으로 옮기기 전에 멈춘 것처럼 옛 파일을 되돌리고, 나머지가 생긴다
    fs.mkdirSync(path.join(lib, 'comments', key), { recursive: true })
    fs.renameSync(path.join(lib, 'comments', '.migrated', key, first!), path.join(lib, 'comments', key, first!))
    for (const f of rest) fs.writeFileSync(path.join(lib, 'comments', key, f), all[f]!)
    const report = migratePaperNotes(lib)
    expect(report.moved[0]).toMatchObject({ key, written: rest.map((f) => f.slice(0, -3)) })
    expect(report.moved[0]!.ids).toHaveLength(4)
    expect(ids(lib, key)).toEqual(Object.keys(all).map((f) => f.slice(0, -3)).sort())
    expect(fs.existsSync(path.join(lib, 'comments', key))).toBe(false)
    expect(fs.readdirSync(path.join(lib, 'comments', '.migrated', key))).toHaveLength(4)
  })

  it('받기로 같은 옛 정리가 나중에 다시 와도 두 번 쓰지 않는다 (글이 다르면 보관에 둘 다 남긴다)', () => {
    const key = 'doeStructurePlanar2004'
    const lib = makeLib('sync-later')
    migratePaperNotes(lib)
    const before = fs.readFileSync(recordFile(lib, key), 'utf8')
    // 다른 컴퓨터가 아직 옛 앱이라 같은 파일 둘(하나는 그대로, 하나는 글이 바뀜)과 새 정리 하나를 올렸다
    fs.mkdirSync(path.join(lib, 'comments', key), { recursive: true })
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261004-101200.md'), OLD[key]!['c-20261004-101200.md']!)
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261005-093100.md'), OLD[key]!['c-20261005-093100.md']!.replace('본문', '고친 본문'))
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261020-120000.md'), '---\nid: c-20261020-120000\nkind: 질문\n---\n새 질문\n')
    const report = migratePaperNotes(lib)
    expect(report.moved[0]).toMatchObject({ key, written: ['c-20261020-120000'] })
    const after = fs.readFileSync(recordFile(lib, key), 'utf8')
    // 앞의 기록은 그대로이고 끝에만 덧붙는다 (머리의 옮긴 id 목록 줄만 바뀐다)
    const noLedger = (x: string) => x.replace(/<!-- rw-migrated: .* -->\n/, '')
    expect(noLedger(after).startsWith(noLedger(before))).toBe(true)
    expect(after).toContain('c-20261020-120000 -->')
    expect(after.match(/## c-20261004-101200 /g)).toHaveLength(1)
    expect(after.match(/## c-20261005-093100 /g)).toHaveLength(1)
    const archive = fs.readdirSync(path.join(lib, 'comments', '.migrated', key)).sort()
    expect(archive).toContain('c-20261005-093100.2.md')
    expect(archive.filter((f) => f.startsWith('c-20261004-101200'))).toEqual(['c-20261004-101200.md'])
    expect(fs.existsSync(path.join(lib, 'comments', key))).toBe(false)
  })

  it('빈 폴더 · 옛 폴더 없음은 아무것도 쓰지 않는다', () => {
    const lib = path.join(tmp, 'empty')
    fs.mkdirSync(path.join(lib, 'comments', 'emptyKey2020'), { recursive: true })
    expect(migratePaperNotes(lib)).toEqual({ moved: [], skipped: [], failed: [] })
    expect(fs.existsSync(path.join(lib, '.workbench'))).toBe(false)
    expect(fs.existsSync(path.join(lib, 'comments', 'emptyKey2020'))).toBe(false)
    expect(migratePaperNotes(path.join(tmp, 'no-such-lib'))).toEqual({ moved: [], skipped: [], failed: [] })
  })

  it('머리말을 읽지 못하는 옛 파일은 그 자리에 두고 알리고, 쪽 높이가 없는 자리는 자리 없이 옮긴다', () => {
    const key = 'brokenKey2021'
    const broken = '---\nkind: 질문\nquote: {exact: a: b}\n---\n부호는?\n'
    const noHeight = '---\nkind: 하이라이트\npage: 0\nrects: [[1, 2, 3, 4]]\n---\n'
    const lib = makeLib('broken', { [key]: { 'c-20261005-120000.md': broken, 'c-20261005-120100.md': noHeight, 'c-20261005-120200.md': '---\nkind: 메모\n---\n괜찮은 메모\n', 'notes.txt': 'x' } })
    const report = migratePaperNotes(lib)
    expect(report.skipped.map((s) => s.file)).toEqual([`comments/${key}/c-20261005-120000.md`])
    expect(report.failed).toEqual([])
    expect(fs.readFileSync(path.join(lib, 'comments', key, 'c-20261005-120000.md'), 'utf8')).toBe(broken)
    expect(fs.existsSync(path.join(lib, 'comments', key, 'notes.txt'))).toBe(true)
    const f = readComments(root(lib), `paper-${key}`)
    expect(f.comments.map((c) => c.id)).toEqual(['c-20261005-120200', 'c-20261005-120000-unread'])
    expect(f.comments[1]).toMatchObject({ kind: '메모', src: 'app' })
    expect(f.comments[1]!.body).toContain(`comments/${key}/c-20261005-120000.md`)
    // 쪽 높이가 없던 하이라이트: 자리 없이 옮기고 옛 자리는 oldRects로 남긴다 (옛 화면도 자리 없이 보였다)
    expect(f.highlights).toEqual([expect.objectContaining({ id: 'c-20261005-120100', page: 1, rects: [] })])
    expect(fs.readFileSync(recordFile(lib, key), 'utf8')).toContain('"oldRects":[[1,2,3,4]]')
    // 다시 돌아도 알림은 한 장
    migratePaperNotes(lib)
    expect(readComments(root(lib), `paper-${key}`).comments).toHaveLength(2)
  })

  // root는 권한 0인 파일도 읽으므로 이 시험이 성립하지 않는다 (static.test.ts와 같이 건너뜀, 안정성 검토 #30)
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('읽기 오류(권한 등)는 메모를 쓰지 않고 실패로 남겨 다시 돌며, 경로를 어디에도 남기지 않는다', () => {
    const key = 'lockedKey2021'
    const lib = makeLib('locked', { [key]: { 'c-20261005-120000.md': '---\nkind: 메모\n---\n잠긴 메모\n', 'c-20261005-120100.md': '---\nkind: 메모\n---\n열린 메모\n' } })
    const locked = path.join(lib, 'comments', key, 'c-20261005-120000.md')
    fs.chmodSync(locked, 0o000)
    try {
      const report = migratePaperNotes(lib)
      expect(report.failed).toEqual([{ key, why: 'c-20261005-120000.md: EACCES' }])
      expect(report.skipped).toEqual([])
      const text = fs.readFileSync(recordFile(lib, key), 'utf8')
      expect(text).not.toContain('-unread')
      expect(text).not.toContain(tmp)
      expect(ids(lib, key)).toEqual(['c-20261005-120100'])
      // 도장이 같아도 실패한 것은 다시 돈다 (1분 뒤): 여기서는 바로 다시 불러 본다
      fs.chmodSync(locked, 0o644)
      expect(migratePaperNotes(lib).moved[0]).toMatchObject({ key, written: ['c-20261005-120000'] })
      expect(fs.existsSync(path.join(lib, 'comments', key))).toBe(false)
    } finally { if (fs.existsSync(locked)) fs.chmodSync(locked, 0o644) }
  })

  it('bib 키를 대상 이름으로 바꾼 것이 다른 논문의 기록 파일과 겹치면 쓰지 않는다', () => {
    const lib = makeLib('clash', { 'a:b2020': { 'c-20261005-120000.md': '---\nkind: 메모\n---\n하나\n' } })
    fs.mkdirSync(path.join(lib, '.workbench', 'comments'), { recursive: true })
    fs.writeFileSync(recordFile(lib, 'a_b2020'), '# 코멘트 · 논문 a_b2020\n<!-- rw-source: a_b2020.pdf -->\n')
    const report = migratePaperNotes(lib)
    expect(report.skipped).toHaveLength(1)
    expect(fs.existsSync(path.join(lib, 'comments', 'a:b2020', 'c-20261005-120000.md'))).toBe(true)
  })

  it('원본(rw-source)이 없는 기록 파일(에이전트가 먼저 만든 것)은 키와 대상 이름이 같을 때만 쓰고, 그때 원본 줄을 더한다', () => {
    const lib = makeLib('no-source', { 'a:b2020': { 'c-20261005-120000.md': '---\nkind: 메모\n---\n하나\n' }, plain2020: { 'c-20261005-120000.md': '---\nkind: 메모\n---\n둘\n' } })
    fs.mkdirSync(path.join(lib, '.workbench', 'comments'), { recursive: true })
    const mcp = '# 코멘트 · 논문 x\n\n## c-20261101-0900 · 메모 · 전체\n<!-- rw: {"by":"claude"} -->\n\n에이전트 메모\n'
    fs.writeFileSync(recordFile(lib, 'a_b2020'), mcp)
    fs.writeFileSync(recordFile(lib, 'plain2020'), mcp)
    const report = migratePaperNotes(lib)
    expect(report.skipped).toEqual([{ file: 'comments/a:b2020/c-20261005-120000.md', why: expect.stringContaining('rw-source') }])
    expect(fs.readFileSync(recordFile(lib, 'a_b2020'), 'utf8')).toBe(mcp)
    const plain = fs.readFileSync(recordFile(lib, 'plain2020'), 'utf8')
    expect(plain.split('\n').slice(0, 3)).toEqual(['# 코멘트 · 논문 x', '<!-- rw-source: plain2020.pdf -->', '<!-- rw-migrated: c-20261005-120000 -->'])
    expect(ids(lib, 'plain2020')).toEqual(['c-20261005-120000', 'c-20261101-0900'])
  })

  it('BOM으로 시작하는 옛 파일도 읽고, 보관 폴더는 git이 보지 않게 한다', () => {
    const lib = makeLib('bom', { bomKey2020: { 'c-20261005-120000.md': '\uFEFF---\nkind: 질문\n---\n왜?\n' } })
    migratePaperNotes(lib)
    expect(readComments(root(lib), 'paper-bomKey2020').comments[0]).toMatchObject({ kind: '질문', body: '왜?' })
    expect(fs.readFileSync(path.join(lib, 'comments', '.migrated', '.gitignore'), 'utf8')).toBe('*\n')
  })

  it('옮긴 기록을 지우거나 보관으로 옮긴 뒤 옛 폴더가 다시 보여도(커밋되지 않은 옛 파일 · 새 clone) 되살리지 않는다', () => {
    const key = 'doeStructurePlanar2004'
    const lib = makeLib('no-resurrect')
    migratePaperNotes(lib)
    // 사용자가 메모를 지웠다 (답이 없는 기록)
    const f = readComments(root(lib), `paper-${key}`)
    deleteComment(root(lib), `paper-${key}`, 'c-20261004-101200', f.hash)
    // 보관 폴더가 없는 다른 컴퓨터처럼 옛 파일이 그대로 있다
    fs.rmSync(path.join(lib, 'comments', '.migrated'), { recursive: true })
    makeLib('no-resurrect')
    const report = migratePaperNotes(lib)
    expect(report.moved[0]).toMatchObject({ key, written: [] })
    expect(ids(lib, key)).not.toContain('c-20261004-101200')
    expect(fs.existsSync(path.join(lib, 'comments', key))).toBe(false)
    expect(fs.readdirSync(path.join(lib, 'comments', '.migrated', key))).toHaveLength(4)
  })

  it('옮긴 뒤 옛 앱에서 답이 더해져 다시 오면 기록은 고치지 않고 메모로 알린다', () => {
    const key = 'doeStructurePlanar2004'
    const lib = makeLib('grown')
    migratePaperNotes(lib)
    fs.mkdirSync(path.join(lib, 'comments', key), { recursive: true })
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261005-093000.md'), `${OLD[key]!['c-20261005-093000.md']}\n### 답 · codex · 2026-10-08 09:00\n다른 답\n`)
    const report = migratePaperNotes(lib)
    expect(report.skipped.map((s) => s.file)).toEqual([`comments/${key}/c-20261005-093000.md`])
    const f = readComments(root(lib), `paper-${key}`)
    expect(f.comments.find((c) => c.id === 'c-20261005-093000')!.answers).toHaveLength(2)
    expect(f.comments.find((c) => c.id === 'c-20261005-093000-changed')).toMatchObject({ kind: '메모', src: 'app' })
    expect(fs.readFileSync(path.join(lib, 'comments', '.migrated', key, 'c-20261005-093000.2.md'), 'utf8')).toContain('다른 답')
    // 다시 돌아도 메모는 한 장
    expect(migratePaperNotes(lib).skipped).toEqual([])
  })

  it('답 수가 같아도 답이나 본문이 바뀌어 다시 오면 알린다 (보관이 없는 다른 컴퓨터에서도)', () => {
    const key = 'doeStructurePlanar2004'
    const lib = makeLib('changed')
    migratePaperNotes(lib)
    fs.rmSync(path.join(lib, 'comments', '.migrated'), { recursive: true })
    fs.mkdirSync(path.join(lib, 'comments', key), { recursive: true })
    const q = OLD[key]!['c-20261005-093000.md']!
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261005-093000.md'), q.replace('고마워요', '아직 모르겠어요'))
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261004-101200.md'), OLD[key]!['c-20261004-101200.md']!.replace('비교해 볼 것', '비교하기'))
    // 그대로인 것은 알리지 않는다
    fs.writeFileSync(path.join(lib, 'comments', key, 'c-20261005-093100.md'), OLD[key]!['c-20261005-093100.md']!)
    const report = migratePaperNotes(lib)
    expect(report.skipped.map((s) => s.file).sort()).toEqual([`comments/${key}/c-20261004-101200.md`, `comments/${key}/c-20261005-093000.md`])
    expect(ids(lib, key)).toEqual(expect.arrayContaining(['c-20261004-101200-changed', 'c-20261005-093000-changed']))
    expect(ids(lib, key)).not.toContain('c-20261005-093100-changed')
  })

  it('CRLF로 저장된 옛 파일도 답의 쓴 이와 시각을 지킨다', () => {
    const lib = makeLib('crlf', { crlfKey2020: { 'c-20261005-120000.md': '---\r\nkind: 질문\r\npage: 0\r\n---\r\n왜?\r\n\r\n### 답 · claude · 2026-10-05 12:10\r\n때문\r\n' } })
    migratePaperNotes(lib)
    expect(readComments(root(lib), 'paper-crlfKey2020').comments[0]).toMatchObject({ body: '왜?', state: '답함', answers: [{ by: 'claude', at: '2026-10-05 12:10', body: '때문' }] })
  })

  it('한 키에서 오류가 나도 다른 키는 옮기고, 오류는 따로 알린다', () => {
    const lib = makeLib('one-fails', { aaa2020: {}, bbb2020: { 'c-20261005-120000.md': '---\nkind: 메모\n---\n하나\n' } })
    fs.mkdirSync(path.join(lib, 'comments', 'aaa2020', 'c-20261005-120000.md'))
    const report = migratePaperNotes(lib)
    expect(report.failed).toEqual([{ key: 'aaa2020', why: 'c-20261005-120000.md: EISDIR' }])
    expect(report.skipped).toEqual([])
    expect(report.moved.map((m) => m.key)).toEqual(['bbb2020'])
  })

  it('옛 파일 읽기: 머리말이 없으면 까닭을 돌려준다', () => {
    expect(readOldPaperNote('c-1.md', '그냥 글')).toEqual({ error: '머리말(---)이 없음' })
  })

  it('옛 폴더가 그대로면 다시 돌지 않는다', () => {
    const lib = makeLib('ensure')
    expect(ensurePaperNotesMigrated(lib)?.moved).toHaveLength(2)
    expect(ensurePaperNotesMigrated(lib)).toBeNull()
  })
})

describe('앱에서 옮긴 논문 기록', () => {
  it('라이브러리 기록 API(_library, paper-<키>)로 읽고 쓰고, 논문 목록이 기록 수를 세고, 질문은 PDF 폴더에서 묻는다', async () => {
    const lib = makeLib('app-lib')
    const pdfs = path.join(tmp, 'app-pdf')
    fs.mkdirSync(pdfs, { recursive: true })
    fs.writeFileSync(path.join(lib, 'references.bib'), '@article{doeStructurePlanar2004, title = {Structure of Planar Graphs}, year = {2004}}\n\n@article{exampleDischarging2022, title = {Discharging Rules}, year = {2022}}\n')
    fs.writeFileSync(path.join(pdfs, 'doeStructurePlanar2004.pdf'), '%PDF-1.4 x')
    const calls: { cwd: string; prompt: string }[] = []
    const ask: AskRunner = async (job) => { calls.push(job); return '정의는 같습니다.' }
    const app = buildApp({ configDir: path.join(tmp, 'config-app'), ask })
    app.registry.setLibrary(lib)
    app.registry.setPdfFolders([pdfs])
    const U = `/api/researches/${LIBRARY_RID}/comments/paper-doeStructurePlanar2004`
    // 논문 목록이 옛 정리를 옮긴 뒤 센다: 하이라이트는 세지 않는다
    // 읽지 못하는 옛 파일이 하나 있어도(앱 알림 메모) 기록 수에는 넣지 않는다
    fs.writeFileSync(path.join(lib, 'comments', 'doeStructurePlanar2004', 'c-20261009-090000.md'), '깨진 파일\n')
    const list = (await app.inject({ method: 'GET', url: '/api/papers' })).json()
    expect(list.papers.find((p: { key: string }) => p.key === 'doeStructurePlanar2004')).toMatchObject({ comments: 3, waiting: 1, answered: 1 })
    expect(fs.readFileSync(recordFile(lib, 'doeStructurePlanar2004'), 'utf8')).toContain('# 코멘트 · 논문 doeStructurePlanar2004')
    const file = (await app.inject({ method: 'GET', url: U })).json()
    expect(file.highlights[0]).toMatchObject({ page: 1, color: 'green' })
    // 새 하이라이트 · 질문은 기록 형식 그대로 (쪽 1부터, 왼쪽 위 원점)
    const add = await app.inject({ method: 'POST', url: U, payload: { kind: '질문', title: '논문 Structure', source: 'doeStructurePlanar2004.pdf', page: 1, rects: [[72, 100, 300, 12]], quote: 'Kempe chain', text: '정의가 같은가?' } })
    expect(add.statusCode).toBe(200)
    const id = add.json().entry.id as string
    const ans = await app.inject({ method: 'POST', url: `${U}/${id}/answer` })
    expect(ans.statusCode).toBe(200)
    expect(ans.json().comments.find((c: { id: string }) => c.id === id)).toMatchObject({ state: '답함', answers: [{ by: 'claude', body: '정의는 같습니다.' }] })
    expect(calls[0]!.cwd).toBe(pdfs)
    expect(calls[0]!.prompt).toContain('doeStructurePlanar2004.pdf')
    expect(calls[0]!.prompt).toContain('- 위치: 1쪽')
    // 옛 경로 API는 없다
    expect((await app.inject({ method: 'GET', url: '/api/papers/doeStructurePlanar2004/comments' })).statusCode).toBe(404)
    await app.close()
  })
})
