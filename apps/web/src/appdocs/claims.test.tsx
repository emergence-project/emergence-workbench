// 명세를 맡은 에이전트와 앱 문서의 내 차례 (명세 133 C7 · C30 · C38)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readSpecDoc, TODO_FILE } from '@rw/core'
import type { AppDocs, ChatRow, SpecClaim, SpecClaims } from '../api'
import { APP_RID } from '../api'
import type { ChatListed } from '../chatArchive'
import { ABOUT_INDEX } from '../about/pages'
import { AgentSide } from '../AgentChatList'
import { ChatLine } from '../AgentChatParts'
import { needCount, noticesOf } from '../NoticeBell'
import { useNoticeCounts } from '../noticeCounts'
import { noticeTurns, turnSum } from '../phone/turns'
import { qk, queryClient } from '../queries'
import { AgentLine, claimsOn, claimsOutside, DocAgentPanel, freeUnits, outsideShown, TakeButton, takeOf } from './claims'
import { docsRailRoute, DocsRailCount } from './DocsRail'
import { DocsSide } from './DocsSide'
import { CALM, COMPARED, okOn, OWN, PLAIN } from './sample.fixture'
import { docsModel } from './model'
import { docTurns, turnCount } from './turns'

// 화면의 작은 저장소들은 서버에서 그릴 값이 없다: 시험에서는 지금 값을 그대로 읽는다
vi.mock('react', async (load) => ({ ...await load<typeof import('react')>(), useSyncExternalStore: (_: unknown, now: () => unknown) => now() }))

const S = (n: number) => `.agents/specs/${n}-x.md`
const text = (n: number, o: { status?: string; ok?: boolean; conds?: string; ask?: string } = {}) => `---\narea: [가]\n${o.status ? `status: ${o.status}\n` : ''}---\n# ${n} 명세 ${n}\n\n${o.status ? OWN : ''}**목표.** 가.\n\n${o.ask ? `**정할 것.**\n${o.ask}\n\n` : ''}**완료 조건.**\n${o.conds ?? '- C1. 하나 (시험)'}\n\n**승인.** ${o.ok ? '2026-12-20 사용자: 「승인」' : '승인 전.'}\n${o.status ? COMPARED : ''}`
const CHECK = '- [x] C1. 하나 (시험)\n  - 근거: #8\n  - 확인: 2026-12-21 · 맞음\n- C2. 둘 (사용자 확인)\n- C3. 셋 (사용자 확인)'
const docs = (texts: Record<string, string>, drafts: AppDocs['drafts'] = []): AppDocs => ({
  source: 'main', admin: true, commit: 'c', fetchedAt: '2026-12-24T00:00:00Z', locks: [], prs: { at: null, error: null }, drafts, todo: { mine: [], asks: [] }, ...CALM,
  docs: Object.entries(texts).map(([p, one]) => ({ path: p, title: { ko: `글 ${p}` }, summary: null, updated: '2026-12-01', locked: false, spec: readSpecDoc(one, { file: p, comparedText: one, pressed: okOn(one, p) }), ...PLAIN })),
})
const claim = (o: Partial<SpecClaim> = {}): SpecClaim => ({ spec: S(1), by: 'line', pr: 7, url: 'https://github.com/a/b/pull/7', title: '초안', branch: 'codex/fix', draft: true, empty: true, updated: '2026-12-24T00:00:00Z', stalled: false, holder: { kind: 'outside' }, ...o })
const claims = (...list: SpecClaim[]): SpecClaims => ({ claims: list, at: '2026-12-24T00:00:00Z', error: null })
const chat = (o: Partial<ChatRow> = {}) => ({ id: 'c1', rid: APP_RID, title: '맡은 대화', agent: 'claude-code', state: 'idle', scope: { kind: 'app' }, claims: [], changed: [], added: 0, removed: 0, archived: false, created: '2026-12-24T00:00:00Z', updated: '2026-12-24T00:00:00Z', ...o }) as ChatRow
const held = claim({ holder: { kind: 'chat', id: 'c1', title: '맡은 대화', state: 'idle', live: false } })

