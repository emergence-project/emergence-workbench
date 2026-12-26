import { describe, expect, it, vi } from 'vitest'
import type { ChatRow, FeedbackItem } from './api'
import { isUnseenIn, type Seen } from './agentSeen'
import type { RuleRow } from '@rw/core/contract/rules'
import { emptyBanners, nextBanners } from './bannerQueue'
import { NEED_FIRST, NEWS_FIRST, needCount, noticesOf, sectionsOf, unread, type Notice } from './NoticeBell'
import { newSuggestions } from './network/Suggestions'

const opened = vi.hoisted(() => [] as unknown[])
vi.mock('./openRecord', () => ({ openRecord: (r: unknown) => { opened.push(r) } }))

const now = Date.parse('2026-11-20T12:00:00Z')
const chat = (id: string, state: ChatRow['state'], o: Partial<ChatRow> = {}) =>
  ({ id, title: id, state, archived: false, updated: '2026-11-20T11:00:00Z', ...o }) as ChatRow

describe('알림 종의 에이전트 알림', () => {
  it('레일의 에이전트 수와 같은 대화를 센다: 기다림 · 오류 · 끝났는데 열어 보지 않은 대화 (11/20 피드백 23:27)', () => {
    const seen: Seen = { since: '2026-11-20T00:00:00Z', ids: { opened: '2026-11-20T11:00:00Z' } }
    const chats = [chat('ask', 'waiting'), chat('broke', 'error'), chat('done', 'idle'), chat('opened', 'idle'), chat('work', 'running'), chat('old', 'idle', { archived: true })]
    const agent = noticesOf({ chats, unseen: (c) => isUnseenIn(seen, c) }, now).filter((n) => n.kind === 'chat')
    expect(agent.map((n) => n.text).sort()).toEqual(['「ask」 사용자 대기', '「broke」 오류로 멈춤 · 아직 열어 보지 않음', '「done」 종료 · 아직 열어 보지 않음'])
  })
  it('본 기록을 넘기지 않으면 예전처럼 기다림 · 오류만', () => {
    const agent = noticesOf({ chats: [chat('ask', 'waiting'), chat('done', 'idle')] }, now).filter((n) => n.kind === 'chat')
    expect(agent).toHaveLength(1)
  })
  it('기다리는 대화는 답할 것, 오류 · 열어 보지 않은 종료는 소식 (11/23 "오류는 소식")', () => {
    const list = noticesOf({ chats: [chat('ask', 'waiting'), chat('broke', 'error'), chat('done', 'idle')], unseen: (c) => c.id !== 'ask' }, now)
    expect(list.map((n) => [n.text.slice(1, n.text.indexOf('」')), n.need])).toEqual([['ask', true], ['broke', false], ['done', false]])
  })
  it('로그인해야 풀리는 오류는 답할 것, 열어 본 그 밖의 오류는 더 알리지 않는다 (할 일 104)', () => {
    const list = noticesOf({ chats: [chat('login', 'error', { fix: 'login' }), chat('broke', 'error')], unseen: () => false }, now)
    expect(list.map((n) => [n.text, n.need])).toEqual([['「login」 오류 · 로그인 필요', true]])
  })
})

