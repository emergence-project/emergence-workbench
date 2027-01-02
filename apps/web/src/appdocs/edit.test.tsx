// 앱 문서에서 고치고 승인하고 답하는 화면 (명세 133 PR 5). PR을 만들고 합치는 쪽은 서버 appDocsWrite.test.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { docHunks, readSpecDoc, splitFront, TODO_FILE, withBody } from '@rw/core'
import { AppDocWrite as AppDocWriteShape } from '@rw/core/contract/appDocs'
import { DevStatusReply as DevStatusReplyShape } from '@rw/core/contract/devStatus'
import type { AppDocCheck, AppDocFile, AppDocs, AppDocWrite, DevStatusReply } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { needCount, noticesOf } from '../NoticeBell'
import { useNoticeCounts } from '../noticeCounts'
import { qk } from '../queries'
import { setRightMode } from '../rightSide'
import { withoutOwn } from './claims'
import { placeDraft, unsavedWords } from './DocEdit'
import { DocsHome } from './DocsHome'
import { DocsPage } from './DocsPage'
import { DocView, pencilOpens, wayWords } from './DocView'
import { askEdit, discardDraft, docDraft, docDrafts, doneAsking, dropDraft, editAsked, joinDraft, keepDraft, takeBack } from './drafts'
import { docsModel } from './model'
import { CALM, COMPARED, OWN, PLAIN } from './sample.fixture'
import { openAt, SpecEdit } from './SpecEdit'
import { answerGroups, answerPlace, AskBoard, pickKey, pickedFrom, shownOptions, press, questionText, saidOf, saveAnswers, type BoardAsk, type Picked } from './AskBoard'
import { AskPage, TodoPage } from './StatusPages'
import { posOf } from './text'
import { docTurns, turnCount } from './turns'
import { ChangedBar, Changes, CompareBar } from './write'
import { writeOn } from './writes'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const SPEC = '.agents/specs/1-x.md', GOAL = '.agents/goals/2026-12-01-g.md', RULE = 'AGENTS.md', ABOUT = 'docs/about/settings/app-docs.md', LONG = '.agents/goals/2026-12-02-long.md'
const spec = (o: { approval?: string; end?: string; own?: string } = {}) => `---\narea: [가]\nstatus: 승인 기다림\n---\n# 1 명세\n\n${o.own ?? OWN}**목표.** 가.\n\n**완료 조건.**\n- C1. 하나 (시험)\n\n**승인.** ${o.approval ?? '승인 전.'}\n${o.end ?? COMPARED}`
const TEXT: Record<string, string> = { [SPEC]: spec(), [GOAL]: '---\narea: [가]\n---\n# 목표 글\n\n첫 줄.\n\n둘째 줄.\n', [LONG]: '# 긴 글\n\n가\n', [RULE]: '# 지침\n\n한 줄.\n', [ABOUT]: '# 소개\n\n한 줄.\n' }
const LOCKS = [RULE, SPEC]
const isSpec = (p: string) => /goals|specs/.test(p)
const listOf = (o: Partial<AppDocs> = {}, texts = TEXT): AppDocs => ({
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: LOCKS, prs: { at: null, error: null }, drafts: [], todo: { mine: [], asks: [] }, ...CALM,
  docs: Object.entries(texts).map(([path, text]) => ({ path, title: { ko: `글 ${path}` }, summary: null, updated: '2026-12-01', locked: LOCKS.includes(path), spec: isSpec(path) ? readSpecDoc(text, { file: path, comparedText: text }) : null, ...PLAIN, chars: path === LONG ? 10_001 : 100 })), ...o,
})
const model = (list = listOf()) => docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })
const write = (o: Partial<AppDocWrite> = {}): AppDocWrite => ({ id: 'w1', path: GOAL, files: [o.path ?? GOAL], state: 'waiting', did: ['save'], locked: false, highRisk: false, pr: { number: 9, url: 'https://github.com/a/b/pull/9' }, error: null, chat: null, at: new Date().toISOString(), undo: false, ...o })
const check = (o: Partial<AppDocCheck> = {}): AppDocCheck => ({ id: 'k1', kind: 'words', path: RULE, state: 'done', chat: null, at: '2026-12-24T00:00:00Z', words: '다섯 줄로 줄이기', hash: null, files: [{ path: RULE, before: '# 지침\n\n한 줄.\n', after: '# 지침\n\n다섯 줄.\n' }], impact: '함께 고칠 글 없음', error: null, ...o })

let client: QueryClient
const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear(); doneAsking()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size } })
  client = new QueryClient()
  setRightMode('info')
})
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const view = (path: string, list = listOf(), o: Partial<AppDocFile> = {}) => {
  client.setQueryData(qk.appDocs, list)
  client.setQueryData(qk.appDocFile(path), { path, from: null, text: TEXT[path]!, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: LOCKS.includes(path), fullPath: null, ...o } satisfies AppDocFile)
  return draw(<DocView model={model(list)} path={path} rightOpen onSaved={() => {}} />)
}
const button = (html: string, ui: string) => new RegExp(`<button[^>]*data-ui="${ui}"[^>]*>`).exec(html)?.[0]

