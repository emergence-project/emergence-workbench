import { useQueries, useQuery } from '@tanstack/react-query'
import { LIBRARY_RID, taskTurn } from '@rw/core'
import { api, APP_RID, commentsApi, type FeedbackItem, type ResearchListItem, type Task } from '../api'
import { userTurn } from '../feedbackBuckets'
import { feedbackSummary } from '../feedbackFormat'
import { feedbackKindName } from '../feedbackTags'
import { t } from '../i18n'
import { needCount, useNotices, type Notice } from '../NoticeBell'
import { APP_SELF } from '../noticeCounts'
import { qk } from '../queries'
import { recordKind } from '../recordsPanelHelpers'
import { judgeOrder } from '../taskView'
import { userTurnRecords, type FlatRecord } from '../workRecords'
import { scanTasks } from '../projectQueries'

/**
 * 폰의 내 차례 (10/31 사용자 결정 "안 A · 내 차례 먼저", 시안 https://claude.ai/artifact/M7D5NatDAN9agDCJTmPpop):
 * 모든 프로젝트에서 나를 기다리는 것을 한 목록으로. 계산은 맥 화면과 같다 —
 * 피드백은 피드백 화면의 "확인 필요"(userTurn), 기록은 기록 화면 맨 위의 내가 답할 것(userTurnRecords), 맡긴 일은 판단 카드(judgeOrder),
 * 수정 검토는 홈 카드의 수(research-issues edits), 흐름은 결정을 기다리는 방향 보고의 수(research-issues problems, 레일 · 사이드바 기록 줄이 세는 것).
 * 무엇이 내 차례인지는 알림 종의 「답할 것」이 정한다 (12/22, NoticeBell.tsx useNotices): 수(count)는 종의 수 그대로이고, 폰에 카드가 따로 없는 답할 것(대화 · 점검 · 저장소 …)은 notice로 온다.
 */
export type TurnItem =
  | { kind: 'feedback'; key: string; at: string; item: FeedbackItem; turn: 'answer' | 'confirm' }
  | { kind: 'record'; key: string; at: string; rid: string; project: string; rec: FlatRecord }
  /** 지식 라이브러리(개념노트)의 에이전트 질문 · 지시 (11/27 결정: 알림 종 · 레일에는 있는데 여기서 빠지던 것) */
  | { kind: 'library'; key: string; at: string; rid: string; project: string; rec: FlatRecord }
  | { kind: 'task'; key: string; at: string; rid: string; project: string; task: Task }
  | { kind: 'flow'; key: string; at: string; rid: string; project: string; n: number }
  | { kind: 'edits'; key: string; at: string; rid: string; project: string; n: number }
  /** 위에 카드가 없는 답할 것: 알림 종의 줄 그대로. 누르면 그 화면으로 간다 */
  | { kind: 'notice'; key: string; at: string; notice: Notice }

/** 확인만 (11/23 결정 필요 · 확인만): 반영이 끝난 피드백과 완료 조건을 통과한 맡긴 일. 탭 수 · 알림에 넣지 않는다 */
export const isConfirm = (x: TurnItem) => (x.kind === 'feedback' && x.turn === 'confirm') || (x.kind === 'task' && taskTurn(x.task) === 'confirm')

/**
 * 작업 문서에서 판정하는 작업 (형식 2): 시트의 옛 카드와 카드의 판단 단추를 쓰지 않고 그 문서의 판정할 첫 주장으로 간다 (TurnFold.tsx goTurn).
 * 옛 칸(결론 · 확인 요청 · 미확인)은 형식 2에서 비어 있고, 옛 판정 길은 서버가 409로 거절한다 (taskFormat2.ts format2Error)
 */
export const judgedInDoc = (x: TurnItem): boolean => x.kind === 'task' && !!x.task.v2

export const TURN_GROUPS = ['feedback', 'record', 'task', 'flow', 'edits', 'library', 'notice'] as const satisfies TurnItem['kind'][]

/** 이 화면이 제 자료로 카드를 그리는 답할 것 (알림 열쇠의 앞머리, noticesOf). 나머지 답할 것은 알림 줄 그대로 보인다 */
const OWN_CARD = /^(record|task|edit|flow|feedback):/
export const noticeTurns = (notices: Notice[]): TurnItem[] =>
  notices.filter((n) => n.need && !OWN_CARD.test(n.key)).map((n) => ({ kind: 'notice', key: n.key, at: n.at ?? '', notice: n }))
