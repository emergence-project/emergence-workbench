// 상단바 알림 종 (11/20 시안 4절 안 B "알림 아이콘을 두고, 최근 알림을 모아보는게 어떨까?"), 11/23 다시 짬 (시안 「알림: 답할 것 먼저, 소식은 그 아래」):
// 알림은 두 가지다. 「답할 것」은 답하거나 정해야 끝난다(읽어도 남고, 며칠이 지나도 남는다). 「소식」은 열어 보거나 7일이 지나면 끝나 목록에서 빠진다.
// 한 목록에 답할 것 먼저, 굵은 줄, 그 아래 소식을 새것부터. 줄마다 곳(프로젝트 · 지식 라이브러리 · 앱 개발)과 종류를 적고, 곳은 고르기 상자 「전체」로 거른다.
// 종의 수는 답할 것만 센다(레일의 주황 수와 같은 뜻). 읽지 않은 소식만 있으면 무채색 점. 줄을 누르면 그 화면으로 가서 처리한다(목록 안에서 답하거나 승인하지 않는다: 실수 막기)
// 다시 볼 날이 된 실험 · 규칙 줄(12/1 사용자 결정 「둘 다 해도 돼」)은 소식이다: 주황에 들지 않고 배너도 없으며, 읽으면 빠진다(실험 단계는 날짜로 조르지 않는다, 11/29)
import { Popover } from './parts/Popover'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID, userTurn } from '@rw/core'
import type { RecordTidy, RecordTurn } from '@rw/core/contract/comments'
import type { RuleRow } from '@rw/core/contract/rules'
import { api, APP_RID, CENTRAL_RID, type ChatRow, type FeedbackItem, type ProjectIssues } from './api'
import { useChatList, stateName, waitLine } from './AgentChatParts'
import { isUnseen, toAnswer, useSeen } from './agentSeen'
import { feedbackSummary } from './feedbackFormat'
import { projectColor, countBadge } from './format'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { go } from './router'
import { openRecord } from './openRecord'
import { NOTICE_ERRORS as ERRORS, readNoticeErrors } from './flash'
import { NoticeBanners } from './NoticeBanners'
import { useDocTurnsFailed } from './appdocs/turns'
import { APP_SELF, FIGURES, NETWORK, PAPERS, useNoticeCounts } from './noticeCounts'
import { openRule, ruleShown, useRuleReviews } from './ResearchTables'
import { pendingText, restartFromNotice, usePendingRestart, useStuckUpdate, type PendingRestart } from './AppUpdate'
import type { StuckUpdate } from './updateStuck'
import { obj, store, strings } from './store'
import { usePluginFeedbackBranch } from './plugins'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { IconButton, TextButton } from './parts/Button'