describe('알림 종: 답할 것과 소식 (11/23)', () => {
  const record = (id: string, o = {}) => ({ rid: 'p1', target: 'project', title: 'P', id, kind: '질문' as const, by: 'claude', body: '어느 쪽으로\n할까요?', ...o })
  it('에이전트가 물은 기록은 오래돼도 남고, 소식은 7일이 지나면 빠진다', () => {
    const list = noticesOf({ records: [record('c-20260901-0900-ab')], errors: [{ at: '2026-11-01T00:00:00Z', text: '옛 오류' }, { at: '2026-11-20T10:00:00Z', text: '새 오류' }] }, now)
    expect(list.map((n) => [n.kind, n.need, n.text])).toEqual([['question', true, '어느 쪽으로 할까요?'], ['error', false, '새 오류']])
  })
  it('답할 것이 소식보다 먼저, 그 안에서는 새것이 위 · 때를 모르는 것은 아래', () => {
    const list = noticesOf({
      records: [record('c-20261110-0900-ab'), record('c-20261119-0900-cd', { kind: '지시' as const })],
      issues: { tasks: { p1: 2 }, edits: { p1: 0 }, problems: {} },
      chats: [chat('new', 'error', { updated: '2026-11-20T11:59:00Z' })], unseen: () => true,
    }, now)
    expect(list.map((n) => n.kind)).toEqual(['order', 'question', 'task', 'chat'])
  })
  it('종의 수는 답할 것만 세고, 한 줄이 여럿이면 그 수만큼', () => {
    const list = noticesOf({ records: [record('c-20261110-0900-ab')], issues: { tasks: { p1: 2 }, edits: {}, problems: { p2: 1 } }, errors: [{ at: '2026-11-20T10:00:00Z', text: 'x' }] }, now)
    expect(needCount(list)).toBe(4)
  })
  it('곳: 기록은 그 프로젝트, 피드백 · 업데이트는 앱 개발, 중앙 대화와 오류는 곳이 없다', () => {
    const list = noticesOf({
      records: [record('c-20261110-0900-ab', { rid: '_library', target: 'concept-x' })],
      chats: [chat('s', 'idle', { shipped: true, pr: { number: 7 } as ChatRow['pr'] }), chat('c', 'waiting', { rid: '_central' })],
      errors: [{ at: '2026-11-20T10:00:00Z', text: 'x' }],
    }, now)
    expect(Object.fromEntries(list.map((n) => [n.kind, n.place]))).toEqual({ question: '_library', chat: undefined, update: '_app', error: undefined })
  })
})

describe('알림 종: 수로만 아는 알림 (11/23)', () => {
  it('점검 · 저장소 · 소개는 답할 것으로 세고, 새 추천은 소식. 0이면 없다', () => {
    const list = noticesOf({ counts: [
      { kind: 'check', need: true, place: '_figures', n: 2, text: 'tikz 2' },
      { kind: 'about', need: true, place: '_app', n: 0, text: '소개 0' },
      { kind: 'person', need: false, place: '_network', n: 3, text: '추천 3' },
    ] }, now)
    expect(list.map((n) => [n.kind, n.need, n.key])).toEqual([['check', true, 'count:check:_figures:2'], ['person', false, 'count:person:_network:3']])
    expect(needCount(list)).toBe(2)
  })
  it('완료 기록이 많이 쌓인 곳은 소식으로 정리를 권한다', () => {
    const list = noticesOf({ tidy: [{ rid: 'p1', done: 230, ready: 40 }] })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'archive', need: false, place: 'p1', n: 40 })
  })
})

describe('알림 종: 읽은 소식은 빠진다 (11/23 피드백 "읽고 나서 사라져야")', () => {
  it('읽은 소식은 목록에서 빠지고, 답할 것은 읽어도 남는다', () => {
    const list = noticesOf({
      records: [{ rid: 'p1', target: 'project', title: 'P', id: 'c-20261119-0900-ab', kind: '질문' as const, by: 'claude', body: '물음' }],
      errors: [{ at: '2026-11-20T10:00:00Z', text: '읽은 오류' }, { at: '2026-11-20T11:00:00Z', text: '새 오류' }],
    }, now)
    const seen = [list.find((n) => n.text === '읽은 오류')!.key, list.find((n) => n.need)!.key]
    expect(unread(list, seen).map((n) => n.text)).toEqual(['물음', '새 오류'])
  })
})