/** 카드들이 뜻하는 답할 것의 수: 확인만은 빼고, 한 장이 여럿이면 그 수만큼 (종의 needCount와 같다) */
export const turnSum = (items: TurnItem[]): number =>
  items.reduce((sum, x) => sum + (isConfirm(x) ? 0 : x.kind === 'notice' ? x.notice.n ?? 1 : x.kind === 'flow' || x.kind === 'edits' ? x.n : 1), 0)

/** 그 항목의 곳: 프로젝트 id · LIBRARY_RID · APP_RID … (알림 종의 곳과 같은 값). 곳이 없는 것은 「전체」에서만 보인다 */
export const turnPlace = (x: TurnItem): string | undefined => (x.kind === 'feedback' ? APP_RID : x.kind === 'notice' ? x.notice.place : x.rid)
/** 「곳」 고르기: 차례가 있는 곳과 그 수, 많은 곳부터 (확인만 있는 곳은 0) */
export function turnPlaces(items: TurnItem[]): { id: string; n: number }[] {
  const by = new Map<string, number>()
  for (const x of items) { const p = turnPlace(x); if (p) by.set(p, (by.get(p) ?? 0) + turnSum([x])) }
  return [...by].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n)
}

/** 같은 곳 · 같은 종류가 이만큼이면 한 줄로 접는다 (2027-01-01 시안 A) */
export const FOLD_FROM = 4
/** 접힌 줄: 그 안의 항목과, 그것들이 뜻하는 답할 것의 수 */
export interface TurnFold { kind: 'fold'; key: string; items: TurnItem[]; n: number }
const isChat = (x: TurnItem) => x.kind === 'notice' && x.notice.kind === 'chat'
/** 결정할 것의 차례: 멈춰 기다리는 대화가 맨 위, 그 아래는 종류 차례 (11/30의 「종류 차례」에 대화만 올림, 2027-01-01) */
export const inOrder = (items: TurnItem[]): TurnItem[] => {
  const decide = items.filter((x) => !isConfirm(x))
  return [...decide.filter(isChat), ...TURN_GROUPS.flatMap((g) => decide.filter((x) => x.kind === g && !isChat(x)))]
}
/** 생긴 때. 기록의 id(c-20270102-0930)와 작업의 「2027-01-02 10:00」은 이 컴퓨터의 시각이다. 수로만 아는 것은 없다 */
export function turnTime(x: TurnItem): number | undefined {
  const r = /^c-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(x.at)
  const ms = Date.parse(r ? `${r[1]}-${r[2]}-${r[3]}T${r[4]}:${r[5]}` : x.at.replace(/^(\d{4}-\d\d-\d\d) /, '$1T'))
  return Number.isNaN(ms) ? undefined : ms
}
/** 나를 기다리며 멈춘 대화 (2027-01-02 사용자 승인): 홈 탭의 수는 이것만 센다 */
export const stoppedChats = (items: TurnItem[]): TurnItem[] => items.filter((x) => isChat(x) && !isConfirm(x))
const WEEK = 7 * 86_400_000
/** 일주일 넘게 기다린 것. 멈춘 대화와 때를 모르는 것은 들지 않는다 */
export const isOldTurn = (x: TurnItem, now = Date.now()): boolean => { const at = turnTime(x); return !isChat(x) && !isConfirm(x) && at !== undefined && now - at > WEEK }
/** 홈의 차례 (2027-01-02 사용자 승인): 멈춘 대화 먼저, 나머지는 새것부터. 오래된 것은 지우지 않고 한 줄(old)로 접는다 */
export function homeTurns(items: TurnItem[], now = Date.now()): { shown: TurnItem[]; old: TurnItem[] } {
  const decide = items.filter((x) => !isConfirm(x)), old = decide.filter((x) => isOldTurn(x, now))
  const newest = (xs: TurnItem[]) => [...xs].sort((a, b) => (turnTime(b) ?? 0) - (turnTime(a) ?? 0))
  return { shown: [...newest(stoppedChats(decide)), ...newest(decide.filter((x) => !isChat(x) && !old.includes(x)))], old }
}
/** 허락 카드가 열린 대화를 앞으로 (폰, 2027-01-02): 그 대화는 답할 때까지 멈춰 있다. 나머지 차례는 그대로 */
export const asksFirst = (items: TurnItem[]): TurnItem[] => {
  const ask = (x: TurnItem) => x.kind === 'notice' && x.notice.wait?.waiting?.kind === 'ask'
  return [...items.filter(ask), ...items.filter((x) => !ask(x))]
}
const sort = (x: TurnItem) => (x.kind === 'notice' ? `${x.notice.kind}:${x.notice.part?.id ?? ''}` : x.kind === 'record' || x.kind === 'library' ? `${x.kind}:${recordKind(x.rec.entry)}` : x.kind)
/** 많은 것만 접는다: 묶음 머리 없는 한 목록은 그대로이고(11/30), 접힌 줄은 그 묶음의 첫 항목 자리에 선다. 수의 합은 접기 전과 같다 */
export function foldTurns(items: TurnItem[], from = FOLD_FROM): (TurnItem | TurnFold)[] {
  const by = new Map<string, TurnItem[]>()
  const keyOf = (x: TurnItem) => `${sort(x)}@${turnPlace(x) ?? ''}`
  for (const x of items) by.set(keyOf(x), [...(by.get(keyOf(x)) ?? []), x])
  return items.flatMap((x): (TurnItem | TurnFold)[] => {
    const key = keyOf(x), group = by.get(key)!, n = turnSum(group)
    // 수로만 아는 것(수정 검토 · 점검 · 저장소)은 한 항목이 여럿을 뜻한다. 앱 문서의 확인할 것처럼 글이 있는 항목은 글의 수로 센다
    const many = group.length >= from || (group.length === 1 && n >= from && !(x.kind === 'notice' && x.notice.part))
    return !many ? [x] : group[0] === x ? [{ kind: 'fold', key, items: group, n }] : []
  })
}