/** 종류 = 처리하러 가는 화면. 질문 · 지시는 기록, 대화는 에이전트 대화 */
type Kind = 'question' | 'order' | 'task' | 'edit' | 'flow' | 'chat' | 'feedback' | 'update' | 'error' | 'check' | 'repo' | 'about' | 'doc' | 'person' | 'answer' | 'archive' | 'experiment' | 'rule' | 'elsewhere'
export interface Notice {
  key: string; kind: Kind; text: string
  /** 수로만 아는 알림 가운데 무엇인지로 가르는 것: 수가 같아도 이것이 다르면 새 알림이다 (다른 컴퓨터의 새 프로젝트) */
  id?: string
  /** 답할 것인가 (아니면 소식) */
  need: boolean
  /** 생긴 때. 수로만 아는 답할 것(맡긴 일 · 수정 검토 · 흐름)은 없다 */
  at?: string
  /** 곳: 프로젝트 id · LIBRARY_RID · PAPERS · FIGURES · NETWORK · APP_RID. 없으면 「전체」에서만 보인다 */
  place?: string
  /** 한 줄이 여럿을 뜻하면 그 수 (종의 수에 더한다) */
  n?: number
  /** 같은 대화 · 같은 피드백 항목: 잇달아 온 배너를 한 장으로 겹친다 (bannerQueue.ts) */
  group?: string
  /** 대화의 알림이면 그 대화 id: 화면에 떠 있는 대화는 배너로 알리지 않는다 */
  chat?: string
  /** 답할 대화의 이름과 기다리는 것: 「내 차례」 화면의 카드가 이름을 따로 적고, 글로 답할 수 있으면 답하기를 둔다 (2027-01-01) */
  wait?: Pick<ChatRow, 'title' | 'waiting' | 'byText'> & { state: string }
  open?(): void
  /** 읽은 것으로 할 때 함께 할 일: 그 화면이 따로 기억하는 「본 것」에도 적는다 (네트워킹의 본 추천) */
  read?(): void
  /** 같은 종류 안의 갈래와 글의 이름 (앱 문서의 「승인할 글」). 「내 차례」 화면이 갈래마다 접고, 펼친 줄에는 글의 이름만 적는다 */
  part?: { id: string; name: string; title: string }
  /** 글 아래 옅은 한 줄과 그 툴팁 (반영 대기: 「일하는 대화 n개가 끝나면 다시 켭니다」 · 「늦어도 hh:mm」) */
  sub?: string; subTip?: string
  /** 줄 끝 아이콘 버튼 하나 (반영 대기의 「지금 다시 켜기」). 줄을 누르는 것과 따로 */
  act?: { icon: ReactNode; tip: string; disabled?: boolean; run(): void }
  /** 읽어도 끝날 때까지 남는 소식 (반영 대기: 다시 켜지면 빠진다). 읽으면 점만 회색 고리로 */
  stay?: boolean
  /** 답할 것 맨 위에 고정 (12/1 사용자 결정: 막힌 자동 업데이트). 시각이 오래돼도 「n개 더 보기」 아래로 내려가지 않는다. 목록 줄에 압정 */
  pin?: boolean
}

const KIND_NAME: Record<Kind, string> = {
  question: t('질문', 'Question'), order: t('지시', 'Instruction'), task: t('작업 결과', 'Task result'), edit: t('수정 검토', 'Edit review'), flow: t('흐름', 'Flow'),
  chat: t('대화', 'Conversation'), feedback: t('피드백', 'Feedback'), update: t('업데이트', 'Update'), error: t('오류', 'Error'),
  check: t('점검', 'Check'), repo: t('저장소', 'Repository'), about: t('소개', 'About'), doc: t('앱 문서', 'App docs'), person: t('추천', 'Suggestion'), answer: t('답', 'Answer'), archive: t('보관', 'Archive'),
  experiment: t('실험', 'Experiment'), rule: t('규칙', 'Rule'), elsewhere: t('다른 컴퓨터', 'Other computer'),
}
/** 프로젝트가 아닌 곳의 기호: 레일의 그 화면 아이콘 */
const PLACE_ICON: Record<string, ReactNode> = { [APP_SELF]: Icon.update, [APP_RID]: Icon.feedback, [LIBRARY_RID]: Icon.library, [PAPERS]: Icon.papers, [FIGURES]: Icon.figures, [NETWORK]: Icon.network }
const SEEN = 'rw-notice-seen'
/** 반영 대기 새 버전을 처음 본 때 (그 줄의 시각): { head, at } */
const READY = 'rw-notice-update-ready'
const readyAt = (head: string) => {
  const r = store.get(READY, null, obj)
  if (r?.head === head && typeof r.at === 'string' && r.at) return r.at
  const at = new Date().toISOString()
  store.set(READY, { head, at })
  return at
}
const PLACE = 'rw-notice-place'
/** 예전 「#n 반영됨」에서 ×로 닫은 대화 (그 대화의 업데이트는 읽은 것으로) */
const OLD_SHIPPED_SEEN = 'rw-feedback-shipped-seen'
const WEEK = 7 * 24 * 3600_000
/** 처음 보일 줄 수: 답할 것 · 소식 (11/26 개선 "답할 것이 많으면 소식이 더 보기 뒤로 숨는다") */
export const NEED_FIRST = 5
export const NEWS_FIRST = 3