describe('알림 종: 피드백은 결정할 것만 답할 것 (11/23 결정 필요 · 확인만)', () => {
  const item = (key: string, o: Partial<FeedbackItem>) => ({ key, n: 1, date: '2026-11-19', time: '09:00', kind: '수정', target: '홈', text: key, ...o }) as FeedbackItem
  it('결정을 묻는 답은 답할 것, 결과를 알린 답(확인만)은 소식: 종의 수가 레일의 피드백 수와 같다', () => {
    const list = noticesOf({ feedback: [
      item('묻는 답', { status: { state: '확인 필요', ask: '폴더까지 지울까요?', handled_at: '2026-11-19T10:00' } }),
      item('알린 답', { status: { state: '반영', handled_at: '2026-11-19T11:00' } }),
      item('처리 전', {}),
    ] }, now)
    expect(list.map((n) => [n.text, n.need])).toEqual([['묻는 답', true], ['알린 답', false]])
    expect(needCount(list)).toBe(1)
  })
})

describe('화면에 떠 있는 대화의 배너', () => {
  it('보고 있는 대화가 물으면 배너를 띄우지 않고 본 것으로 적는다. 다른 대화는 띄운다', () => {
    const later = now + 60_000
    const list = noticesOf({ chats: [chat('here', 'waiting'), chat('there', 'waiting')] }, now)
    const first = nextBanners(emptyBanners(), [], { ready: true, inView: true, now })
    const next = nextBanners(first, list, { ready: true, inView: true, now: later, onScreen: (n) => n.chat === 'here' })
    expect(next.banners.map((b) => b.notice.chat)).toEqual(['there'])
    expect(nextBanners(next, list, { ready: true, inView: true, now: later }).banners).toHaveLength(1)
  })
})

describe('알림 종: 답할 것과 소식을 구역으로 나눈다 (11/26 "답할 것이 8개를 넘으면 소식이 더 보기 뒤로 숨는다")', () => {
  const need = (i: number, n?: number): Notice => ({ key: `n${i}`, kind: 'question', need: true, text: `물음 ${i}`, ...(n && { n }) })
  const news = (i: number): Notice => ({ key: `s${i}`, kind: 'update', need: false, text: `소식 ${i}` })
  const list = (needs: number, newses: number) => [...Array.from({ length: needs }, (_, i) => need(i)), ...Array.from({ length: newses }, (_, i) => news(i))]

  it('답할 것이 아무리 많아도 소식이 처음부터 보인다', () => {
    const page = sectionsOf(list(12, 4), { need: false, news: false })
    expect(page.need).toHaveLength(NEED_FIRST)
    expect(page.news.map((n) => n.text)).toEqual(['소식 0', '소식 1', '소식 2'])
    expect([page.needRest, page.newsRest]).toEqual([12 - NEED_FIRST, 4 - NEWS_FIRST])
  })
  it('구역마다 따로 편다', () => {
    const page = sectionsOf(list(12, 4), { need: false, news: true })
    expect([page.need.length, page.news.length, page.needRest, page.newsRest]).toEqual([NEED_FIRST, 4, 12 - NEED_FIRST, 0])
    expect(sectionsOf(list(12, 4), { need: true, news: false }).need).toHaveLength(12)
  })
  it('머리의 수와 더 보기의 수는 종의 수와 같은 셈: 한 줄이 여럿이면 그 수만큼', () => {
    const page = sectionsOf([need(0, 10), ...list(6, 0).map((n, i) => ({ ...n, key: `m${i}` }))], { need: false, news: false })
    expect(page.needCount).toBe(16)
    // 보이는 다섯 줄 = 10 + 1 + 1 + 1 + 1, 남은 두 줄 = 2
    expect(page.needRest).toBe(2)
  })
  it('소식이 없으면 소식 구역이, 답할 것이 없으면 답할 것 구역이 비어 있다', () => {
    expect(sectionsOf(list(3, 0), { need: false, news: false })).toMatchObject({ news: [], newsCount: 0, newsRest: 0, needRest: 0 })
    expect(sectionsOf(list(0, 2), { need: false, news: false })).toMatchObject({ need: [], needCount: 0, newsCount: 2 })
  })
})

