// 문서 홈 · 개발 현황 · 할 일 · 물음 한 장 (명세 133 PR 2b: C4 · C28 · C31 · C44)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDevStatus, devStatusText, openTodos, readSpecDoc, readTodo, STATUS_ROWS, todoAsks, type StatusTo } from '@rw/core'
import type { AppDocs, DevStatusReply } from '../api'
import { ABOUT_INDEX } from '../about/pages'
import { go } from '../router'
import { qk } from '../queries'
import { DocsHome } from './DocsHome'
import { CALM, COMPARED, okOn, OWN, PLAIN } from './sample.fixture'
import { docsModel } from './model'
import { AskPage, groupsShown, nextAsk, openTo, pickedFirst, StatusPage, TodoPage } from './StatusPages'
import { docTurns, turnCount } from './turns'

vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))
vi.mock('../router', async (load) => ({ ...await load<typeof import('../router')>(), go: vi.fn() }))

const S = (n: number) => `.agents/specs/${n}-x.md`
const spec = (n: number, o: { status?: string; ok?: boolean; conds?: string; ask?: string } = {}) => `---\narea: [가]\n${o.status ? `status: ${o.status}\n` : ''}---\n# ${n} 명세 ${n}\n\n${o.status ? OWN : ''}**목표.** 가.\n\n${o.ask ? `**정할 것.**\n${o.ask}\n\n` : ''}**완료 조건.**\n${o.conds ?? '- C1. 하나 (시험)'}\n\n**승인.** ${o.ok ? '2026-12-20 사용자: 「승인」' : '승인 전.'}\n${o.status ? COMPARED : ''}`
const CHECK = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n- C2. 둘 (사용자 확인)\n- C3. 셋 (사용자 확인)'
const ASK = '- Q1. 무엇으로 할까?\n  - 배경: 셋 가운데 하나다.\n  - 선택: 가 — 빠르다\n  - 선택: 나 — 싸다'
const TEXTS: Record<string, string> = {
  [S(1)]: spec(1, { status: '승인 기다림' }), [S(2)]: spec(2, { ok: true, ask: ASK }),
  ...Object.fromEntries([3, 4, 5, 6, 7, 8].map((n) => [S(n), spec(n, { ok: true, conds: CHECK })])), [S(9)]: spec(9, { ok: true }),
}
const TODO = `# 할 일\n\n## 내가 할 일\n\n${[1, 2, 3, 4, 5].map((n) => `- **손일 ${n}.** 글 ${n}`).join('\n')}\n\n## 다음\n\n- **31 시작할 일.** [글](notes/a.md)\n- **32 기다리는 일.** 글\n  - 기다림: 명세 9\n\n## 나중에\n\n${[1, 2, 3, 4, 5, 6, 7].map((n) => `- **뒷일 ${n}.** 글`).join('\n')}\n`
const read = (p: string) => readSpecDoc(TEXTS[p]!, { file: p, comparedText: TEXTS[p]!, pressed: okOn(TEXTS[p]!, p) })
const specs = Object.keys(TEXTS).map(read), todos = openTodos(readTodo(TODO), specs)
const list: AppDocs = {
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts: [], ...CALM,
  docs: Object.keys(TEXTS).map((p) => ({ path: p, title: { ko: read(p).title }, summary: null, updated: '2026-12-20', locked: false, spec: read(p), ...PLAIN })),
  todo: { mine: todos.mine.map(({ id, title }) => ({ id, title })), asks: todoAsks(todos).map(({ id, title, todo }) => ({ id, title, todo })) },
}
const pr = (number: number, trusted: boolean) => ({ number, title: trusted ? '우리 PR' : '남의 PR 제목', branch: `b${number}`, files: ['a.ts'], updatedAt: '2026-12-24T00:00:00Z', url: `https://github.com/a/b/pull/${number}`, trusted })
const status = buildDevStatus({ specs: specs.map((x) => ({ spec: x })), prs: [pr(5, true), pr(6, false)], merged: [], todo: readTodo(TODO), chats: null, at: '2026-12-24T00:00:00Z', prsAt: '2026-12-24T00:00:00Z' })
const reply: DevStatusReply = { status, text: devStatusText(status)!, recent: [S(2), S(1)] }
const model = docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' })

const client = new QueryClient()
client.setQueryData(qk.appDocsStatus, reply)
beforeEach(() => { vi.mocked(go).mockClear() })
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const items = (html: string, ui: string) => [...html.matchAll(new RegExp(`data-ui="${ui}" data-ui-item="([^"]*)"`, 'g'))].map((m) => m[1])

describe('문서 홈 (C4)', () => {
  const home = draw(<DocsHome model={model} />)
  it('내 차례의 수는 갈래의 수를 더한 것이고, 네 갈래가 정한 차례로 선다', () => {
    const turns = docTurns(list)
    expect(turnCount(turns)).toBe(1 + 1 + 12 + 5)
    expect(home).toMatch(/내 차례 <span class="rail-count">19<\/span>/)
    expect([...home.matchAll(/class="side-label">([^<]+)/g)].map((m) => m[1])).toEqual(['승인할 글 1', '정할 것 1', '확인할 것 12', '내가 할 일 5'])
  })
  it('확인할 것은 명세마다 한 줄, 세 줄까지 보이고, 내가 할 일은 모두 보인다', () => {
    const rows = items(home, '내 차례 글 줄')
    expect(rows.filter((x) => /명세 [3-8]$/.test(x!))).toHaveLength(3)
    expect(rows.filter((x) => x!.startsWith('손일'))).toHaveLength(5)
    expect(home).toContain('명세 6개 모두 보기')
  })
  it('고칠 수 없는 앱에는 답하고 끝내는 버튼이 없다', () => {
    const model = docsModel({ list: { ...list, editable: false }, index: ABOUT_INDEX, about: [], lang: 'ko' })
    for (const html of [draw(<DocsHome model={model} />), draw(<StatusPage model={model} />), draw(<TodoPage model={model} />), draw(<AskPage model={model} id={`${S(2)}#Q1`} />)]) expect(html).not.toMatch(/>(승인|맞음|다름|답하기|했음|할 일 더하기|에이전트에게 맡기기)</)
  })
})