/** 기록 id(c-20261122-0900…)의 때 */
const recordAt = (id: string) => { const m = /^c-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(id); return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : undefined }
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const ms = (at?: string) => (at ? Date.parse(at) || 0 : 0)

export interface NoticeSources {
  chats?: ChatRow[]; feedback?: FeedbackItem[]; errors?: { at: string; text: string }[]
  /** 답을 기다리는 에이전트 기록 */
  records?: RecordTurn[]
  /** 완료 기록이 많이 쌓여 보관으로 옮기기를 권할 곳 */
  tidy?: RecordTidy[]
  /** 프로젝트마다 판단할 맡긴 일 · 수정 검토 · 흐름 · 검토할 문서의 수 (레일의 주황 수와 같은 값) */
  issues?: Pick<ProjectIssues, 'tasks' | 'edits' | 'problems'> & Partial<Pick<ProjectIssues, 'reviews'>>
  unseen?: (c: ChatRow) => boolean
  /** 수로만 아는 것: 라이브러리 점검 · 저장소 · 결정할 규칙(답할 것), 새 추천 · 답이 온 논문 질문(소식). 화면마다 이미 세는 수 그대로 */
  counts?: Omit<Notice, 'key'>[]
  /** 받아 빌드해 두고 다시 켜기를 기다리는 새 버전 (AppUpdate.tsx pendingRestart)과 처음 본 때 */
  update?: PendingRestart & { at?: string }
  /** 받을 것이 있는데 막힌 채로 오래 있는 자동 업데이트 (updateStuck.ts) */
  stuck?: StuckUpdate
  /** 다시 볼 날이 된 실험 · 규칙 줄 (서버가 revisit.due로 고른 것, 12/1) */
  reviews?: RuleRow[]
}