describe('새 추천: 알림 종에서 읽으면 레일의 점도 꺼진다 (11/26)', () => {
  it('뺀 것도 본 것도 아닌 추천만 새 추천', () => {
    const all = [{ name: '가' }, { name: '나' }, { name: '다' }]
    expect(newSuggestions(all, ['나'], [])).toEqual(['가', '다'])
    // 종이 읽은 것으로 적는 이름은 지금의 새 추천 전부: 적고 나면 남는 것이 없다
    expect(newSuggestions(all, ['나'], newSuggestions(all, ['나'], []))).toEqual([])
  })
})

describe('반영 대기 새 버전 (11/30 결정 4 A)', () => {
  const update = { head: 'bbb', prs: [821, 815], busy: false, waiting: '일하는 대화 1개가 끝나면 다시 켭니다', until: '늦어도 09:05', at: '2026-11-01T00:00:00Z' }
  it('새 소식의 한 줄: 곳은 앱, 종류는 업데이트, 아랫줄과 툴팁, 줄 끝 아이콘 버튼. 종의 수에는 세지 않는다', () => {
    const list = noticesOf({ update }, now)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ kind: 'update', need: false, place: '_app-self', text: '새 버전이 준비됐습니다 · #821 외 1개', sub: update.waiting, subTip: update.until })
    expect(list[0]!.act?.tip).toBe('지금 다시 켜기 — 일하는 대화는 다시 켜진 뒤 이어 감')
    expect(needCount(list)).toBe(0)
  })
  it('읽어도, 7일이 지나도 다시 켜질 때까지 남는다', () => {
    const list = noticesOf({ update }, now)
    expect(unread(list, [list[0]!.key])).toHaveLength(1)
    expect(noticesOf({}, now)).toHaveLength(0)
  })
})

describe('막힌 자동 업데이트 (12/1 막힘 알림)', () => {
  const stuck = { since: '2026-11-18T09:00:00Z', text: '자동 업데이트가 2일째 멈춰 있습니다 · 고친 파일 a.md' }
  it('답할 것 한 줄: 곳은 앱, 종류는 업데이트, 종의 수에 세고, 읽어도 풀릴 때까지 남는다', () => {
    const list = noticesOf({ stuck }, now)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ key: 'update-blocked:2026-11-18T09:00:00Z', kind: 'update', need: true, place: '_app-self', at: stuck.since, text: stuck.text })
    expect(needCount(list)).toBe(1)
    expect(unread(list, [list[0]!.key])).toHaveLength(1)
    // 풀리면(서버가 때를 지우면) 줄이 없다
    expect(noticesOf({}, now)).toHaveLength(0)
  })
  it('글의 「n일째」가 바뀌어도 열쇠는 그대로라 배너가 다시 뜨지 않는다', () => {
    const later = noticesOf({ stuck: { ...stuck, text: stuck.text.replace('2일째', '3일째') } }, now)
    expect(later[0]!.key).toBe(noticesOf({ stuck }, now)[0]!.key)
  })
  it('답할 것 맨 위에 고정: 처음 막힌 때가 오래돼도 새 답할 것 · 때를 모르는 수보다 위라 「n개 더 보기」에 숨지 않는다 (12/1 사용자 결정)', () => {
    const chats = Array.from({ length: NEED_FIRST + 2 }, (_, i) => chat(`ask${i}`, 'waiting', { updated: `2026-11-20T1${i}:00:00Z` }))
    const list = noticesOf({ stuck, chats, issues: { tasks: { p: 2 }, edits: {}, problems: {} } }, now)
    expect(list[0]).toMatchObject({ key: 'update-blocked:2026-11-18T09:00:00Z', pin: true })
    // 나머지 답할 것은 예전 차례 그대로: 새것이 위, 때를 모르는 것은 그 아래
    expect(list.slice(1).map((n) => n.key)).toEqual(noticesOf({ chats, issues: { tasks: { p: 2 }, edits: {}, problems: {} } }, now).map((n) => n.key))
    const page = sectionsOf(list, { need: false, news: false })
    expect(page.need[0]!.key).toBe('update-blocked:2026-11-18T09:00:00Z')
    expect(page.needRest).toBeGreaterThan(0)
  })
})