let client: QueryClient
beforeEach(() => { client = new QueryClient(); client.setQueryData(qk.aboutChecks, { enabled: true, exists: true, sections: {} }) })
const draw = (node: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>)
const row = (one: string, p = S(1)) => docsModel({ list: docs({ [p]: one }), index: ABOUT_INDEX, about: [], lang: 'ko' }).row(p)

describe('앱 문서의 내 차례 (C7)', () => {
  const list = { ...docs({ [S(1)]: text(1, { status: '승인 기다림' }), [S(2)]: text(2, { ok: true, conds: CHECK }), [S(3)]: text(3, { ok: true, ask: '- Q1. 무엇으로 할까?\n- Q2. 언제 할까?\n  - 답: 내일' }), [S(4)]: text(4, { ok: true }) }), todo: { mine: [{ id: '손으로 할 일', title: '손으로 할 일' }], asks: [{ id: '72#Q1', title: '언제 옮길까?', todo: '옮기기' }] } }
  it('승인할 글 · 정할 것 · 확인할 것 · 내가 할 일을 저마다 세고, 다른 계정의 PR과 설치한 앱은 세지 않는다', () => {
    expect(docTurns(list).map((x) => [x.kind, x.path, x.n])).toEqual([['approve', S(1), 1], ['ask', S(3), 1], ['ask', TODO_FILE, 1], ['check', S(2), 2], ['mine', TODO_FILE, 1]])
    const theirs = { path: S(9), title: 'PR', trusted: false, updated: null, spec: null, risk: [], sources: [{ id: 'pr:9', kind: 'pr' as const, name: 'x', pr: 9, url: null }] }
    expect(docTurns({ ...list, drafts: [theirs] })).toHaveLength(5)
    expect(docTurns({ ...list, admin: false })).toEqual([])
  })
  it('다시 볼 때가 된 명세만 한 줄로 세고, 누르면 그 명세가 열린다 (명세 142 C3)', () => {
    const base = docs({ [S(5)]: text(5, { status: '작성 중' }), [S(6)]: text(6, { status: '작성 중' }) })
    const later = { ...base, docs: base.docs.map((d) => ({ ...d, revisit: { when: '2027-01-15', due: d.path === S(5) } })) }
    expect(docTurns(later)).toMatchObject([{ kind: 'revisit', path: S(5), why: '2027-01-15', n: 1, to: { page: 'docs', view: 'doc', id: S(5) } }])
    expect(docTurns({ ...later, admin: false })).toEqual([])
  })
  it('레일 · 왼쪽 목록 · 알림 종 · 폰의 「차례」의 수가 같고, 누르면 그 글이 열린다', () => {
    client.setQueryData(qk.appDocs, list); queryClient.setQueryData(qk.appDocs, list)
    const n = turnCount(docTurns(list))
    expect(n).toBe(6)
    expect(draw(<DocsRailCount />)).toMatch(new RegExp(`class="rail-count"[^>]*>${n}<`))
    expect(docsRailRoute()).toEqual({ page: 'docs' })
    expect(draw(<DocsSide route={{ page: 'docs' }} />)).toMatch(new RegExp(`title="내 차례 ${n}">${n}<`))
    let notices: ReturnType<typeof noticesOf> = []
    function Read() { notices = noticesOf({ counts: useNoticeCounts() }).filter((x) => x.kind === 'doc'); return null }
    draw(<Read />)
    expect(needCount(notices)).toBe(n)
    expect(turnSum(noticeTurns(notices))).toBe(n)
    expect(docTurns(list).map((x) => x.to)).toEqual([{ view: 'doc', id: S(1) }, { view: 'ask', id: `${S(3)}#Q1` }, { view: 'ask', id: '72#Q1' }, { view: 'doc', id: S(2), at: 'C2' }, { view: 'todo', id: '손으로 할 일' }].map((x) => ({ page: 'docs', ...x })))
    queryClient.removeQueries({ queryKey: qk.appDocs })
  })
  it('앱 고치기 대화가 남긴 물음은 「정할 것」의 맨 위에 오고 누르면 그 대화가 열린다. 알림 종과 폰의 「차례」는 그 대화를 한 번만 센다', () => {
    const asking = chat({ id: 'c9', title: '묻는 대화', asks: true, waiting: { kind: 'question', text: '어느 쪽으로 할까요?' } })
    const others = [chat({ id: 'c8', waiting: { kind: 'plan', text: '계획' } }), chat({ id: 'c7', rid: 'alpha', waiting: { kind: 'question', text: '연구의 물음' } }), chat({ id: 'c6', archived: true, waiting: { kind: 'question', text: '보관한 대화' } })]
    const turns = docTurns(list, [...others, asking]), base = turnCount(docTurns(list))
    expect(turns.filter((x) => x.kind === 'ask').map((x) => [x.title, x.to])).toEqual([['어느 쪽으로 할까요?', { page: 'agent', id: 'c9' }], ['무엇으로 할까?', { page: 'docs', view: 'ask', id: `${S(3)}#Q1` }], ['언제 옮길까?', { page: 'docs', view: 'ask', id: '72#Q1' }]])
    expect(turnCount(turns)).toBe(base + 1)
    expect(docTurns({ ...list, admin: false }, [asking])).toEqual([])
    // 화면: 레일 · 왼쪽 문서 홈 · 문서 홈은 같은 수, 알림 종의 앱 문서 몫에는 없고 대화의 알림 하나로 있다
    client.setQueryData(qk.appDocs, list); client.setQueryData(qk.agentChatList(), { chats: [asking], app: true })
    expect(draw(<DocsRailCount />)).toMatch(new RegExp(`class="rail-count"[^>]*>${base + 1}<`))
    expect(draw(<DocsSide route={{ page: 'docs' }} />)).toMatch(new RegExp(`title="내 차례 ${base + 1}">${base + 1}<`))
    let counts: ReturnType<typeof useNoticeCounts> = []
    function Read() { counts = useNoticeCounts(); return null }
    draw(<Read />)
    const bell = noticesOf({ counts, chats: [asking] })
    expect(needCount(bell.filter((x) => x.kind === 'doc'))).toBe(base)
    expect(bell.filter((x) => x.kind === 'chat')).toHaveLength(1)
    expect(turnSum(noticeTurns(bell))).toBe(base + 1)
  })
  it('결정을 기다리는 규칙 · 실험이 있어도 레일 · 왼쪽 문서 홈 · 문서 홈의 수가 같다 (C34)', () => {
    client.setQueryData(qk.appDocs, list)
    client.setQueryData(qk.rules, { answerable: true, days: 30, commits: 0, rows: [{ entry: { id: 'r1', kind: 'rule', rule: '정할 규칙', verdict: 'ask' }, flags: [] }] })
    const n = turnCount(docsModel({ list, index: ABOUT_INDEX, about: [], lang: 'ko' }).turns)
    expect(n).toBe(6)
    const rail = draw(<DocsRailCount />)
    expect(rail).toMatch(new RegExp(`class="rail-count"[^>]*>${n}<`))
    // 규칙 · 실험은 수에 더하지 않고 풍선말과 왼쪽 「앱 소개」 줄, 알림 종에 따로 보인다
    expect(rail).toContain('결정을 기다리는 규칙 · 실험 1')
    const side = draw(<DocsSide route={{ page: 'docs' }} />)
    expect(side).toMatch(new RegExp(`title="내 차례 ${n}">${n}<`))
    expect(side).toContain('title="결정을 기다리는 규칙 · 실험 1">1<')
    let counts: ReturnType<typeof useNoticeCounts> = []
    function Read() { counts = useNoticeCounts(); return null }
    draw(<Read />)
    expect(needCount(noticesOf({ counts }).filter((x) => x.kind === 'doc'))).toBe(n)
    expect(counts.filter((x) => x.kind === 'about')).toHaveLength(1)
    // 내 차례가 없으면 레일에는 수가 없다: 소개의 수(규칙 · 실험, 확인 전인 절)는 「앱 소개」 안에만 있다
    client.setQueryData(qk.appDocs, { ...list, admin: false })
    expect(draw(<DocsRailCount />)).toBe(''); expect(docsRailRoute()).toEqual({ page: 'docs' })
  })
})