/** 펼친 줄에 적는 피드백의 글과 종류. 피드백의 부품은 정해 둔 이음매(registry.json feedback-fence)에서만 불러, 접힌 줄이 아니라 여기에 둔다 */
export const feedbackTurnText = (item: FeedbackItem) => ({ title: feedbackSummary(item.status?.clean ?? item.text), sub: item.kind && feedbackKindName(item.kind) })

/** 앱의 일인가:피드백 · 앱 문서 · 앱 고치기 대화 · 새 버전. 폰의 앞자리(홈 · 하단바의 수)에는 두지 않고 관리에 둔다 (12/26 「앱을 위한 앱이 되면 안 됨」) */
export const isAppNotice = (n: Notice): boolean => n.kind === 'feedback' || n.place === APP_RID || n.place === APP_SELF
const isApp = (x: TurnItem): boolean => x.kind === 'feedback' || (x.kind === 'notice' && isAppNotice(x.notice))
/** 연구에서 답할 것: 폰의 홈과 하단바의 수 */
export const researchTurns = (items: TurnItem[]): TurnItem[] => items.filter((x) => !isApp(x))
/** 관리 › 피드백에서 답할 것: 피드백과 앱 고치기 대화. 앱 문서의 것은 앱 문서 화면이 보인다 */
export const feedbackTurns = (items: TurnItem[]): TurnItem[] => items.filter((x) => isApp(x) && !(x.kind === 'notice' && x.notice.kind === 'doc'))

/** 목록의 범위: 연구(폰의 홈 · #/turns), 피드백(관리 › 피드백), 없으면 모두(맥 폭의 #/turns) */
export type TurnScope = 'research' | 'feedback' | undefined
/** 받지 못한 것의 이름. 피드백은 연구 쪽 목록에 오지 않으므로 따로 둔다. docs = 어느 범위에도 들지 않고 모두 모은 목록에만 오는 앱 문서의 것 */
export type TurnFailed = { research: string[]; feedback: string[]; docs: string[] }
/** 그 범위에 올 것 가운데 받지 못한 것 (12/28: 연구만 모은 홈에 피드백을 읽지 못했다는 알림이 떴다). 두 범위에 다 오는 것(대화)은 한 번만 적는다 */
export const failedIn = (failed: TurnFailed, scope: TurnScope): string[] => (scope ? failed[scope] : [...new Set([...failed.feedback, ...failed.research, ...failed.docs])])
/** 빈 목록의 글: 그 범위에 오는 것만 말한다 (12/28). 흐름은 읽기 전용이라 차례로 오지 않는다 (명세 113) */
export const emptyTurns = (scope: TurnScope): string =>
  scope === 'research' ? t('지금 답할 것이 없습니다. 에이전트의 질문, 작업의 결과, 수정 검토가 오면 여기에 보입니다. 피드백의 답은 관리 › 피드백에 있습니다.', 'Nothing to answer right now. Agent questions, task results and edit reviews show up here. Feedback answers are in Manage › Feedback.')
    : scope === 'feedback' ? t('지금 답할 것이 없습니다. 피드백의 답, 에이전트 제안, 앱 개발 대화의 질문이 오면 여기에 보입니다.', 'Nothing to answer right now. Feedback answers, agent proposals and questions from app-fix conversations show up here.')
      : t('지금 내 차례인 것이 없습니다. 피드백의 답, 에이전트의 질문, 작업의 결과, 수정 검토, 앱 문서의 승인이 오면 여기에 보입니다.', 'Nothing is waiting for you. Feedback answers, agent questions, task results, edit reviews and app docs to approve show up here.')