/** 알림 목록: 답할 것 먼저(고정한 것이 맨 위, 그 다음 새것이 위, 때를 모르는 것은 그 아래), 그 다음 지난 7일의 소식(새것이 위). 순수 함수: 테스트에서 부른다 */
export function noticesOf({ chats = [], feedback = [], errors = [], records = [], tidy = [], issues, unseen = () => false, counts = [], update, stuck, reviews = [] }: NoticeSources, now = Date.now()): Notice[] {
  const need: Notice[] = []
  const news: Notice[] = []
  // 자동 업데이트가 막힌 채 오래됨 (12/1 막힘 알림): 사용자가 그 파일을 치워야 풀리므로 답할 것. 열쇠는 처음 막힌 때라 글의 「n일째」가 바뀌어도 배너는 한 번이다
  // 시각이 처음 막힌 때라 새것부터 놓으면 아래로 밀리므로 맨 위에 고정한다 (12/1 사용자 결정 「맨 위에 고정」)
  if (stuck) need.push({ key: `update-blocked:${stuck.since}`, kind: 'update', need: true, pin: true, at: stuck.since, place: APP_SELF, text: stuck.text, open: () => go({ page: 'settings', part: 'update' }) })
  // 합친 PR이 아직 도는 앱에 없음 (11/30 결정 4 A): 답할 것이 아니라 소식(수에 세지 않음), 다시 켜지면 빠진다. 7일이 지나도 남는다
  if (update) news.push({
    key: `update:${update.head}`, kind: 'update', need: false, stay: true, place: APP_SELF, text: pendingText(update.prs),
    ...(update.at && { at: update.at }), ...(update.waiting && { sub: update.waiting }), ...(update.until && { subTip: update.until }),
    open: () => go({ page: 'settings', part: 'update' }),
    act: { icon: Icon.update, tip: t('지금 다시 켜기 — 일하는 대화는 다시 켜진 뒤 이어 감', 'Restart now — working conversations resume after the restart'), disabled: update.busy, run: () => void restartFromNotice() },
  })
  for (const r of records) {
    need.push({ key: `record:${r.rid}:${r.target}:${r.id}`, kind: r.kind === '지시' ? 'order' : 'question', need: true, at: recordAt(r.id), place: r.rid, text: oneLine(r.body),
      open: () => openRecord({ rid: r.rid, target: r.target, id: r.id, source: r.source }) })
  }
  const counted: [Kind, Record<string, number> | undefined, (n: number) => string, (rid: string) => void][] = [
    ['task', issues?.tasks, (n) => t(`판단을 기다리는 작업 ${n}개`, `${plural(n, 'task')} awaiting your decision`), (rid) => go({ page: 'tasks', rid })],
    ['edit', issues?.edits, (n) => t(`검토할 노트 ${n}개`, `${plural(n, 'note')} to review`), (rid) => go({ page: 'edits', rid })],
    ['flow', issues?.problems, (n) => t(`결정을 기다리는 흐름 ${n}개`, `${plural(n, 'flow')} awaiting your decision`), (rid) => go({ page: 'problems', rid })],
    ['check', issues?.reviews, (n) => t(`검토할 문서 ${n}개`, `${plural(n, 'document')} to review`), (rid) => go({ page: 'records', rid })],
  ]
  for (const [kind, by, text, open] of counted) for (const [rid, n] of Object.entries(by ?? {})) if (n > 0) need.push({ key: `${kind}:${rid}`, kind, need: true, place: rid, n, text: text(n), open: () => open(rid) })
  for (const x of tidy) news.push({ key: `archive:${x.rid}:${x.ready}`, kind: 'archive', need: false, place: x.rid, n: x.ready, text: t(`완료 기록 ${x.done}개 · ${x.ready}개를 보관으로 옮길 수 있음`, `${x.done} done records · ${x.ready} can move to the archive`), open: () => go({ page: 'records', rid: x.rid }) })
  // 수가 바뀌면 열쇠가 바뀌어, 읽은 소식도 새로 늘면 다시 새 소식이 된다
  for (const c of counts) if ((c.n ?? 0) > 0) (c.need ? need : news).push({ ...c, key: `count:${c.kind}:${c.place ?? ''}:${c.id ?? c.n}` })
  for (const c of chats) {
    const place = c.rid === CENTRAL_RID ? undefined : c.rid
    if (c.shipped && c.pr) news.push({ key: `shipped:${c.id}`, kind: 'update', need: false, at: c.updated, place: APP_RID, text: `#${c.pr.number} ${c.title}`, open: () => go({ page: 'feedback', ...(c.feedback && { key: c.feedback }) }) })
    else if (c.archived) continue
    else if (toAnswer(c)) need.push({ key: `agent:${c.id}:${c.updated}`, kind: 'chat', need: true, at: c.updated, place, group: `agent:${c.id}`, chat: c.id, wait: { title: c.title, state: stateName(c), ...(c.waiting && { waiting: c.waiting }), ...(c.byText && { byText: true as const }) }, text: `${t(`「${c.title}」`, `"${c.title}"`)} ${[stateName(c), waitLine(c.waiting)].filter(Boolean).join(' · ')}`, open: () => go({ page: 'agent', id: c.id }) })
    else if (unseen(c)) news.push({ key: `agent:${c.id}:${c.updated}`, kind: 'chat', need: false, at: c.updated, place, text: `${t(`「${c.title}」`, `"${c.title}"`)} ${c.state === 'idle' ? t('종료 · 아직 열어 보지 않음', 'Done · not opened yet') : t('오류로 멈춤 · 아직 열어 보지 않음', 'Stopped with an error · not opened yet')}`, open: () => go({ page: 'agent', id: c.id }) })
  }
  for (const e of feedback) {
    // 결정을 묻는 답만 답할 것. 결과를 알린 답(확인만)은 소식: 종의 수가 레일 · 피드백 화면의 「결정」 수와 같다 (11/23 결정 필요 · 확인만)
    const turn = userTurn(e, now)
    if (!turn) continue
    const at = e.status?.handled_at ?? `${e.date}T${e.time}`
    ;(turn === 'answer' ? need : news).push({ key: `feedback:${e.key}:${at}`, kind: 'feedback', need: turn === 'answer', at, place: APP_RID, group: `feedback:${e.key}`, text: feedbackSummary(e.status?.clean ?? e.text), open: () => go({ page: 'feedback', key: e.key }) })
  }
  for (const e of errors) news.push({ key: `error:${e.at}`, kind: 'error', need: false, at: e.at, text: e.text })
  // 다시 볼 날이 된 실험 · 규칙 (12/1): 소식. 열쇠에 알릴 날이 들어 있어, 읽은 줄은 「나중에」로 미뤄 날이 바뀔 때만 다시 뜬다
  for (const r of reviews) if (r.revisit?.due) news.push({
    key: `rule-review:${r.entry.id}:${r.revisit.at}`, kind: r.entry.kind === 'experiment' ? 'experiment' : 'rule', need: false, at: `${r.revisit.at}T00:00`, place: APP_RID,
    text: t(`다시 볼 때가 됐습니다 · ${r.entry.rule}`, `Time to revisit · ${ruleShown(r.entry).rule}`), open: () => openRule(r),
  })
  const newest = (a: Notice, b: Notice) => ms(b.at) - ms(a.at)
  const pinned = (a: Notice, b: Notice) => Number(!!b.pin) - Number(!!a.pin) || newest(a, b)
  return [...need.sort(pinned), ...news.filter((n) => n.stay || !n.at || now - ms(n.at) < WEEK).sort(newest)]
}