describe('연필 (C32 · C18 · C24)', () => {
  it('고칠 수 있는 글이면 모두 글 전체의 편집기가 열린다 (12/27 통일안). 폰은 모두 말로', () => {
    const m = model(), opens = (p: string, phone = false) => pencilOpens(m.way(p), phone)
    expect([GOAL, LONG, SPEC, RULE, ABOUT, TODO_FILE].map((p) => opens(p))).toEqual(['edit', 'edit', 'edit', 'edit', 'read', 'read'])
    expect([GOAL, RULE, ABOUT].map((p) => opens(p, true))).toEqual(['words', 'words', 'read'])
    expect(pencilOpens(model(listOf({ editable: false })).way(GOAL), false)).toBe('read')
  })
  it('읽기만인 글에는 연필이 없고 이유가 잠금 스위치의 툴팁에 있다. 연필의 툴팁은 고치는 방식을 말한다', () => {
    const html = view(ABOUT)
    expect(button(html, '고치기')).toBeUndefined()
    expect(html).toContain(wayWords({ way: 'read', why: 'about' }))
    expect(html).toMatch(/읽기만 합니다/)
    for (const p of [GOAL, RULE, SPEC]) expect(button(view(p), '고치기'), p).toContain('수정 · 글 전체를 고칩니다. 한 곳만이면 글을 고릅니다')
    // 「정보」에는 「잠금」만 있고 읽기 · 에이전트가 고칠 때 · 내가 고칠 때 줄은 없다 (12/26 사용자 결정)
    for (const x of ['에이전트가 고칠 때', '내가 고칠 때', '앱 수정 대화']) expect(html).not.toContain(x)
    expect(button(html, '잠금 스위치')).toMatch(/data-tip="에이전트는 (승인을 받고|묻지 않고) 고칩니다/)
  })
  it('말로 맡기면(폰) 말로 적는 칸이 열리고 공개된다는 말이 있다. 답이 오면 내 말 · 바뀌는 곳 · 여파가 보이고 승인만 큰 단추다', () => {
    askEdit({ path: RULE, how: 'words' })
    const form = view(RULE)
    expect(form).toContain('무엇을 바꿀까요?')
    expect(button(form, '고칠 글 맡기기')).toContain('primary')
    expect(button(form, '직접 고치기')).not.toContain('primary')
    expect(form).toContain('공개 저장소에 올라갑니다')
    askEdit({ path: RULE, how: 'words' })
    const done = view(RULE, listOf({ checks: [check()] }))
    for (const s of ['다섯 줄로 줄이기', '다섯 줄.', '함께 고칠 글 없음']) expect(done).toContain(s)
    expect(button(done, '고친 글 승인')).toContain('primary')
    expect(button(done, '다시 말하기')).not.toContain('primary')
  })
  it('말로 고친 글의 길은 글마다 서버가 정한 고위험인지로 말한다: AGENTS.md는 검사 뒤 합치고 development.md는 브리핑을 본다', () => {
    const DEV = '.agents/rules/development.md', one = { path: DEV, before: '가\n', after: '나\n' }, list = listOf({ locks: [RULE, DEV], checks: [check()] }, { ...TEXT, [DEV]: '가\n' })
    const at = (o: AppDocs) => { askEdit({ path: RULE, how: 'words' }); return view(RULE, { ...o, docs: o.docs.map((d) => ({ ...d, locked: d.path !== GOAL, highRisk: d.path === DEV })) }) }
    expect(at(list)).toContain('검사가 통과하면 자동으로 합쳐집니다')
    expect(at({ ...list, checks: [check({ files: [...check().files, one] })] })).toContain('합치기 전 브리핑을 보고 합칩니다')
  })
  it('편집기의 단추는 어느 글이든 「취소」와 「저장」뿐이고, 내가 고친 곳은 사이드바의 「수정 검토」에 보인다', () => {
    keepDraft({ path: RULE, title: '지침', base: TEXT[RULE]!, body: '# 지침\n\n고친 줄.\n', at: 1 })
    askEdit({ path: RULE, how: 'edit' }); setRightMode('review') // 화면에서는 편집기가 열리며 이 칸으로 옮긴다 (DocEdit의 effect)
    const html = view(RULE), [pane, side] = html.split('data-ui="수정 검토"')
    const shown = [.../data-ui="글에 하는 일">.*?<\/header>|data-ui="글에 하는 일">.*$/s.exec(pane!)![0].matchAll(/<button[^>]*data-ui="([^"]+)"/g)].map((m) => m[1])
    expect(shown.slice(0, 2)).toEqual(['고치기 취소', '글 저장'])
    expect(button(html, '글 저장')).toContain('primary')
    expect(button(html, '글 저장')).toContain('검사가 통과하면')
    for (const gone of ['여파 물어보기', '수정할 범위', '바뀐 곳 보기', '칸 고치기']) expect(button(html, gone), gone).toBeUndefined()
    expect(html).toContain('잠긴 글입니다. 내가 고쳐 저장하면 승인한 것으로 봅니다')
    expect(side).toContain('고친 줄.')
    expect(pane).not.toContain('data-ui="변경사항"')
  })
  it('고친 것이 없으면 저장하지 못한다', () => {
    askEdit({ path: GOAL, how: 'edit' }); setRightMode('review')
    const html = view(GOAL)
    expect(button(html, '글 저장')).toMatch(/disabled/)
    expect(html).toContain('편집 보기')
    expect(html).toContain('변경사항이 없습니다')
  })
  it('승인 전인 명세를 전체로 고치면 빈 칸을 알린다. 승인한 명세와 다른 글에는 없다', () => {
    askEdit({ path: SPEC, how: 'edit' })
    expect(view(SPEC, listOf({}, { ...TEXT, [SPEC]: spec({ own: '' }) }), { text: spec({ own: '' }) })).toMatch(/data-ui="양식 안내"><span><b>양식<\/b> · 빈 칸: 3 변경 · 4 정할 것 · 5 위험 · 6 확인할 것/)
    askEdit({ path: RULE, how: 'edit' })
    expect(view(RULE)).not.toContain('양식 안내')
  })
  it('자리를 열면 그 칸만 편집기가 되고 나머지 칸은 읽는 모습 그대로다. 「정할 것」에는 적는 법과 「물음 더하기」가 있다', () => {
    const body = splitFront(spec()).body, at = (n: number) => draw(<SpecEdit title="1 명세" open={openAt(body, { n, i: 0 })} opts={{ href: () => undefined, image: () => undefined }} onBody={() => {}} onSave={() => {}} onCancel={() => {}} onWrite={() => {}} />)
    const parts = (html: string) => html.split('data-ui="명세의 칸"').slice(1).map((x) => [/data-ui-item="([^"]+)"/.exec(x)![1], x.includes('data-ui="칸 편집기"')])
    expect(parts(at(3))).toEqual([['목표', false], ['배경', false], ['변경', true], ['정할 것', false], ['위험', false], ['확인할 것', false], ['완료 조건', false], ['승인', false]])
    // 적혀 있지 않던 칸도 열리고, 적으면 제 차례에 생긴다
    expect(parts(at(9)).filter(([, on]) => on)).toEqual([['하지 않을 것', true]])
    expect(openAt(body, { n: 2, i: 0 }).put('까닭.')).toContain('**배경.** 까닭.')
    expect(openAt(body, { n: 2, i: 0 }).put(' ')).toBe(body)
    expect(at(4)).toContain('물음마다 배경 한 줄, 선택 두 줄 이상을 적습니다'); expect(button(at(4), '물음 더하기')).toBeDefined()
    expect(button(at(3), '물음 더하기')).toBeUndefined()
  })
  it('빈 칸은 「쓰기」로 연다. 고칠 수 없으면 없다', () => {
    expect(button(view(SPEC), '빈 칸 쓰기')).toContain('배경 · 쓰기')
    expect(button(view(SPEC, listOf({ editable: false })), '빈 칸 쓰기')).toBeUndefined()
  })
  it('대화에는 저장하지 않은 줄만 붙고, 첨부의 한도를 넘지 않는다', () => {
    const from = '## 5. 위험\n\n가\n', to = '## 5. 위험\n\n나\n'
    expect(unsavedWords(from, to).split('\n').slice(1)).toEqual(['[위험]', '- 가', '+ 나'])
    expect(unsavedWords('', '긴 줄\n'.repeat(3000)).length).toBe(4000)
  })
  it('승인한 뒤 바뀐 칸이 있는 명세는 저장이 승인이 아니라고 알린다. 바뀐 칸이 없으면 승인으로 적는다고 알린다', () => {
    const now = spec({ approval: '2026-12-01, 사용자' }), NO = '저장해도 승인되지 않습니다', YES = '승인할 내용 · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역을 직접 고쳐 저장하면 승인한 것으로'
    const at = (approvedText: string, how: 'edit' | 'words', checks: AppDocCheck[] = []) => {
      const list = listOf({ checks }, { ...TEXT, [SPEC]: now }); askEdit({ path: SPEC, how })
      return view(SPEC, { ...list, docs: list.docs.map((d) => (d.path === SPEC ? { ...d, spec: readSpecDoc(now, { file: SPEC, approvedText }) } : d)) }, { text: now })
    }
    const other = now.replace('**목표.** 가.', '**목표.** 나.')
    expect(at(now, 'edit')).toContain(YES); expect(at(now, 'edit')).not.toContain(NO)
    expect(at(other, 'edit')).toContain(NO); expect(at(other, 'edit')).not.toContain(YES)
    const drafted = [check({ path: SPEC, files: [{ path: SPEC, before: now, after: now.replace('C1. 하나', 'C1. 둘') }] })]
    expect(at(other, 'words', drafted)).toContain('여기서는 이 수정만 승인합니다'); expect(at(now, 'words', drafted)).not.toContain('이 수정만')
  })
  it('읽던 자리의 글을 원문에서 찾는다', () => {
    const body = '# 제목\n\n- **첫** [줄](a.md)\n- 둘째 줄\n'
    expect(body.slice(posOf(body, '둘째 줄'))).toBe('- 둘째 줄\n')
    expect(body.slice(posOf(body, '첫 줄'))).toMatch(/^- \*\*첫/)
    expect(posOf(body, '')).toBe(0)
    askEdit({ path: GOAL, how: 'edit', line: '둘째' })
    expect(editAsked(RULE)).toBeNull()
    expect(editAsked(GOAL)?.line).toBe('둘째')
  })
})

describe('고치다 만 글 (C24 · C27)', () => {
  const draft = { path: GOAL, title: '목표 글', base: TEXT[GOAL]!, body: '# 목표 글\n\n첫 줄.\n\n고친 줄.\n', at: 1 }
  it('저장하지 않은 글은 남고, 처음 글과 같아지거나 버리면 사라진다. 내 차례의 수에는 넣지 않는다', () => {
    keepDraft(draft)
    expect(docDrafts()).toEqual([draft])
    client.setQueryData(qk.appDocs, listOf())
    expect(draw(<DocsHome model={model()} />)).toMatch(/고치다 만 글 1/)
    expect(view(GOAL)).toContain('고치다 만 글이 이 컴퓨터에 있습니다')
    expect(turnCount(docTurns(listOf()))).toBe(1)
    keepDraft({ ...draft, body: '# 목표 글\n\n첫 줄.\n\n둘째 줄.\n' })
    expect(docDraft(GOAL)).toBeNull()
    keepDraft(draft); dropDraft(GOAL)
    expect(docDrafts()).toEqual([])
  })
  it('그새 main이 바뀌었으면 새 글 위에 내가 바꾼 곳을 얹고, 같은 줄이 바뀐 곳은 잃지 않고 알린다', () => {
    const p = placeDraft(TEXT[GOAL]!.replace('첫 줄', '새 첫 줄'), draft)
    expect(p).toMatchObject({ body: '# 목표 글\n\n새 첫 줄.\n\n고친 줄.\n', missed: [], moved: true })
    const same = placeDraft(TEXT[GOAL]!.replace('둘째', '남의'), draft)
    // 얹지 못한 줄은 남긴 글에 함께 남아, 화면을 다시 열어도 보인다
    keepDraft({ ...draft, base: same.base, body: same.body, missed: same.missed })
    expect(placeDraft(same.base, docDraft(GOAL))).toMatchObject({ missed: same.missed, moved: true })
    expect(placeDraft(same.base.replace('첫 줄', '또 바뀐 줄'), docDraft(GOAL)).missed).toEqual(same.missed)
    askEdit({ path: GOAL, how: 'edit' }); expect(view(GOAL, listOf(), { text: same.base })).toContain('1곳은 같은 줄이 함께 바뀌어')
    expect(same.missed.flatMap((h) => h.add)).toContain('고친 줄.')
    expect(same.body).toContain('남의 줄.')
  })
  it('돌아온 글은 쓰던 글을 덮지 않는다: 다른 줄이면 함께, 같은 줄이면 얹지 못한 줄로 남는다', () => {
    const base = TEXT[GOAL]!, back = (text: string) => ({ base, text })
    keepDraft(draft); joinDraft(GOAL, '목표 글', back(base.replace('첫 줄', '앞서 저장한 줄')))
    expect(docDraft(GOAL)).toMatchObject({ body: '# 목표 글\n\n앞서 저장한 줄.\n\n고친 줄.\n' })
    keepDraft(draft); joinDraft(GOAL, '목표 글', back(base.replace('둘째', '앞서 저장한')))
    expect(docDraft(GOAL)!.body).toContain('고친 줄.'); expect(docDraft(GOAL)!.missed!.flatMap((h) => h.add)).toContain('앞서 저장한 줄.')
    // 앞의 저장이 얹힌 글에서 쓰던 것: 앞의 저장이 빠진 새 글 위에서도 둘 다 남는다
    const over = base.replace('첫 줄', '앞서 저장한 줄')
    keepDraft({ ...draft, base: over, body: '# 목표 글\n\n앞서 저장한 줄.\n\n고친 줄.\n' }); joinDraft(GOAL, '목표 글', back(over))
    expect(placeDraft(base, docDraft(GOAL)).body).toBe('# 목표 글\n\n앞서 저장한 줄.\n\n고친 줄.\n')
    dropDraft(GOAL); joinDraft(GOAL, '목표 글', back(over)); expect(docDraft(GOAL)!.body).toContain('앞서 저장한 줄.')
  })
  it('속성까지 고친 글이 돌아오면 「변경사항」으로 보이고, 편집기에 싣지 못하는 속성의 줄도 초안에 남는다', () => {
    const base = TEXT[GOAL]!, text = base.replace('[가]', '[나]').replace('첫 줄', '앞서 저장한 줄'), added = () => docDraft(GOAL)!.missed!.flatMap((h) => h.add)
    const over = { ...draft, base: text, body: '# 목표 글\n\n앞서 저장한 줄.\n\n고친 줄.\n' }
    for (const had of [null, draft, over]) {
      dropDraft(GOAL); if (had) keepDraft(had)
      expect(takeBack(GOAL, '목표 글', { base, text }, false)).toMatchObject({ from: base, to: text, note: expect.stringContaining('속성') })
      expect(docDraft(GOAL)!.body).toContain('앞서 저장한 줄.'); expect(added()).toEqual(['area: [나]'])
      if (had) expect(docDraft(GOAL)!.body).toContain('고친 줄.')
    }
    // 속성만 고쳤어도 남는다
    dropDraft(GOAL); takeBack(GOAL, '목표 글', { base, text: base.replace('[가]', '[나]') }, false); expect(added()).toEqual(['area: [나]'])
  })
  it('앞의 저장 위에서 같은 줄을 더 고쳤으면, 빼지 못한 앞의 줄도 남는다', () => {
    const base = TEXT[GOAL]!, back = base.replace('첫 줄', '앞서 저장한 줄')
    // 초안의 처음 글: 앞의 저장이 얹혔고, 맞닿은 줄을 main이 또 바꿨다
    keepDraft({ ...draft, base: back.replace('앞서 저장한 줄.\n', '앞서 저장한 줄.\n남의 줄.\n'), body: '# 목표 글\n\n앞서 저장한 줄.\n남의 줄.\n\n고친 줄.\n' })
    joinDraft(GOAL, '목표 글', { base, text: back })
    expect(docDraft(GOAL)!.missed!.flatMap((h) => h.add)).toContain('앞서 저장한 줄.')
  })
  it('폰에서는 편집기를 열지 않고 「변경사항」으로 보이고, 글은 이 기기에 남긴다', () => {
    const base = TEXT[GOAL]!, text = base.replace('첫 줄', '앞서 저장한 줄')
    expect(takeBack(GOAL, '목표 글', { base, text }, true)).toMatchObject({ from: base, to: text, note: expect.stringContaining('이 기기에') })
    expect(docDraft(GOAL)!.body).toContain('앞서 저장한 줄.')
    dropDraft(GOAL); expect(takeBack(GOAL, '목표 글', { base, text }, false)).toBeNull()
  })
  it('버린 글은 알림에서 되살린다', () => {
    const sent: { action?: { run(): void } }[] = [], g = globalThis as { window?: unknown }, had = g.window
    vi.stubGlobal('window', { dispatchEvent: (e: CustomEvent<{ action?: { run(): void } }>) => { if (e.type === 'rw:flash') sent.push(e.detail) } })
    const missed = [{ at: 1, to: 1, del: [], add: ['남은 줄'] }]
    keepDraft({ ...draft, missed }); discardDraft(GOAL)
    expect(docDraft(GOAL)).toBeNull(); expect(sent).toHaveLength(1)
    sent[0]!.action!.run(); expect(docDraft(GOAL)).toMatchObject({ body: draft.body, missed })
    discardDraft('없는 글'); expect(sent).toHaveLength(1)
    vi.stubGlobal('window', had)
  })
  it('「바뀐 곳」은 저장할 글의 바뀐 줄과 같다', () => {
    const next = withBody(draft.base, draft.body), html = draw(<Changes from={draft.base} to={next} />)
    const lines = (cls: string) => [...html.matchAll(new RegExp(`<div class="kcard-diff-${cls}">.*?</span>(.*?)</div>`, 'gs'))].map((m) => m[1]!.replace(/<[^>]+>/g, '').trim())
    const hunks = docHunks(draft.base, next)
    expect(lines('del')).toEqual(hunks.flatMap((h) => h.del).filter(Boolean))
    expect(lines('add')).toEqual(hunks.flatMap((h) => h.add).filter(Boolean))
  })
})

describe('바뀐 줄은 원문 그대로 보인다', () => {
  const html = (from: string, to: string) => draw(<Changes from={from} to={to} />)
  const lines = (h: string) => [...h.matchAll(/<div class="kcard-diff-(del|add)">.*?<\/span>(.*?)<\/div>/gs)].map((m) => `${m[1]} ${m[2]!.replace(/<[^>]+>/g, '').trim()}`)
  it('링크의 주소와 링크를 정한 줄이 바뀐 것', () => {
    expect(lines(html('[글](a.md)\n', '[글](b.md)\n'))).toEqual(['del [글](a.md)', 'add [글](b.md)'])
    expect(lines(html('가\n', '가\n[x]: https://example.com\n<!-- 숨은 말 -->\n'))).toEqual(['add [x]: https://example.com', 'add &lt;!-- 숨은 말 --&gt;'])
  })
  it('들여쓰기 · 줄 끝의 빈칸 · 빈 줄 · 보이지 않는 글자만 바뀐 것', () => {
    expect(lines(html('- 가\n', '  - 가\n'))).toEqual(['del - 가', 'add ··- 가'])
    expect(lines(html('가\n', '\t가  \n'))).toEqual(['del 가', 'add →가··'])
    expect(lines(html('가\n나\n', '가\n\n나\n'))).toEqual(['add 빈 줄'])
    expect(lines(html('가나\n', '가\u200b나\n'))).toEqual(['del 가나', 'add 가U+200B나'])
    expect(html('가\r\n나\r\n', '가\n나\r\n')).toContain('줄 끝의 글자만 바뀐 줄 1')
    expect(html('가\n', '가\n')).toContain('변경사항이 없습니다')
  })
})

describe('승인 (C33 · C40)', () => {
  const page = (text: string, o: Partial<AppDocFile> = {}) => view(SPEC, listOf({}, { ...TEXT, [SPEC]: text }), { text, ...o })
  it('다른 에이전트가 견주지 않았거나 네 칸이 비면 「승인」이 없다. 건드리는 고위험 파일은 앱이 적는다', () => {
    expect(button(page(spec()), '승인')).toContain('primary')
    const alone = page(spec({ end: '' }))
    expect(button(alone, '승인')).toBeUndefined()
    expect(alone).toContain('아직 다른 에이전트가 견주지 않음')
    expect(button(page(spec({ own: OWN.replace('- **위험.** 없음.\n', '') })), '승인')).toBeUndefined()
    const list = listOf(), risky = listOf({ docs: list.docs.map((d) => (d.path === SPEC ? { ...d, risk: ['apps/server/src/highRisk.ts'] } : d)) })
    expect(view(SPEC, risky)).toContain('apps/server/src/highRisk.ts')
  })
  it('글 전체의 결정은 하단 띠에만 있다. 정할 것이 남으면 수와 「정할 것 보기」, 결정할 것이 없으면 띠가 없다 (명세 177 C1 · C2 · C6)', () => {
    const bar = (html: string) => /data-ui="하단 띠".*$/s.exec(html)?.[0], head = (html: string) => html.slice(0, html.indexOf('data-ui="하단 띠"'))
    const ready = page(spec())
    expect(button(bar(ready)!, '승인')).toBeDefined(); expect(button(head(ready), '승인')).toBeUndefined()
    const asks = OWN.replace(/- \*\*정할 것\.\*\*.*\n/, '- **정할 것.** 둘.\n') + '**정할 것.**\n- Q1. 하나?\n  - 선택: 가\n  - 선택: 나\n- Q2. 둘?\n- Q3. 셋?\n  - 답: 2026-12-24 · 가\n\n'
    const left = page(spec({ own: asks }))
    expect(bar(left)).toContain('정할 것 2개'); expect(button(bar(left)!, '정할 것 보기')).toBeDefined(); expect(button(left, '승인')).toBeUndefined()
    expect(left.match(/data-ui="물음 카드"/g)).toHaveLength(2); expect(left.match(/data-ui="답한 물음"/g)).toHaveLength(1)
    expect(bar(page(spec({ approval: '2026-12-24 앱에서 「승인」 단추를 누름 · 글 `abcdef123456`.' })))).toBeUndefined()
    expect(bar(view(RULE))).toBeUndefined()
  })
  it('견줌이 끝나지 못했으면 까닭과 「다시 시도」가 있고, 끝났거나 도는 중이면 없다', () => {
    const at = (text: string, checks: AppDocCheck[]) => view(SPEC, listOf({ checks }, { ...TEXT, [SPEC]: text }), { text })
    const one = (o: Partial<AppDocCheck>) => check({ kind: 'compare', path: SPEC, words: null, files: [], ...o }), none = spec({ end: '' })
    const failed = at(none, [one({ state: 'failed', error: '답이 끝나지 않음' })])
    expect(button(failed, '견줌 다시 시도')).toBeDefined(); expect(failed).toContain('답이 끝나지 않음')
    for (const html of [at(none, []), at(none, [one({ state: 'running' })]), at(spec(), [one({ state: 'done' })])]) expect(button(html, '견줌 다시 시도')).toBeUndefined()
    expect(button(at(spec({ end: COMPARED.replace('맞음', '빠짐 — 위험') }), []), '견줌 다시 시도')).toBeDefined()
  })
  it('승인한 때와 길이 「속성」에 보이고, 취소할 수 있다', () => {
    const pressed = page(spec({ approval: '2026-12-24 앱에서 「승인」 단추를 누름 · 글 `abcdef123456`.' }))
    expect(pressed).toContain('12/24 · 앱의 단추')
    expect(button(pressed, '승인 취소')).toBeDefined()
    expect(button(pressed, '승인')).toBeUndefined()
    expect(page(spec({ approval: '2026-12-24 사용자: 「승인」' }))).toContain('12/24 · 대화의 말')
  })
  it('승인한 뒤 칸이 바뀌었으면 바뀐 곳을 보이고 다시 승인한다', () => {
    const list = listOf(), base = list.docs.find((d) => d.path === SPEC)!
    const html = view(SPEC, { ...list, docs: [{ ...base, spec: { ...base.spec!, state: '승인 기다림', changedSections: ['완료 조건'] } }] }, { approved: '앞의 글' })
    expect(html).toContain('승인한 뒤 바뀐 칸: 완료 조건')
    expect(button(html, '바뀐 곳 보기')).toBeDefined()
    expect(button(html, '승인')).toBeDefined()
  })
  it('변경사항을 연 단추가 같은 자리에서 돌아가는 단추가 된다. 단추 없이 열린 변경사항에는 돌아가는 줄이 있다', () => {
    const calls: string[] = []
    const bar = (open: boolean) => ChangedBar({ sections: ['완료 조건'], before: '앞', now: '뒤', open, onCompare: () => calls.push('열기'), onBack: () => calls.push('돌아가기') })
    const press = (open: boolean) => { for (const c of [bar(open).props.children].flat(3)) if (c?.props?.['data-ui'] === '바뀐 곳 보기') c.props.onClick() }
    press(false); press(true)
    expect(calls).toEqual(['열기', '돌아가기'])
    expect(draw(bar(false))).not.toContain('글로 돌아가기')
    expect(draw(bar(true)).match(/<button/g)).toHaveLength(1)
    expect(draw(bar(true))).toContain('글로 돌아가기')
    expect(button(draw(<CompareBar note="승인하지 않았습니다" onBack={() => {}} />), '글로 돌아가기')).toBeDefined()
  })
})

describe('고친 글이 가는 길 (C8 · C42 · C49)', () => {
  const bar = (o: Partial<AppDocWrite>) => view(GOAL, listOf({ writes: [write(o)] }))
  it('상태마다 할 수 있는 것이 그 글 위에 있다', () => {
    expect(bar({})).toContain('검사가 통과하면 자동으로 합쳐집니다')
    expect(bar({ locked: true })).toContain('검사가 통과하면 자동으로 합쳐집니다')
    expect(bar({ locked: true, highRisk: true })).toContain('합치기 전 브리핑을 보고 합칩니다')
    expect(bar({ state: 'changed', error: '전한 대화가 넣지 않음' })).toContain('전한 대화가 넣지 않음')
    expect(button(bar({ state: 'blocked', chat: 'c1' }), '다시 보내기')).toBeDefined()
    expect(bar({ state: 'queued', pr: null })).toContain('연결되면 보냅니다')
    const stuck = bar({ state: 'blocked', error: '검사가 떨어짐' })
    for (const ui of ['막힌 PR 맡기기', '버리기']) expect(button(stuck, ui)).toBeDefined()
    expect(button(bar({ state: 'briefing' }), '브리핑 받기')).toBeDefined()
    expect(button(bar({ state: 'changed' }), '이어서 고치기')).toBeDefined()
    expect(button(bar({ state: 'merged', undo: true }), '되돌리기')).toBeDefined()
    expect(bar({ state: 'merged', undo: false })).not.toContain('data-ui="합침"')
    expect(writeOn([write({ did: ['compare'] })], GOAL)).toBeUndefined()
  })
  it('PR의 댓글로 답한 일은 단 것과 아직 달지 못한 것의 말이 다르다', () => {
    const told = (error: string | null) => bar({ state: 'told', pr: null, chat: null, from: 'pr:31', error })
    expect(told(null)).toContain('답을 PR #31의 댓글로 남겼습니다')
    const not = told('아직 댓글을 달지 못했습니다: 거절. 다시 보냅니다')
    expect(not).toContain('PR #31에 남길 답: 아직 댓글을 달지 못했습니다: 거절. 다시 보냅니다'); expect(not).not.toContain('남겼습니다')
  })
  it('어느 상태에서나 나가는 길이 있다: 맡긴 대화가 있어도, PR이 없어도', () => {
    const out: Record<AppDocWrite['state'], string> = { queued: '버리기', opening: '버리기', waiting: '버리기', briefing: '버리기', blocked: '버리기', told: '버리기', changed: '이어서 고치기', merged: '되돌리기' }
    for (const s of AppDocWriteShape.shape.state.options) for (const chat of [null, 'c1']) for (const pr of [null, write().pr]) {
      const html = bar({ state: s, chat, pr, error: '이유', undo: s === 'merged' })
      expect(button(html, out[s]), `${s} · ${chat} · ${!!pr}`).toBeDefined()
      if (pr && s !== 'told' && s !== 'queued') expect(html).toContain(pr.url)
    }
    expect(button(bar({ state: 'changed', did: ['approve'] }), '새 글 보기')).toBeDefined()
  })
  it('돌아온 글은 그 뒤에 또 저장해도 글 위에 남는다. 초안에 한 일은 그 초안에도 보인다', () => {
    const back = write({ id: 'old', state: 'changed', at: '2026-12-01T00:00:00Z' })
    expect(writeOn([write(), back], GOAL)?.id).toBe('old')
    const src = { kind: 'chat' as const, id: 'chat:c1', name: 'c1', pr: null, branch: null, url: null }, list = listOf({ writes: [write({ path: SPEC, state: 'told', chat: 'c1', did: ['answer'], from: 'chat:c1' })] })
    client.setQueryData(qk.appDocs, list); client.setQueryData(qk.appDocFile(SPEC, src.id), { path: SPEC, from: src.id, text: TEXT[SPEC]!, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: true, fullPath: null })
    expect(button(draw(<DocView model={model(list)} path={SPEC} from={src.id} rightOpen={false} onSaved={() => {}} />), '버리기')).toBeDefined()
  })
  it('막힌 PR과 합치기 전 브리핑은 내 차례에 한 번씩 세고, 맡긴 PR은 세지 않는다', () => {
    const turns = (...writes: AppDocWrite[]) => docTurns(listOf({ writes, docs: [] })).map((x) => [x.kind, x.why])
    expect(turns(write({ state: 'briefing' }))).toEqual([['approve', '합치기 전 브리핑']])
    expect(turns(write({ state: 'blocked' }))).toEqual([['stuck', '합치지 못함']])
    expect(turns(write({ state: 'blocked', chat: 'c1' }), write({ state: 'waiting' }), write({ state: 'merged' }))).toEqual([])
  })
  it('합친 잠긴 글은 알림 종의 소식 하나이고 답할 것으로 세지 않는다', () => {
    client.setQueryData(qk.appDocs, listOf({ docs: [], writes: [write({ path: RULE, state: 'merged', locked: true }), write({ id: 'w2', state: 'merged' }), write({ id: 'w3', state: 'waiting', locked: true })] }))
    let notices: ReturnType<typeof noticesOf> = []
    function Read() { notices = noticesOf({ counts: useNoticeCounts() }).filter((x) => x.kind === 'doc'); return null }
    draw(<Read />)
    expect(notices.map((x) => x.text)).toEqual([expect.stringContaining('잠긴 글을 합쳤습니다')])
    expect(needCount(notices)).toBe(0)
  })
  it('앱이 사용자의 고침으로 연 PR은 맡은 에이전트로 보이지 않는다', () => {
    const claim = { spec: SPEC, by: 'line' as const, pr: 9, url: '', title: '', branch: 'b', draft: false, empty: false, updated: '', stalled: false, holder: { kind: 'outside' as const } }
    const claims = { claims: [claim, { ...claim, pr: 10 }], at: 'x', error: null }
    expect(withoutOwn(claims, [write()])?.claims.map((c) => c.pr)).toEqual([10])
  })
  it('GitHub에 닿지 못하면 받은 때와 두었다가 보낸다는 말이 보인다', () => {
    client.setQueryData(qk.appDocs, listOf({ prs: { at: null, error: '연결 없음' } }))
    const html = draw(<DocsPage route={{ page: 'docs', view: 'specs' }} rightOpen={false} onSaved={() => {}} />)
    expect(html).toMatch(/GitHub에 닿지 못해 .*에 받은 글을 보입니다/)
    expect(html).toContain('이 컴퓨터에 두었다가 연결되면 보냅니다')
  })
  it('받은 때는 문서 홈의 설명 줄에만 있고, 닿지 못하면 알림이 대신한다', () => {
    const page = (view?: string) => draw(<DocsPage route={{ page: 'docs', view }} rightOpen={false} onSaved={() => {}} />)
    client.setQueryData(qk.appDocs, listOf({}))
    expect(page()).toContain('data-ui="받은 때"')
    expect(page('specs')).not.toContain('data-ui="받은 때"')
    client.setQueryData(qk.appDocs, listOf({ prs: { at: null, error: '연결 없음' } }))
    expect(page()).not.toContain('data-ui="받은 때"')
  })
})

describe('경로만 적힌 링크로 연 글 (12/28 피드백)', () => {
  const src = { kind: 'pr' as const, id: 'pr:7', name: 'claude/x', pr: 7, url: 'https://github.com/a/b/pull/7' }
  const draftOf = (trusted: boolean) => ({ path: SPEC, title: '초안 명세', trusted, updated: null, spec: trusted ? readSpecDoc(TEXT[SPEC]!, { file: SPEC }) : null, risk: [], sources: [src] })
  const { [SPEC]: _, ...others } = TEXT
  const page = (from?: string) => draw(<DocsPage route={{ page: 'docs', view: 'doc', id: SPEC, ...(from && { from }) }} rightOpen={false} onSaved={() => {}} />)
  const put = (list: AppDocs) => {
    client.setQueryData(qk.appDocs, list)
    client.setQueryData(qk.appDocFile(SPEC, src.id), { path: SPEC, from: src.id, text: TEXT[SPEC]!, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
  }
  it('main에 없고 초안이 있으면 그 초안을 초안 알림과 함께 연다', () => {
    put(listOf({ drafts: [draftOf(true)] }, others))
    expect(page()).toContain('data-ui="초안 알림"')
    expect(page()).toContain('data-ui="명세의 칸"')
    expect(page()).toBe(page(src.id))
  })
  it('대화의 글이 있으면 거기서 승인하고, 승인할 수 없으면 까닭과 다음에 할 일을 보인다 (2027-01-02 피드백)', () => {
    const chat = { kind: 'chat' as const, id: 'chat:c1', name: 'c1', pr: null, url: null }, plain = spec({ end: '' })
    const show = (text: string, sources: (typeof src | typeof chat)[], from: string, o: Partial<AppDocs> = {}) => {
      put(listOf({ drafts: [{ ...draftOf(true), spec: readSpecDoc(text, { file: SPEC, comparedText: text }), sources }], ...o }, others))
      client.setQueryData(qk.appDocFile(SPEC, from), { path: SPEC, from, text, hash: 'a'.repeat(64), approved: null, size: 1, updated: null, locked: false, fullPath: null } satisfies AppDocFile)
      return page(from)
    }
    expect(button(show(spec(), [chat, src], chat.id), '승인')).toBeDefined()
    const other = show(spec(), [chat, src], src.id)
    expect(button(other, '승인')).toBeUndefined(); expect(other).toContain('data-ui="승인할 글 열기"')
    expect(show(spec(), [src], src.id)).toContain('승인은 그 에이전트에게 말합니다')
    expect(show(plain, [src], src.id)).toContain('이 컴퓨터에 이 글을 쓰는 대화가 없어')
    expect(show(plain, [chat, src], chat.id)).toContain('에이전트가 글을 커밋하면 앱이 견주고')
    expect(show(plain, [chat], chat.id, { checks: [check({ kind: 'compare', path: SPEC, state: 'running' })] })).toContain('견주는 중')
    expect(show(plain, [chat], chat.id, { checks: [check({ kind: 'compare', path: SPEC, state: 'failed', error: '끊김' })] })).toContain('아래의 「다시 시도」를 누릅니다')
  })
  it('main에 있는 글은 main의 글을 열고, 남이 연 PR의 초안은 열지 않는다', () => {
    put(listOf({ drafts: [draftOf(true)] }))
    expect(page()).not.toContain('data-ui="초안 알림"')
    put(listOf({ drafts: [draftOf(false)] }, others))
    expect(page()).not.toContain('data-ui="초안 알림"')
  })
})

describe('답 · 할 일 (C15 · C43 · C49)', () => {
  const ask = { id: `${SPEC}#Q1`, title: '무엇으로 할까?', background: null, options: [{ name: '가', text: '빠르다' }, { name: '나', text: null }], source: { ko: '명세 1', en: 'spec 1' }, to: { kind: 'doc' as const, path: SPEC } }
  const todo = (id: string) => ({ id, number: null, title: id, body: '', waits: [], questions: [] })
  const put = () => client.setQueryData(qk.appDocsStatus, { status: { at: '2026-12-24T00:00:00Z', mainAt: null, version: null, prs: { at: null, error: null }, chats: true, sections: [], questions: [ask], todos: { mine: [todo('손일')], next: [todo('시작할 일')], later: [] }, unread: [], later: 0 }, text: '', recent: [] } as unknown as DevStatusReply)
  it('물음이 든 글과 번호를 한 자리로 읽는다', () => {
    expect(answerPlace(ask)).toEqual({ path: SPEC, id: 'Q1' })
    expect(answerPlace({ id: '73#Q2', to: { kind: 'todo', id: '73' } })).toEqual({ path: TODO_FILE, id: 'Q2', todo: '73' })
    expect(answerPlace({ id: `${SPEC}#Q`, to: { kind: 'doc', path: SPEC, from: 'chat:c' } })).toEqual({ path: SPEC, from: 'chat:c', id: 'Q' })
  })
  const none: Picked = { names: [], ownOn: false, own: '' }
  const three: BoardAsk = { ...ask, id: `${SPEC}#Q2`, title: '무엇을 담을까?', multi: true, options: [{ name: '제목', text: '이름을 담는다', pros: '찾기 쉽다' }, { name: '상태', text: null }, { name: '날짜', text: null }] }
  const board = (asks: BoardAsk[], o: { opened?: string; m?: ReturnType<typeof model> } = {}) => draw(<AskBoard model={o.m ?? model()} file={SPEC} title="명세" asks={asks} opened={o.opened} opts={{}} />)
  it('고르기는 표시만 바꾼다: 하나 고르기는 바꾸고, 여럿 고르기는 더하고 빼고, 다시 누르면 고르기 전이다 (피드백 2026-12-27 14:08)', () => {
    const one = press(press(none, '가', false), '나', false)
    expect(saidOf(ask, one)).toBe('나')
    expect(press(one, '나', false).names).toEqual([])
    // 직접 쓰기는 하나 고르기에서 선택지를 대신하고, 다른 것을 골라도 적은 글은 남는다
    const own = { ...press(one, null, false), own: ' 다르게 ' }
    expect(saidOf(ask, own)).toBe('다르게')
    expect(press(own, '가', false)).toEqual({ names: ['가'], ownOn: false, own: ' 다르게 ' })
    // 여럿: 누른 차례가 아니라 선택지의 차례대로 적는다
    const many = press(press(none, '날짜', true), '제목', true)
    expect(saidOf(three, many)).toBe('제목 · 날짜')
    expect(saidOf(three, { ...press(many, null, true), own: '메모' })).toBe('제목 · 날짜 · 메모')
    expect(saidOf(three, press(many, '제목', true))).toBe('날짜')
    // 선택지가 없는 물음은 적은 글이 답이다
    expect(saidOf({ options: [] }, { ...none, own: '이렇게' })).toBe('이렇게')
  })
  it('같은 글의 답은 한 요청에 모으고, 고르지 않은 물음은 보내지 않는다', () => {
    const branch: BoardAsk = { ...ask, id: `${SPEC}@chat:c#Q3`, from: 'chat:c' }, said: Record<string, string> = { [ask.id]: '가', [three.id]: '제목 · 상태', [branch.id]: '나' }
    expect(answerGroups([ask, three, { ...ask, id: `${SPEC}#Q4` }, branch], (q) => said[q.id] ?? '')).toEqual([
      { ids: [ask.id, three.id], body: { path: SPEC, answers: [{ id: 'Q1', words: '가' }, { id: 'Q2', words: '제목 · 상태' }] } },
      { ids: [branch.id], body: { path: SPEC, from: 'chat:c', answers: [{ id: 'Q3', words: '나' }] } },
    ])
  })
  it('자리 하나를 저장하지 못하면 저장한 것만 지우고, 저장하지 못한 물음을 고르지 않은 물음보다 앞에 남긴다', async () => {
    const blank: BoardAsk = { ...ask, id: `${SPEC}#Q4`, title: '고르지 않음' }, branch: BoardAsk = { ...ask, id: `${SPEC}@chat:c#Q3`, from: 'chat:c' }, last: BoardAsk = { ...branch, id: `${SPEC}@pr:31#Q5`, from: 'pr:31' }
    const asks = [blank, ask, three, branch, last], said = (q: BoardAsk) => (q === blank ? '' : '가')
    const saveWith = async (ok: boolean[]) => { const write = vi.fn(async () => ok.shift()); return { write, r: await saveAnswers(asks, said, write) } }
    // 둘째 자리에서 실패: 셋째 자리는 보내지 않는다
    const part = await saveWith([true, false, true])
    expect(part.write).toHaveBeenCalledTimes(2)
    expect(part.r).toEqual({ saved: 2, gone: new Set([ask, three].map(pickKey)), failed: 2, left: [branch, last, blank] })
    // 첫 자리에서 실패: 아무것도 지우지 않는다
    expect((await saveWith([false])).r).toEqual({ saved: 0, gone: new Set(), failed: 4, left: [ask, three, branch, last, blank] })
    // 모두 저장: 고르지 않은 물음만 남는다
    expect((await saveWith([true, true, true])).r).toEqual({ saved: 4, gone: new Set([ask, three, branch, last].map(pickKey)), failed: 0, left: [blank] })
  })
  it('대화 · 피드백의 물음은 답을 적을 글이 없어 물음의 화면에 오지 않는다', () => {
    const reply = (to: unknown) => DevStatusReplyShape.safeParse({ status: { at: '', mainAt: null, version: null, prs: { at: null, error: null }, chats: true, sections: [], questions: [{ ...ask, to }], todos: { mine: [], next: [], later: [] }, unread: [], later: 0 }, text: '', recent: [] }).success
    expect([ask.to, { kind: 'todo', id: '1' }, { kind: 'chat', id: 'c' }, { kind: 'feedback' }].map(reply)).toEqual([true, true, false, false])
  })
  it('고른 것은 다른 초안의 같은 번호나 글이 바뀐 물음에 옮겨 붙지 않는다', () => {
    const keys = [ask, { ...ask, from: 'chat:c' }, { ...ask, title: '다른 물음' }, { ...ask, id: `${SPEC}#Q2` }].map(pickKey)
    expect(new Set(keys).size).toBe(4)
    expect(pickKey({ ...ask, to: { ...ask.to, from: 'chat:c' } })).toBe(keys[1])
  })
  it('물음은 모두 카드로 보이고 하나만 펴지며, 고르기 전에는 저장할 수 없다', () => {
    const html = board([ask, three], { opened: three.id })
    expect(html.match(/data-ui="물음 줄"/g)).toHaveLength(2)
    expect(html.match(/data-ui="펼친 물음"/g)).toHaveLength(1)
    expect(html.match(/type="checkbox"/g)).toHaveLength(4)
    expect(html).toContain('여럿 고를 수 있음')
    expect(html).not.toContain('찾기 쉽다')
    expect(html).not.toContain('>추천<')
    expect(button(html, '결정 저장')).toContain('disabled')
    expect(html).not.toContain('공개 저장소')
    expect(board([{ ...three, options: [] }])).toContain('공개 저장소의 글에 적힙니다')
    // 토의를 개인 저장소에 둔 물음 (12/31): 쓴 말이 공개되지 않는다고 알린다
    const kept = board([{ ...three, options: [], talk: true }])
    expect(kept).toContain('이 글은 공개되지 않습니다'); expect(kept).not.toContain('공개 저장소의 글에 적힙니다')
  })
  const lots = (n: number): BoardAsk => ({ ...ask, multi: true, recommended: ['항목12'], options: Array.from({ length: n }, (_, i) => ({ name: `항목${i + 1}`, text: i === 2 ? '표에 쓴다' : null })) })
  it('선택지는 여섯부터 한 줄에 적고, 열둘까지 모두 보이고, 열셋부터 찾기와 여덟만 보인다. 추천과 고른 것은 접지 않는다 (명세 177)', () => {
    const rows = (html: string) => html.match(/data-ui="선택지 고르기"/g)?.length
    expect(board([lots(5)])).not.toContain('is-line')
    const twelve = board([lots(12)])
    expect(twelve).toContain('is-line'); expect(rows(twelve)).toBe(12); expect(twelve).not.toContain('data-ui="선택지 찾기"')
    const more = board([lots(15)])
    expect(rows(more)).toBe(8); expect(more).toContain('나머지 7개 보기'); expect(more).toContain('data-ui="선택지 찾기"')
    expect(shownOptions(lots(15), ['항목15'], '', false).map((o) => o.name)).toEqual(['항목1', '항목2', '항목3', '항목4', '항목5', '항목6', '항목12', '항목15'])
    expect(shownOptions(lots(15), [], ' 표에 ', false).map((o) => o.name)).toEqual(['항목3'])
    expect(shownOptions(lots(15), [], '', true)).toHaveLength(15)
  })
  it('답한 물음은 답 한 줄로 접히고, 「바꾸기」는 적힌 답에서 고른 것을 되살린다 (명세 177)', () => {
    const done = { ...three, was: '2026-12-29 · 제목 · 날짜 · 메모' }, html = board([done, ask])
    expect(html).toContain('제목 · 날짜 · 메모'); expect(html).not.toContain('2026-12-29'); expect(button(html, '답 바꾸기')).toBeDefined()
    expect(html.match(/data-ui="물음 카드"/g)).toHaveLength(1)
    expect(button(board([done], { m: { ...model(), editable: false } }), '답 바꾸기')).toBeUndefined()
    expect(button(board([{ ...done, from: 'pr:7' }]), '답 바꾸기'), '바깥 초안의 답은 그 에이전트가 적는다').toBeUndefined()
    expect(pickedFrom(done)).toEqual({ names: ['제목', '날짜'], ownOn: true, own: '메모' })
    expect(pickedFrom({ ...ask, was: '2026-12-29 · 나' })).toEqual({ names: ['나'], ownOn: false, own: '' })
    expect(answerGroups([done], () => '상태')[0]!.body.answers).toEqual([{ id: 'Q2', words: '상태', was: done.was }])
  })
  it('적힌 장점 · 단점 · 영향만 보이고, 고칠 수 없는 앱에는 고르는 칸과 저장이 없다', () => {
    const html = board([{ ...ask, options: [{ name: '가', text: null, pros: '빠르다', effect: '바로 된다' }, { name: '나', text: null }] }], { m: { ...model(), editable: false } })
    expect(html).toMatch(/<dt>장점<\/dt><dd>빠르다<\/dd><dt>영향<\/dt><dd>바로 된다<\/dd>/)
    expect(html).not.toContain('<dt>단점')
    const read = board([ask], { m: { ...model(), editable: false } })
    expect(read).toContain('빠르다')
    expect(read).not.toContain('<input')
    expect(button(read, '결정 저장')).toBeUndefined()
  })
  it('질문은 어느 글의 어느 물음인지와 결정이 아님을 적는다', () => {
    expect(questionText('1 명세', ask, ' 뭐가 달라지나요? ')).toBe('「1 명세」의 정할 것 「무엇으로 할까?」에 대한 의견이나 질문입니다. 아직 결정한 것이 아닙니다.\n\n뭐가 달라지나요?')
  })
  it('물음의 주소를 열면 그 글의 정할 것이 보인다', () => {
    put()
    const html = draw(<AskPage model={model()} id={ask.id} />)
    expect(html).toContain('정할 것 1')
    expect(html.match(/data-ui="선택지 고르기"/g)).toHaveLength(2)
  })
  it('내가 할 일에는 「했음」이 있다. 할 일을 더할 수 있다', () => {
    put()
    const html = draw(<TodoPage model={model()} id="손일" />)
    expect(button(html, '했음')).toBeDefined()
    expect(html).toContain('할 일 추가')
    const home = draw(<DocsHome model={model(listOf({ docs: [], todo: { mine: [{ id: '손일', title: '손일' }], asks: [] } }))} />)
    expect(button(home, '했음')).toBeDefined()
  })
})