describe('맡은 에이전트 (C38)', () => {
  it('앱 안 대화는 이름과 링크로, 앱 밖은 「앱 밖」으로 보이고, archive로 옮긴 명세도 같은 명세다', () => {
    const outside = draw(<AgentLine claims={claimsOn(claims(claim()), '.agents/specs/archive/1-x.md')} chats={[]} />)
    expect(outside).toContain('앱 밖 · Codex')
    expect(outside).not.toContain('<button')
    const mine = draw(<AgentLine claims={[held, claim({ pr: 8 })]} chats={[chat()]} />)
    expect(mine).toMatch(/<button[^>]*>.*맡은 대화/)
    expect(mine).toContain('외 1')
  })
  it('「맡기기」는 맡은 이도 열린 PR도 없는 승인한 명세에만, 「이어받기」는 멈춘 PR에만', () => {
    const ok = row(text(1, { ok: true }))
    expect(takeOf(ok, claims())).toEqual({ kind: 'take', units: [] })
    expect(takeOf(ok, claims(claim()))).toBeNull()
    expect(takeOf(ok, claims(claim({ stalled: true })))).toMatchObject({ kind: 'over', claim: { branch: 'codex/fix' } })
    expect(takeOf(row(text(1)), claims()), '승인 전').toBeNull()
    expect(takeOf(row(text(1, { ok: true, conds: CHECK })), claims()), '확인 기다림').toBeNull()
    // 모르면 단추를 두지 않는다: 아직 못 받음 · 앱 저장소 없음 · GitHub을 읽지 못함
    for (const c of [undefined, { ...claims(), at: null }, { ...claims(), error: 'x' }]) expect(takeOf(ok, c)).toBeNull()
  })
  it('조각이 남았으면 다른 조각에 열린 PR이 있어도 맡기고, 둘 이상이면 고른다. 조각을 적지 않은 PR은 명세 전체를 맡은 것이다', () => {
    const ok = row(text(1, { ok: true })), course = { units: [{ units: ['1'], name: '앞', title: null, pr: 7, did: [], state: 'open' as const }, { units: ['2a'], name: '가운데', title: null, pr: null, did: [], state: 'wait' as const }, { units: ['3'], name: null, title: null, pr: null, did: [], state: 'wait' as const }] } // 서버가 주는 조각 id는 「2a」 꼴이고, PR의 `명세:` 줄과 맡은 일은 「PR 2a」 꼴이다
    const free = freeUnits(course)
    expect(free.map((u) => u.id)).toEqual(['PR 2a', 'PR 3'])
    expect(takeOf(ok, claims(claim({ unit: 'PR 1' })), free)).toEqual({ kind: 'take', units: free })
    // 방금 맡아 진행에는 아직 없는 조각은 뺀다
    expect(takeOf(ok, claims(claim({ unit: 'PR 2a' })), free)).toMatchObject({ units: [{ id: 'PR 3' }] })
    expect(takeOf(ok, claims(claim({ unit: 'PR 2a' }), claim({ pr: 8, unit: 'PR 3' })), free)).toBeNull()
    expect(takeOf(ok, claims(claim()), free), '조각 없는 PR').toBeNull()
    const two = draw(<TakeButton row={ok} claims={claims(claim({ unit: 'PR 1' }))} units={free} onTaken={() => undefined} />)
    expect(two).toMatch(/<select[^>]*data-ui="맡길 조각"[^>]*>.*<option value="PR 2a" selected="">PR 2a · 가운데<\/option><option value="PR 3">PR 3<\/option>/)
    expect(two).toContain('「PR 2a」의 초안 PR')
    const one = draw(<TakeButton row={ok} claims={claims()} units={free.slice(1)} onTaken={() => undefined} />)
    expect(one).not.toContain('<select'); expect(one).toContain('「PR 3」의 초안 PR')
  })
  it('에이전트 화면은 앱 밖 PR을 한 묶음으로, 대화의 줄에는 맡은 명세를, 없으면 PR을 보인다', () => {
    expect(claimsOutside(claims(claim(), claim({ spec: S(2) }), claim({ pr: 8 }), held)).map((c) => c.pr)).toEqual([7, 8])
    client.setQueryData(qk.specClaims, claims(claim({ stalled: true })))
    client.setQueryData(qk.agentChatLists, { chats: [chat({ spec: S(1) })], app: true })
    const side = draw(<AgentSide />)
    expect(side).toContain('data-ui="앱 밖 묶음"')
    expect(side).toMatch(/멈춤/)
    // 줄 오른쪽의 링크와, 버튼 안에서 그 폭만큼 자리를 비우는 보이지 않는 같은 글 (12/27 피드백: 이름이 길면 겹쳤다)
    const both = (html: string, name: string) => {
      const words = `<span class="ac-link-name">${name}</span> ›`
      expect(html).toContain(`<span class="ac-line-room" aria-hidden="true">${words}</span>`)
      expect(html).toMatch(new RegExp(`class="[^"]*ac-line-link[^"]*"[^>]*>${words}`))
    }
    both(draw(<ChatLine c={chat({ spec: S(1) })} on={false} actions onOpen={() => undefined} />), '명세 1')
    const pr = { number: 5, url: 'https://github.com/a/b/pull/5' }
    both(draw(<ChatLine c={chat({ pr })} on={false} actions onOpen={() => undefined} />), 'PR #5')
    expect(draw(<ChatLine c={chat({ spec: S(1), pr })} on={false} onOpen={() => undefined} />)).toContain('명세 1 · ')
  })
})