/** 목록에 보일 알림: 답할 것은 끝날 때까지, 소식은 읽기 전까지 (11/23 피드백 "읽기만 하면 되는 알림은 읽고 나서 사라져야") */
export const unread = (list: Notice[], seen: readonly string[]) => list.filter((n) => n.need || n.stay || !seen.includes(n.key))

/** 종의 수: 답할 것만 (한 줄이 여럿이면 그 수만큼) */
export const needCount = (list: Notice[]) => list.reduce((n, x) => n + (x.need ? x.n ?? 1 : 0), 0)

/**
 * 목록의 두 구역: 답할 것 먼저, 그 아래 소식. 구역마다 처음 몇 줄만 보인다. 나머지 답할 것은 「내 차례」 화면에서 보고(「모두 보기 ›」, 2027-01-01 시안 A),
 * 나머지 소식은 「더 보기」로 편다. 답할 것이 아무리 많아도 소식이 가려지지 않는다. 순수 함수: 테스트에서 부른다
 */
export function sectionsOf(list: Notice[], moreNews: boolean) {
  const need = list.filter((n) => n.need)
  const news = list.filter((n) => !n.need)
  const newsShown = moreNews ? news : news.slice(0, NEWS_FIRST)
  return {
    need: need.slice(0, NEED_FIRST), news: newsShown,
    /** 구역 머리의 수: 답할 것은 종의 수와 같은 셈(한 줄이 여럿이면 그 수만큼), 소식은 줄 수 */
    needCount: needCount(need), newsCount: news.length,
    /** 소식 「더 보기」의 수: 머리의 수에서 보이는 것을 뺀 것 */
    newsRest: news.length - newsShown.length,
  }
}