describe('개발 현황 (C31)', () => {
  const html = draw(<StatusPage model={model} />)
  it('화면의 갈래와 줄이 에이전트가 받는 글과 같은 차례로 같다', () => {
    const groups = status.sections.flatMap(groupsShown), shown = groups.flatMap((g) => g.rows.slice(0, STATUS_ROWS).map((r) => r.title))
    expect([...html.matchAll(/data-ui="([^"]*)" data-ui-item="([^"]*)"/g)].filter((m) => ['개발 현황 줄', '겹치는 파일'].includes(m[1]!)).map((m) => m[2])).toEqual(shown)
    let at = 0
    for (const title of shown) { const i = reply.text.indexOf(title, at); expect(i, title).toBeGreaterThanOrEqual(at); at = i }
    for (const s of status.sections) { expect(html).toContain(`${s.name.ko}<span class="muted">${s.count}</span>`); expect(reply.text).toContain(`${s.name.ko} (${s.count})`) }
  })
  it('열린 PR을 받지 못했거나 읽지 못한 할 일이 있으면 화면도 그렇다고 말한다', () => {
    const s = buildDevStatus({ specs: specs.map((x) => ({ spec: x })), prs: [], merged: [], todo: readTodo('## 잘못 적은 갈래\n- 잃을 뻔한 일\n'), at: '2026-12-24T00:00:00Z', prsError: 'gh 없음' }), other = new QueryClient()
    other.setQueryData(qk.appDocsStatus, { ...reply, status: s, text: devStatusText(s)! })
    for (const page of [<StatusPage model={model} />, <TodoPage model={model} />]) {
      const out = renderToStaticMarkup(<QueryClientProvider client={other}>{page}</QueryClientProvider>)
      expect(out).toMatch(/승인한 명세 모름.*누가 맡았는지 모릅니다/)
      expect(out).toContain('읽지 못한 줄 1개: 「잃을 뻔한 일」')
    }
  })
  it('다른 계정의 PR 제목은 나오지 않는다 (C41)', () => {
    expect(html).toContain('우리 PR')
    expect(html + reply.text).not.toContain('남의 PR 제목')
  })
  it('줄을 누르면 그 글 · PR · 할 일 · 물음이 열린다', () => {
    const open = vi.fn(); vi.stubGlobal('window', { open })
    const all: StatusTo[] = [{ kind: 'doc', path: S(1) }, { kind: 'todo', id: '31' }, { kind: 'ask', id: '32#Q1' }, { kind: 'chat', id: 'c' }, { kind: 'feedback' }]
    for (const to of all) openTo(model, to)
    expect(vi.mocked(go).mock.calls.map((c) => c[0])).toEqual([{ page: 'docs', view: 'doc', id: S(1) }, { page: 'docs', view: 'todo', id: '31' }, { page: 'docs', view: 'ask', id: '32#Q1' }, { page: 'agent', id: 'c' }, { page: 'feedback' }])
    openTo(model, { kind: 'pr', url: 'https://github.com/a/b/pull/5' })
    expect(open).toHaveBeenCalledWith('https://github.com/a/b/pull/5', '_blank', 'noreferrer')
    vi.unstubAllGlobals()
  })
})

describe('할 일과 물음 한 장', () => {
  it('고른 할 일은 접힌 줄 뒤에 있어도 펼쳐 보인다', () => {
    const html = draw(<TodoPage model={model} id="뒷일 7" />)
    expect(html).toMatch(/data-ui-item="뒷일 7" aria-expanded="true"/)
    expect(pickedFirst(status.todos.later, '없는 것')).toBe(status.todos.later)
    for (const s of ['승인한 명세 2', '명세가 없는 할 일 1', '기다리는 할 일 1']) expect(html).toContain(s)
  })
  it('내가 할 일은 문서 홈에서 누른 하나만 펴서 보인다 (12/27 사용자 결정)', () => {
    expect(draw(<TodoPage model={model} />)).not.toContain('손일')
    const html = draw(<TodoPage model={model} id="손일 4" />)
    expect(items(html, '할 일 줄').filter((x) => x!.startsWith('손일'))).toEqual(['손일 4'])
    expect(html).toContain('글 4')
  })
  it('물음은 배경과 선택지를 보이고, 답한 물음의 주소는 없어졌다고 말한다', () => {
    const html = draw(<AskPage model={model} id={`${S(2)}#Q1`} />)
    for (const s of ['무엇으로 할까?', '셋 가운데 하나다.', '빠르다', '추천']) expect(html).toContain(s)
    expect(html.match(/추천/g)).toHaveLength(1)
    expect(draw(<AskPage model={model} id="x#Q9" />)).toContain('이미 답했거나 없어진 물음입니다')
    const q = status.questions[0]!
    expect(nextAsk([q], q.id)).toBeUndefined()
    // 같은 글의 물음은 이미 한 화면에 있다: 다른 글의 것만 다음 물음이다
    const other = { ...q, id: '32#Q1', to: { kind: 'todo' as const, id: '32' } }
    expect(nextAsk([q, { ...q, id: 'b' }], q.id)).toBeUndefined()
    expect(nextAsk([q, { ...q, id: 'b' }, other], q.id)?.id).toBe(other.id)
    expect(nextAsk([q, other], other.id)?.id).toBe(q.id)
  })
})