export function useTurns(): { items: TurnItem[]; /** 답할 것의 수: 알림 종의 수와 같은 셈 */ count: number; loading: boolean; projects: ResearchListItem[]; failed: TurnFailed } {
  const list = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() })
  // 멈춘 · 끝난 프로젝트의 차례도 알림 종이 세므로 여기서도 보인다 (12/22)
  const projects = (list.data?.researches ?? []).filter((r) => r.available)
  const { notices, lost } = useNotices()
  const feedback = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  // 수정 검토 · 흐름 결정의 수: 레일 · 홈과 같은 자료 (useProjectIssues)
  const issues = useQuery({ queryKey: qk.researchIssues, queryFn: () => api.researchIssues(), enabled: projects.length > 0 })
  const records = useQueries({ queries: projects.map((r) => ({ queryKey: qk.records(r.id), queryFn: () => commentsApi(r.id).records() })) })
  const tasks = useQueries({ queries: projects.map((r) => ({ queryKey: qk.tasks(r.id), queryFn: () => scanTasks(r.id) })) })
  // 라이브러리를 정하지 않은 새 설치에서는 묻지 않는다 (12/2 깨끗한 설치 점검: 404를 「읽지 못함」 오류로 띄웠다)
  const libraryPath = useQuery({ queryKey: qk.library, queryFn: () => api.library() }).data?.path
  const library = useQuery({ queryKey: qk.records(LIBRARY_RID), queryFn: () => commentsApi(LIBRARY_RID).records(), enabled: !!libraryPath })

  const items: TurnItem[] = []
  for (const e of feedback.data?.enabled ? feedback.data.entries : []) {
    const turn = userTurn(e)
    if (turn) items.push({ kind: 'feedback', key: `fb:${e.key}`, at: e.status?.handled_at ?? `${e.date}T${e.time}`, item: e, turn })
  }
  projects.forEach((r, i) => {
    for (const rec of userTurnRecords(records[i]?.data?.files ?? [])) items.push({ kind: 'record', key: `rec:${r.id}:${rec.file.target}:${rec.entry.id}`, at: rec.entry.id, rid: r.id, project: r.title, rec })
    for (const task of judgeOrder(tasks[i]?.data?.tasks ?? [])) items.push({ kind: 'task', key: `task:${r.id}:${task.id}`, at: task.resultAt ?? '', rid: r.id, project: r.title, task })
    const flows = issues.data?.problems[r.id] ?? 0
    if (flows) items.push({ kind: 'flow', key: `flow:${r.id}`, at: '', rid: r.id, project: r.title, n: flows })
    const n = issues.data?.edits[r.id] ?? 0
    if (n) items.push({ kind: 'edits', key: `edits:${r.id}`, at: '', rid: r.id, project: r.title, n })
  })
  const libraryName = t('지식 라이브러리', 'Knowledge library')
  for (const rec of userTurnRecords(library.data?.files ?? [])) items.push({ kind: 'library', key: `lib:${rec.file.target}:${rec.entry.id}`, at: rec.entry.id, rid: LIBRARY_RID, project: libraryName, rec })
  items.push(...noticeTurns(notices))
  const loading = list.isPending || feedback.isPending || records.some((q) => q.isPending) || tasks.some((q) => q.isPending)
  // 받지 못한 것: 그 묶음이 없는 것으로 보이지 않게 이름을 돌려준다 (11/27: 피드백을 못 읽으면 피드백 답 묶음이 말없이 빠졌다)
  const chats = lost.chats && t('대화', 'conversations')
  const research = [
    list.isError && t('프로젝트 목록', 'the project list'),
    records.some((q) => q.isError) && t('기록', 'records'),
    tasks.some((q) => q.isError) && t('작업', 'tasks'),
    issues.isError && t('수정 검토', 'edit reviews'),
    library.isError && t('지식 라이브러리 기록', 'knowledge library records'),
    chats,
  ].filter((x): x is string => !!x)
  // 알림 종에서 오는 줄(대화 · 앱 문서)도 받지 못하면 말없이 빠진다 (2027-01-02: 앱 문서를 읽지 못하자 승인할 글이 목록에서 사라졌다)
  const failed: TurnFailed = {
    research,
    feedback: [feedback.isError && t('피드백', 'feedback'), chats].filter((x): x is string => !!x),
    docs: lost.docs ? [t('앱 문서', 'app docs')] : [],
  }
  return { items, count: needCount(notices), loading, projects, failed }
}