const clock = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return d.toDateString() === new Date().toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`
}

/**
 * 지금의 알림 모두. 「내 차례」의 정의는 이 목록의 답할 것 하나다 (12/22): 상단바 종의 수와 폰 「차례」 탭의 수가 둘 다 needCount(notices)이고,
 * 폰의 내 차례 화면(phone/turns.ts)은 자기 카드가 없는 답할 것을 이 목록에서 그대로 가져다 보인다
 */
export function useNotices(): { notices: Notice[]; ready: boolean; /** 받지 못해 그 답할 것이 목록에서 빠진 출처 (「내 차례」가 이름을 알린다, phone/turns.ts) */ lost: { chats: boolean; docs: boolean } } {
  const chatQ = useChatList()
  const chats = chatQ.data?.chats
  const fbQ = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  const fb = fbQ.data?.entries
  const turnsQ = useQuery({ queryKey: qk.recordTurns, queryFn: () => api.recordTurns() })
  const recordTurns = turnsQ.data
  const records = recordTurns?.turns
  const tidy = recordTurns?.tidy
  const issuesQ = useQuery({ queryKey: qk.researchIssues, queryFn: () => api.researchIssues() })
  const issues = issuesQ.data
  // 배너: 큰 자료를 다 받은 뒤에 생기는 답할 것만 (실패해도 받은 것으로 본다)
  const ready = [chatQ, fbQ, turnsQ, issuesQ].every((q) => q.status !== 'pending')
  const counts0 = useNoticeCounts(), docsLost = useDocTurnsFailed()
  // 검수가 올린 에이전트 제안 (12/2): 올린 것이 있을 때만 한 줄. 사용자가 받거나 거절할 것이라 답할 것
  const { raised } = usePluginFeedbackBranch()
  const counts = useMemo(() => raised > 0 ? [...counts0, { kind: 'feedback' as const, need: true, place: APP_RID, n: raised, text: t(`검수가 올린 에이전트 제안 ${raised}건`, `${plural(raised, 'agent proposal')} raised by the screening`), open: () => go({ page: 'feedback', proposals: true }) }] : counts0, [counts0, raised])
  const pending = usePendingRestart()
  const update = useMemo(() => pending && { ...pending, at: readyAt(pending.head) }, [pending?.head, pending?.prs.join(), pending?.waiting, pending?.until, pending?.busy]) // eslint-disable-line react-hooks/exhaustive-deps
  const stuckNow = useStuckUpdate()
  const stuck = useMemo(() => stuckNow ?? undefined, [stuckNow?.since, stuckNow?.text]) // eslint-disable-line react-hooks/exhaustive-deps
  const reviews = useRuleReviews()
  const [errorsTick, setErrorsTick] = useState(0)
  useEffect(() => { const on = () => setErrorsTick((n) => n + 1); window.addEventListener(ERRORS, on); return () => window.removeEventListener(ERRORS, on) }, [])
  // 대화를 열어 보면(본 기록이 바뀌면) 그 알림이 빠진다
  const agentSeen = useSeen()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const notices = useMemo(() => noticesOf({ chats, feedback: fb, errors: readNoticeErrors(), records, tidy, issues, counts, update: update ?? undefined, stuck, reviews, unseen: isUnseen }), [chats, fb, records, tidy, issues, counts, update, stuck, reviews, errorsTick, agentSeen])
  const chatsLost = chatQ.isError && !chats
  const lost = useMemo(() => ({ chats: chatsLost, docs: docsLost }), [chatsLost, docsLost])
  return { notices, ready, lost }
}

export const placeNameOf =(id: string, projects?: { id: string; title: string }[]) => (id === APP_SELF ? t('앱', 'App') : id === APP_RID ? t('앱 개발', 'App fixes') : id === LIBRARY_RID ? t('지식 라이브러리', 'Knowledge library') : id === PAPERS ? t('논문 라이브러리', 'Paper library') : id === FIGURES ? t('작업물 라이브러리', 'Output library') : id === NETWORK ? t('네트워킹', 'Networking') : projects?.find((p) => p.id === id)?.title ?? id)
/** 알림의 종류와 곳의 이름, 곳의 기호 (종 목록과 폰의 내 차례 카드가 같이 쓴다) */
export const noticeKindName = (n: Notice) => KIND_NAME[n.kind]
export function NoticePlace({ id, projects }: { id: string; projects?: { id: string; title: string }[] }) {
  return <span className="tb-bell-where">{PLACE_ICON[id] ? <span className="tb-bell-pi" aria-hidden>{PLACE_ICON[id]}</span> : <i className="tb-bell-pc" style={{ background: projectColor(id) }} aria-hidden />}<span>{placeNameOf(id, projects)}</span></span>
}

/** 한 줄의 곳 · 종류 · 시각, 그 아래 글: 종 목록의 줄과 배너(맥 · 폰)가 같이 쓴다. 고정 압정은 목록에서만 (배너는 한 장씩이라 차례가 없다) */
export function NoticeText({ n, inList = false }: { n: Notice; inList?: boolean }) {
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  return <>
    <span className="tb-bell-kind">
      {n.place && <NoticePlace id={n.place} projects={projects} />}
      <Tag danger={n.kind === 'error'}>{noticeKindName(n)}</Tag>
      {inList && n.pin && <span className="tb-bell-pi" role="img" data-tip={t('맨 위에 고정', 'Pinned to the top')} aria-label={t('맨 위에 고정', 'Pinned to the top')}>{Icon.pin}</span>}
      {n.at && <span className="tb-bell-at">{clock(n.at)}</span>}
    </span>
    <span className="tb-bell-text" title={n.text}>{n.text}</span>
    {n.sub && <span className="tb-bell-sub" data-tip={n.subTip}>{n.sub}</span>}
  </>
}

/** 읽은 소식의 기억: 종과 폰 홈의 「소식」이 같은 것을 쓴다 */
export function useNoticeSeen(projects?: { id: string; title: string }[]) {
  const [seen, setSeen] = useState<string[]>(() => [...store.get<string[]>(SEEN, [], strings), ...store.get<string[]>(OLD_SHIPPED_SEEN, [], strings).map((id) => `shipped:${id}`)])
  const mark = (items: Notice[]) => { for (const n of items) n.read?.(); const next = [...new Set([...seen, ...items.map((n) => n.key)])].slice(-1000); store.set(SEEN, next); setSeen(next) }
  return { seen, mark, unread: (list: Notice[]) => unread(list, seen), placeName: (id: string) => placeNameOf(id, projects) }
}

export function NoticeBell() {
  const { notices: every, ready } = useNotices()
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() }).data?.researches
  const { seen, mark, placeName } = useNoticeSeen(projects)
  const [open, setOpen] = useState(false)
  const [more, setMore] = useState(false)
  const [picked, setPicked] = useState<string>(() => store.get<string>(PLACE, ''))
  const box = useRef<HTMLSpanElement>(null)
  // 읽은 소식은 목록에서 빠진다
  const all = useMemo(() => unread(every, seen), [every, seen])
  // 읽지 않은 소식 (끝날 때까지 남는 소식은 읽은 뒤에도 목록에 남지만 새것은 아니다)
  const fresh = (n: Notice) => !n.need && !seen.includes(n.key)
  // 고를 곳은 알림이 있는 곳만: 앱 개발 · 지식 라이브러리 먼저가 아니라 답할 것이 많은 곳부터
  const places = useMemo(() => {
    const by = new Map<string, { need: number; fresh: boolean }>()
    for (const n of all) if (n.place) { const p = by.get(n.place) ?? { need: 0, fresh: false }; by.set(n.place, { need: p.need + (n.need ? n.n ?? 1 : 0), fresh: p.fresh || fresh(n) }) }
    return [...by].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.need - a.need)
  }, [all, seen]) // eslint-disable-line react-hooks/exhaustive-deps
  const place = places.some((p) => p.id === picked) ? picked : ''
  const list = place ? all.filter((n) => n.place === place) : all
  const count = needCount(all)
  const unreadNews = all.filter(fresh)
  const page = sectionsOf(list, more)
  const label = count ? t(`알림 · 답할 것 ${count}`, `Notifications, ${count} to answer`) : unreadNews.length ? t(`알림 · 새 소식 ${unreadNews.length}`, `Notifications, ${unreadNews.length} new`) : t('알림', 'Notifications')
  const row = (n: Notice) => {
    const item = (
      <button key={n.key} role="menuitem" className={`tb-bell-item${n.need ? ' need' : fresh(n) ? ' unread' : ''}${n.act ? ' has-act' : ''}`}
        onClick={() => { if (!n.need) mark([n]); if (n.open) { setOpen(false); n.open() } }}>
        {n.need ? <span className="turn-dot" role="img" aria-label={t('답할 것', 'To answer')} /> : <span className="tb-bell-dot" role="img" aria-label={fresh(n) ? t('새 소식', 'New') : t('읽은 소식', 'Read')} />}
        <NoticeText n={n} inList />
      </button>
    )
    if (!n.act) return item
    const act = n.act
    // 줄 안에 버튼을 넣지 않는다(버튼 안의 버튼): 줄과 아이콘 버튼을 나란히 두고 아이콘을 줄 오른쪽에 올린다
    return (
      <div key={n.key} className={`tb-bell-row${n.sub ? ' has-sub' : ''}`}>
        {item}
        <IconButton sm className="tb-bell-act" data-ui="알림 줄 행동" data-tip={act.tip} aria-label={act.tip} disabled={act.disabled}
          onClick={() => { mark([n]); act.run() }}>{act.icon}</IconButton>
      </div>
    )
  }
  return (
    <span className="tb-bell" ref={box}>
      <IconButton on={open} data-ui="알림 종" data-tip={open ? undefined : label} aria-label={label}
        aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(!open); setMore(false) }}>
        {Icon.bell}{count === 0 && unreadNews.length > 0 && <span className="tb-bell-new" aria-hidden />}
      </IconButton>
      {/* 수는 단추 뒤에 둔다: 길어진 만큼 자리를 차지해 옆 단추에 덮이지 않게 (notice-bell.css) */}
      {count > 0 && <span className="rail-count tb-bell-n" aria-hidden>{countBadge(count).children}</span>}
      <NoticeBanners notices={every} ready={ready} hidden={open} line={(n) => <NoticeText n={n} />} />
      {open && (
        <Popover anchor={box} onClose={() => setOpen(false)} className="tb-bell-menu" role="menu" data-ui="알림 목록">
          <div className="tb-bell-head">
            <span className="tb-bell-title">{t('알림', 'Notifications')}</span>
            {places.length > 1 && <Select mini className="tb-bell-place" data-ui="알림 곳 고르기" aria-label={t('알림을 볼 곳', 'Where to show notifications from')} value={place}
              onChange={(e) => { store.set(PLACE, e.target.value); setPicked(e.target.value); setMore(false) }}>
              <option value="">{t('전체', 'All')}</option>
              {places.map((p) => <option key={p.id} value={p.id}>{placeName(p.id)}{p.need ? ` (${p.need})` : p.fresh ? ' •' : ''}</option>)}
            </Select>}
          </div>
          {!list.length && <div className="muted tb-bell-none">{t('답할 것도, 새 소식도 없습니다', 'Nothing to answer, nothing new')}</div>}
          {page.need.length > 0 && <div className="tb-bell-sec"><span><span className="turn-dot" aria-hidden />{t(`답할 것 ${page.needCount}`, `${page.needCount} to answer`)}</span>
            <TextButton sm data-ui="알림 내 차례 열기" onClick={() => { setOpen(false); go({ page: 'turns', ...(place && { place }) }) }}>{t('모두 보기', 'See all')} ›</TextButton>
          </div>}
          {page.need.map(row)}
          {page.news.length > 0 && <div className="tb-bell-sec">
            <span><span className="tb-bell-dot on" aria-hidden />{t(`새 소식 ${page.newsCount}`, `${page.newsCount} new`)}</span>
            <TextButton sm aria-label={t('소식 모두 읽음', 'Mark news read')} onClick={() => mark(list.filter(fresh))}>{t('모두 읽음', 'Mark all read')}</TextButton>
          </div>}
          {page.news.map(row)}
          {page.newsRest > 0 && <TextButton className="tb-bell-more" data-tip={t('소식은 지난 7일', 'News from the last 7 days')} onClick={() => setMore(true)}>{t(`${page.newsRest}개 더 보기`, `Show ${page.newsRest} more`)}</TextButton>}
        </Popover>
      )}
    </span>
  )
}