describe('글 옆의 「에이전트 대화」 (C30)', () => {
  const panel = (c: SpecClaims | undefined, chats: ChatRow[], more: Pick<ChatListed, 'partial' | 'failed'> = {}) => {
    const list: ChatListed = { chats, app: true, limit: 1, handOff: false, ...more }
    for (const k of [qk.agentChatLists, [...qk.agentChatLists, APP_RID, true]]) client.setQueryData(k, list)
    return draw(<DocAgentPanel doc={{ file: S(1), title: '명세 하나', kind: 'file' }} claims={c} list={list} onSaved={() => undefined} />)
  }
  it('보관한 대화를 받는 중이면 맡은 대화가 거기 있을 수 있어, 새 대화를 열지 않고 기다린다', () => {
    expect(panel(claims(held), [], { partial: true })).toContain('읽는 중…')
    const failed = panel(claims(held), [], { partial: true, failed: 'down' })
    expect(failed).toContain('보관한 대화를 불러오지 못했습니다: down')
    for (const html of [panel(claims(held), [], { partial: true }), failed]) expect(html).not.toContain('data-ui="새 대화"')
    // 맡은 대화가 이미 보이거나 앱 안 대화가 맡지 않았으면 기다릴 까닭이 없다
    expect(panel(claims(held), [chat()], { partial: true })).toContain('data-ui="대화 목록으로"')
    expect(panel(claims(claim()), [], { partial: true })).toContain('data-ui="새 대화"')
  })
  it('맡은 앱 안 대화가 있으면 그 대화가 열린다', () => {
    const html = panel(claims(held), [chat()])
    expect(html).not.toContain('data-ui="새 대화"')
    expect(html).toContain('data-ui="대화 목록으로"')
  })
  it('없으면 이 글을 붙인 새 대화의 입력란이고, 앱 밖이 맡았으면 그렇다고 적는다', () => {
    const html = panel(claims(claim()), [chat()])
    expect(html).toContain('data-ui="새 대화"')
    expect(html).toContain('명세 하나')
    expect(html).toContain('data-ui="앱 밖이 맡음"')
    expect(panel(claims(), [])).not.toContain('앱 밖이 맡음')
  })
  it('앱 밖이 맡았다는 알림은 목록 위가 아니라 입력란 위에 있다', () => {
    const html = panel(claims(claim()), [chat()])
    expect(html).toMatch(/ac-new-dock"><div class="notice-banner notice-line"[^>]*data-ui="앱 밖이 맡음"/)
    expect(html).toContain('href="https://github.com/a/b/pull/7"')
  })
  it('닫은 PR은 다시 알리지 않고, 다른 PR이 맡으면 다시 알린다', () => {
    expect(outsideShown([claim()], [])?.pr).toBe(7)
    expect(outsideShown([claim()], ['7'])).toBeUndefined()
    expect(outsideShown([claim(), claim({ pr: 9 })], ['7'])?.pr).toBe(9)
    expect(outsideShown([held], [])).toBeUndefined()
  })
  it('누가 맡았는지 알기 전에는 어느 쪽도 보이지 않는다', () => expect(panel(undefined, [])).not.toContain('새 대화'))
})