describe('다시 볼 날이 된 실험 · 규칙 (12/1 사용자 결정 「둘 다 해도 돼」)', () => {
  const row = (id: string, kind: RuleRow['entry']['kind'], revisit?: RuleRow['revisit'], verdict: RuleRow['entry']['verdict'] = 'watch'): RuleRow => ({
    entry: { id, rule: `${id} 한 줄`, where: 'w', kind, since: '2026-11-01', why: 'y', measure: null, gauge: 'g', review: '2026-11-20', verdict, note: 'n', ...(kind !== 'experiment' && { audience: 'fixes' as const, enforce: 'prompt' as const }) },
    flags: [], ...(revisit && { revisit }),
  })
  const reviews = [row('exp-due', 'experiment', { at: '2026-11-20', due: true }), row('rule-ask', 'process', { at: '2026-11-20', due: true }, 'ask'), row('exp-later', 'experiment', { at: '2026-12-04', due: false }), row('exp-done', 'experiment')]
  it('날이 된 줄만 새 소식 한 줄: 종류 실험 · 규칙, 곳은 앱 개발, 답할 것 수에 들지 않는다', () => {
    const list = noticesOf({ reviews }, now)
    expect(list.map((n) => [n.key, n.kind, n.need, n.place, n.text])).toEqual([
      ['rule-review:exp-due:2026-11-20', 'experiment', false, '_app', '다시 볼 때가 됐습니다 · exp-due 한 줄'],
      ['rule-review:rule-ask:2026-11-20', 'rule', false, '_app', '다시 볼 때가 됐습니다 · rule-ask 한 줄'],
    ])
    expect(needCount(list)).toBe(0)
  })
  it('읽으면(모두 읽음 포함) 빠지고, 「나중에」로 알릴 날이 바뀌면 열쇠가 바뀌어 다시 뜬다', () => {
    const list = noticesOf({ reviews }, now)
    expect(unread(list, list.map((n) => n.key))).toEqual([])
    const later = noticesOf({ reviews: [row('exp-due', 'experiment', { at: '2026-11-19', due: true })] }, now)
    expect(unread(later, list.map((n) => n.key)).map((n) => n.key)).toEqual(['rule-review:exp-due:2026-11-19'])
  })
  it('답하거나 아직 날이 아니면(서버가 revisit을 빼거나 due가 거짓) 없다', () => {
    expect(noticesOf({ reviews: [row('exp-later', 'experiment', { at: '2026-12-04', due: false }), row('exp-done', 'experiment')] }, now)).toEqual([])
  })
  it('배너는 띄우지 않는다 (답할 것만 배너)', () => {
    const first = nextBanners(emptyBanners(), [], { ready: true, inView: true, now })
    const next = nextBanners(first, noticesOf({ reviews }, now), { ready: true, inView: true, now: now + 60_000 })
    expect(next.banners).toEqual([])
  })
})

describe('기록 알림 (12/26)', () => {
  it('누르면 기록 화면의 맨 위가 아니라 그 기록을 연다', () => {
    const r = { rid: 'p1', target: 'note-a', source: 'a/note.md', title: 'A', id: 'c-20261119-0900-ab', kind: '질문' as const, by: 'claude', body: '물음' }
    noticesOf({ records: [r] }, now)[0]?.open?.()
    expect(opened).toEqual([{ rid: 'p1', target: 'note-a', id: 'c-20261119-0900-ab', source: 'a/note.md' }])
  })
})
