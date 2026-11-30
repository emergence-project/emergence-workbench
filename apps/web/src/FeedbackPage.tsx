import { isCentralAsk, syncEveryLabel } from '@rw/core'
import { SendArea } from './SendArea'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, FEEDBACK_EVENT, records, type FeedbackItem, type FeedbackPickableKind, type FeedbackState } from './api'
import { uiShown } from './uiNames'
import { Icon } from './icons'
import { MemoText } from './memo'
import { onListKey } from './listInput'
import { ClaimLine, Compose, resultToApprove } from './FeedbackAnswer'
import { askConfirm } from './askText'
import { FeedbackFocus, FocusMissing, useFeedbackFocus, useFocusOpen, useIsFocus } from './feedbackFocus'
import { jumpToFeedbackTarget } from './feedbackJump'
import { feedbackSummary, feedbackWhen } from './feedbackFormat'
import { FeedbackFileButtons, InstantToggle, IssueButton } from './FeedbackSend'
import { AnswerCells, AnswerHeads, AnswerResult, answerKindName } from './feedbackAnswerKind'
import { needsAnswer, railCount, stateOf } from './feedbackBuckets'
import { byTurn, filterFeedback, isDone, isMyTurn, STATE_ORDER, stateKey, TYPE_KEYS, typeKey, turnRank, type TypeKey } from './feedbackListFilter'
import { MoreMenu, type MoreItem } from './MoreMenu'
import { plural, shown, t } from './i18n'
import { feedbackKindName as kindName, feedbackLabel as label, feedbackStateName as stateName } from './feedbackTags'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from './queries'
import { AgentLine } from './FeedbackAgentLine'
import { FeedbackChat } from './FeedbackChat'
import { flash } from './flash'
import { useFeedbackConfirm, type FeedbackRowAct } from './FeedbackTurnSplit'
import { ApproveConfirmAll } from './TurnGroup'
import { verdictName, Account, InApp, Summary, Conversation } from './FeedbackConversation'
const FEEDBACK_STATE = [...qk.feedback, 'state'] as const, FEEDBACK_UNPUBLISHED = [...qk.feedback, 'unpublished'] as const

export { needsAnswer, needsConfirm, stateOf } from './feedbackBuckets'
export { Compose } from './FeedbackAnswer'

/**
 * 피드백 모아 보기: feedback/의 모든 날짜 파일과 처리 기록(feedback/status.yaml).
 * 처리 기록은 코딩 에이전트가 고치거나 답할 때 적는다. 기록이 없으면 "대기".
 * 맥 피드백 모드의 코멘트(feedback/날짜.md)와 채팅 미리보기 댓글(feedback/preview/날짜.md)을 함께 보여 준다.
 * 보기: 시각(기본, 한 표에 시각순 — 10/4 피드백 "표처럼, 날짜 섹션 없이 시각에 통합") · 화면(처리 기록의 area) · 주제(theme) · 종류.
 * 묶음 안에서 대기는 다 펼치고, 처리한 것은 한 줄로 줄여 접어 둔다 (눌러서 펼침).
 */
/** 항목 머리의 상태: 사용자가 중단해 끝난 것은 "중단" */
const headName = (e: FeedbackItem, st: FeedbackState | '대기') => (st === '승인' && e.review?.verdict === '중단' ? t('중단', 'Stopped') : stateName(st))
/** 종류는 둘로 나눠 보인다 (10/9): 요소(디자인 · 버그 · 기능, 10/9 전 분류)와 유형(수정 · 질문 · 제안, 사용자가 고른 것) */
const ELEMENTS = ['디자인', '버그', '기능']
const TYPES = ['수정', '질문', '제안']
/** 종류는 Claude가 처리하며 가린다 (status.yaml의 kind). 아직이면 날짜 파일의 종류(새 코멘트는 미분류) */
const kindOf = (e: FeedbackItem): string => e.status?.kind ?? e.kind
const toggled = (set: ReadonlySet<string>, key: string) => { const next = new Set(set); if (!next.delete(key)) next.add(key); return next }

type GroupBy = '시각' | '화면' | '테마' | '종류'
const GROUPS: GroupBy[] = ['시각', '화면', '테마', '종류']
const GROUP_KEY = 'rw-feedback-group'
const UNSORTED = '아직 분류 전'
/** 주제는 요구 정리 문서의 절 순서대로 */
const THEME_ORDER = ['구조', '이름·모델', '홈·할 일', '자료', '에이전트', '지식', '디자인', '연동', '피드백 도구']
/** 화면 부위는 사용자가 앱을 보는 순서대로: 홈과 앱 테두리 → 프로젝트 안 → 앱 전체 화면 */
const AREA_ORDER = ['홈', '레일', '상단바', '사이드바', '프로젝트 첫 화면', '프로젝트 정보', '작업', '노트', '참고 자료', '지식', '피드백', '소개', '설정', '앱 전체']
const groupOf = (g: GroupBy, e: FeedbackItem): string =>
  g === '화면' ? e.status?.area ?? UNSORTED
    : g === '테마' ? e.status?.theme ?? UNSORTED
      : g === '종류' ? kindOf(e) : ''
const orderIn = (order: string[], name: string) => (name === UNSORTED ? -1 : order.indexOf(name) === -1 ? 99 : order.indexOf(name))
const rank = (g: GroupBy, name: string) => (g === '테마' ? orderIn(THEME_ORDER, name) : g === '화면' ? orderIn(AREA_ORDER, name) : 0)

/** 그룹으로 나누기. 날짜는 최근 것부터, 화면·주제는 정한 순서, 종류는 대기가 많은 것부터 */
export function groupFeedback(entries: FeedbackItem[], g: GroupBy): [string, FeedbackItem[]][] {
  const out = new Map<string, FeedbackItem[]>()
  for (const e of entries) { const k = groupOf(g, e); out.set(k, [...(out.get(k) ?? []), e]) }
  const pending = (l: FeedbackItem[]) => l.filter((e) => stateOf(e) === '대기').length
  return [...out].sort(([a, la], [b, lb]) =>
    g === '테마' || g === '화면' ? rank(g, a) - rank(g, b) || a.localeCompare(b)
        : pending(lb) - pending(la) || lb.length - la.length || a.localeCompare(b))
}

const readGroup = (): GroupBy => { try { const raw = localStorage.getItem(GROUP_KEY); const v = (raw === '주제' ? '테마' : raw) as GroupBy | null; return v && GROUPS.includes(v) ? v : '시각' } catch { return '시각' } }

export function FeedbackPage({ focus }: { focus?: string } = {}) {
  const client = useQueryClient()
  // 피드백은 프로젝트 파일이 아니라 프로젝트 알림과 상관없다: 화면을 열 때와 피드백을 남기거나 고칠 때(FEEDBACK_EVENT) 다시 읽는다
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll(), refetchOnMount: 'always' })
  const entries = all.data?.entries ?? null
  const error = all.error?.message ?? null
  const statusError = all.data?.statusError ?? null
  const user = all.data?.user ?? null
  // 필터 메뉴(깔때기)에서 끈 처리 상태 · 유형 (11/30 사용자 결정: 차례 고르기를 없애고 한 목록. 화면을 떠나면 처음으로)
  const [hiddenStates, setHiddenStates] = useState<ReadonlySet<string>>(new Set())
  const [hiddenTypes, setHiddenTypes] = useState<ReadonlySet<string>>(new Set())
  // 끝남(완료)은 맨 아래에 접어 둔다 (기록 칸의 접힌 완료와 같다)
  const [doneOpen, setDoneOpen] = useState(false)
  const [group, setGroupState] = useState<GroupBy>(readGroup)
  const setGroup = (g: GroupBy) => { setGroupState(g); try { localStorage.setItem(GROUP_KEY, g) } catch { /* 무시 */ } }
  // 피드백 모드에서 새로 남기거나 고치면 바로 다시 읽는다
  useEffect(() => {
    const on = () => void client.invalidateQueries({ queryKey: qk.feedback })
    window.addEventListener(FEEDBACK_EVENT, on)
    return () => window.removeEventListener(FEEDBACK_EVENT, on)
  }, [client])

  // 주소가 가리키는 항목(#/feedback/<키>): 거르기를 풀고, 끝난 것이면 접힌 끝남을 편다. 내 차례가 맨 위라 처음 열 때 고를 것은 없다 (10/8의 「확인 필요부터 열기」는 11/30에 없앰)
  const missing = useFeedbackFocus(focus, entries, (item) => { setHiddenStates(new Set()); setHiddenTypes(new Set()); if (isDone(item)) setDoneOpen(true) })

  const shown = useMemo(() => filterFeedback(entries ?? [], hiddenStates, hiddenTypes), [entries, hiddenStates, hiddenTypes])
  const groups = useMemo(() => (group === '시각' ? [] : groupFeedback(shown, group)), [shown, group])
  // 내 차례: 결정 필요 먼저, 확인만은 그 아래 옅게. 확인만을 한꺼번에 승인은 툴바 오른쪽 행동
  const confirm = useFeedbackConfirm(shown)
  const filtered = hiddenStates.size > 0 || hiddenTypes.size > 0
  const mine = shown.filter((e) => isMyTurn(e)).length
  const filterItems = useMemo((): MoreItem[] => {
    const list = entries ?? []
    const states = STATE_ORDER.filter((s) => hiddenStates.has(s) || list.some((e) => stateKey(e) === s))
    const allTypes: TypeKey[] = [...TYPE_KEYS, '없음']
    const types = allTypes.filter((k) => hiddenTypes.has(k) || list.some((e) => typeKey(e) === k))
    return [
      ...states.map((s) => ({ label: answerKindName(s), checked: !hiddenStates.has(s), note: String(list.filter((e) => stateKey(e) === s).length), ui: '피드백 상태 거르기', onClick: () => setHiddenStates((v) => toggled(v, s)) })),
      ...types.map((k, i) => ({ label: k === '없음' ? t('유형 없음', 'No type') : kindName(k), checked: !hiddenTypes.has(k), divider: i === 0, note: String(list.filter((e) => typeKey(e) === k).length), ui: '피드백 유형 거르기', onClick: () => setHiddenTypes((v) => toggled(v, k)) })),
    ]
  }, [entries, hiddenStates, hiddenTypes])

  return (
    <Account.Provider value={user}><FeedbackFocus.Provider value={focus}>
    <main className="stage full" data-ui="피드백">
      <section className="pane">
        <div className="pane-head bar3 fbp-toolbar" data-ui="머리줄">
          {/* 왼쪽: 수와 필터 (11/30 사용자 결정 안 B). 내 차례는 주황 수 하나(결정 · 확인 세부 수는 쓰지 않는다), 처리 상태 · 유형은 깔때기 안 체크 */}
          <div className="fbp-picks fbp-filters">
            <span className="fbp-count" data-ui="피드백 수">{t(`피드백 ${shown.length}`, `Feedback ${shown.length}`)}{mine > 0 && <> · <b className="turn">{t(`내 차례 ${mine}`, `Your turn ${mine}`)}</b></>}</span>
            <MoreMenu small align="start" icon={Icon.filter} tip={t('필터', 'Filter')} ui="피드백 필터" on={filtered} items={filterItems} />
          </div>
          <label className="fbp-pick fbp-groupby" data-ui="묶기">{t('보기', 'View')}
            <select className="mini-select" value={group} onChange={(e) => setGroup(GROUPS.find((g) => g === e.target.value) ?? '시각')}>
              {GROUPS.map((g) => <option key={g} value={g}>{label(g)}</option>)}
            </select>
          </label>
          <div className="fbp-tools">
            <ApproveConfirmAll count={confirm.count} onApprove={confirm.approveAll} />
            <InstantToggle /><IssueButton list={shown} />
            <FeedbackFileButtons />
            <PublishButton />
          </div>
        </div>
        <div className="scroll">
          <div className={`page-body${group === '시각' ? ' fbp-wide' : ''}`}>
            {error && <p className="error-text">{error}</p>}
            {missing && <FocusMissing focus={focus!} />}
            {statusError && <div className="banner danger" data-ui="처리 기록 오류">{t('feedback/status.yaml을 읽지 못해 처리 기록 없이 보여 줍니다 (모두 대기로 보임)', 'Could not read feedback/status.yaml, so items are shown without handling records (all appear as waiting)')}: {statusError}</div>}
            {!entries && !error && <p className="muted">{t('불러오는 중…', 'Loading…')}</p>}
            {entries && shown.length === 0 && <p className="muted">{filtered ? t('고른 상태 · 유형의 피드백이 없습니다.', 'No feedback with the chosen status or type.') : t('아직 피드백이 없습니다.', 'No feedback yet.')}</p>}
            {group === '시각' && shown.length > 0 && <FeedbackTable list={shown} act={confirm.act} doneOpen={doneOpen} setDoneOpen={setDoneOpen} />}
            {groups.map(([name, list]) => <Group key={name} name={name} list={list} showDate />)}
          </div>
        </div>
      </section>
    </main>
    </FeedbackFocus.Provider></Account.Provider>
  )
}

const keyOf = (e: FeedbackItem) => `${e.source ?? ''} ${e.date} ${e.time} ${e.target} ${e.n}`

/**
 * 시각 보기: 모든 피드백을 한 표에 (10/4 피드백). 열: 시각 · 상태 · 피드백(교정문) · 화면(지적한 곳) · 부위(디자인 요소)
 * · 앱 버전(남길 때의 커밋) · 반영 커밋. 머리의 시각을 누르면 순서가 바뀐다. 줄을 누르면 그 아래에 자세히.
 * 줄의 차례 (11/30 사용자 결정 「한 목록」): 내 차례(결정 필요 → 옅은 확인만) → 에이전트 차례(대기) → 맨 아래 접힌 「끝남 n」 한 줄(누르면 펼침).
 * 시각 순서는 각 차례 안에서 바뀐다.
 */
function FeedbackTable({ list, act, doneOpen, setDoneOpen }: { list: FeedbackItem[]; act?: FeedbackRowAct; doneOpen: boolean; setDoneOpen(open: boolean): void }) {
  const actCol = !!act
  const cols = actCol ? 13 : 12
  const [newest, setNewest] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  useFocusOpen(list, setOpen, keyOf)
  const sorted = byTurn(list, newest)
  const rows = sorted.filter((e) => !isDone(e))
  const done = sorted.filter((e) => isDone(e))
  const row = (e: FeedbackItem) => {
    const k = keyOf(e)
    const text = feedbackSummary(e.status?.clean ?? e.text)
    const pale = turnRank(e) === 1
    return [
      <tr key={k} className={`fbp-row${open === k ? ' on' : ''}${pale ? ' turn-pale-row' : ''}`} data-ui="피드백 줄" data-ui-item={`${e.date} ${e.time} ${e.target}`} data-fb-key={e.key} onClick={() => setOpen(open === k ? null : k)}>
        <td className="mono fbp-when"><button type="button" className="fbp-open" aria-expanded={open === k} aria-label={`${open === k ? t('접기', 'Collapse') : t('펼치기', 'Expand')}: ${e.date} ${e.time} ${text.slice(0, 40)}`}>{feedbackWhen(e.date, e.time)}</button></td>
        <td className="fbp-cell">{ELEMENTS.includes(kindOf(e)) ? kindName(kindOf(e)) : ''}</td>
        <td className="fbp-cell">{TYPES.includes(kindOf(e)) ? kindName(kindOf(e)) : ''}</td>
        <AnswerCells e={e} confirm={pale} />
        <td className="fbp-cell" title={e.review?.note}>{e.review ? verdictName(e.review.verdict) : ''}</td>
        <td className="fbp-cell-text" title={e.status?.understood ?? text}>{text}{e.merged && <span className="muted"> +{e.merged.length}</span>}</td>
        <td className="fbp-cell" title={e.route}>{e.status?.area ?? <span className="muted">{uiShown(e.target).split(' › ')[0] || (e.source ? shown(e.sender ?? e.source) : '—')}</span>}</td>
        <td className="fbp-cell" title={uiShown(e.target)}>{uiShown(e.target).split(' › ').pop()}</td>
        <td className="mono fbp-cell">{e.version ?? '—'}</td>
        <td className="mono fbp-cell">{e.status?.version ?? e.status?.commit ?? ''}<InApp e={e} /></td>
        {actCol && <td className="fbp-cell">{act?.(e, () => setOpen(k))}</td>}
      </tr>,
      open === k && <tr key={`${k}-open`} className="fbp-row-open"><td colSpan={cols}><Entry e={e} showDate onFold={() => setOpen(null)} /></td></tr>,
    ]
  }
  return (
    <div className="fbp-table-box"><table className={`fbp-table${actCol ? ' act' : ''}`} data-ui="피드백 표">
      <thead>
        <tr>
          <th><button className="a" title={t('순서 바꾸기', 'Reverse order')} onClick={() => setNewest((v) => !v)}>{t('시각', 'Time')} {newest ? '↓' : '↑'}</button></th>
          <th>{t('요소', 'Element')}</th><th>{t('유형', 'Type')}</th><AnswerHeads /><th>{t('확인', 'Review')}</th><th>{t('피드백', 'Feedback')}</th><th>{t('화면', 'Screen')}</th><th>{t('부위', 'Part')}</th><th>{t('남긴 버전', 'Left in')}</th><th>{t('반영 버전', 'Fixed in')}</th>{actCol && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.map(row)}
        {done.length > 0 && <tr className="fbp-done-row"><td colSpan={cols}>
          <button type="button" className="fbp-done-fold" data-ui="끝난 피드백" aria-expanded={doneOpen} onClick={() => setDoneOpen(!doneOpen)}>
            <span className={`fbp-done-chev${doneOpen ? ' open' : ''}`} aria-hidden>›</span>{t('끝남', 'Done')} <span className="n">{done.length}</span>
          </button>
        </td></tr>}
        {doneOpen && done.map(row)}
      </tbody>
    </table></div>
  )
}

/** 한 묶음: 내 차례 · 에이전트 차례(대기)는 그 차례로 펼치고, 끝난 것은 아래에 접어 둔다 (11/30 한 목록, 그 전에는 대기만 펼침) */
function Group({ name, list, showDate }: { name: string; list: FeedbackItem[]; showDate: boolean }) {
  const sorted = byTurn(list, true)
  const open = sorted.filter((e) => !isDone(e))
  const done = sorted.filter((e) => isDone(e)), focus = useContext(FeedbackFocus)
  const counts = (['대기', '반영', '거절', '확인 필요', '답변', '동의', '나중에', '보류', '승인'] as const).map((s) => [s, list.filter((e) => stateOf(e) === s).length] as const).filter(([, n]) => n > 0)
  return (
    <section data-ui="피드백 묶음" data-ui-item={name} className="fbp-group">
      <div className="sec-head">
        <h2>{name === UNSORTED ? t('아직 분류 전', 'Not sorted yet') : name}</h2><span className="count">{list.length}</span>
        <span className="muted fbp-counts">{counts.map(([s, n]) => `${label(s)} ${n}`).join(' · ')}</span>
      </div>
      <div className="fbp-list">
        {open.map((e) => <Entry key={keyOf(e)} e={e} showDate={showDate} />)}
        {done.length > 0 && <details className="fbp-fold" data-ui="처리한 피드백 접기" open={done.some((x) => x.key === focus) || undefined}>
          <summary>{t(`끝남 ${done.length}`, `Done ${done.length}`)}</summary>
          {done.map((e) => <Short key={keyOf(e)} e={e} showDate={showDate} />)}
        </details>}
      </div>
    </section>
  )
}

/** 중앙 대화가 사용자의 말로 남긴 항목 (원문 「남긴 이: 중앙 대화」, 11/30): 무채색 태그 하나 */
function CentralTag({ e }: { e: FeedbackItem }) {
  if (e.by !== 'central') return null
  return <span className="tag" data-ui="중앙 대화가 남김" title={t('중앙 대화가 대화 중 사용자의 말을 옮겨 남긴 피드백입니다. 진행으로 확인한 뒤에 처리합니다', 'The central conversation left this feedback in your words. It is handled after you confirm it with Proceed')}>{t('중앙 대화가 남김', 'Left by Central')}</span>
}

/** 처리한 피드백 한 줄: 상태 · 교정문(없으면 원문) · 눌러서 펼침 */
function Short({ e, showDate }: { e: FeedbackItem; showDate: boolean }) {
  const [open, setOpen] = useState(useIsFocus(e))
  if (open) return <Entry e={e} showDate={showDate} onFold={() => setOpen(false)} />
  const st = stateOf(e)
  const text = feedbackSummary(e.status?.clean ?? e.text)
  return (
    <button className="fbp-short" data-ui="피드백 한 줄" data-ui-item={`${e.time} ${e.target}`} data-fb-key={e.key} onClick={() => setOpen(true)} title={e.status?.understood ?? text}>
      <span className="tag">{kindName(kindOf(e))}</span>
      <span className={`tag fbp-state st-${st}`}>{headName(e, st)}</span>
      <CentralTag e={e} />
      <span className="fbp-short-text">{text}</span>
      {e.merged && <span className="muted fbp-merged-count" title={t('같은 지적을 합친 수', 'Merged duplicates')}>+{e.merged.length}</span>}
      <span className="muted fbp-short-when">{showDate ? feedbackWhen(e.date, e.time) : e.time}</span>
    </button>
  )
}

function Entry({ e, showDate, onFold }: { e: FeedbackItem; showDate?: boolean; onFold?(): void }) {
  const st = stateOf(e)
  const [talk, setTalk] = useState<'closed' | 'open' | 'focus'>(useIsFocus(e) ? 'open' : 'closed')
  const showTalk = !(resultToApprove(e) || st === '승인') || talk !== 'closed' // 승인 기다림 · 끝남은 대화를 접는다. 「의견 남기기」가 펴고 입력란으로 (11/9 N7ik 3절)
  return (
    <article className={`fbp-entry st-${st}`} data-ui="피드백 항목" data-ui-item={`${e.time} ${e.target}`} data-fb-key={e.key}>
      <div className="fbp-head">
        <span className={`tag fbp-state st-${st}`}>{headName(e, st)}</span><AnswerResult e={e} />
        <span className="tag">{kindName(kindOf(e))}</span>
        <CentralTag e={e} />
        {e.source && <span className="tag" title={e.source === '미리보기' ? t('채팅의 앱 미리보기에 남긴 댓글', 'Comment left in the app preview in chat') : `${t('피드백 파일로 받은 다른 사람의 피드백', 'Feedback from someone else, imported from a feedback file')}${e.sender ? ` · ${t('보낼 때 이름', 'Name when sent')}: ${e.source}` : ''}`}>{shown(e.sender ?? e.source)}</span>}
        {e.status?.theme && <span className="fbp-theme">#{e.status.theme}</span>}
        <span className="muted">{showDate ? feedbackWhen(e.date, e.time) : e.time}</span>
        {/* 위치 글자 자체를 눌러 화면을 열고 그 부위를 칠한다 (10/6 11:09). */}
        {e.route
          ? <button type="button" className="a fbp-target tip-start" data-ui="그 자리로 가기" data-tip={t('그 자리로 가기', 'Go to the spot')} aria-label={`${t('그 자리로 가기', 'Go to the spot')}: ${uiShown(e.target)}`} onClick={() => jumpToFeedbackTarget(e.route, e.target)}><span className="fbp-target-text">{uiShown(e.target)}</span></button>
          : <span className="fbp-target">{uiShown(e.target)}</span>}
        <span className="sp" />
        {/* 「에이전트에게 맡기기」는 머리 줄 오른쪽에 (10/28 07:38: 버튼 하나 때문에 항목이 길어짐) */}
        <AgentLine e={e} />
        {/* 10/4 20:43 "접기도 아이콘으로, 오른쪽 끝에" */}
        {onFold && <button className="icon-btn fbp-foldback" data-ui="접기" data-tip={t('접기', 'Collapse')} aria-label={t('접기', 'Collapse')} onClick={onFold}>{Icon.fold}</button>}
      </div>
      {/* 원문은 대화의 내 글처럼 오른쪽 말풍선 .ac-me (11/30 사용자 결정 「피드백 대화를 에이전트 대화와 같은 부품으로」 안 A) */}
      {e.status?.clean ? <CleanText e={e} /> : e.source ? <div className="fbp-text ac-me"><MemoText text={e.text} /></div> : <FeedbackText e={e} locked={!!e.status && !isCentralAsk(e.status)} bubble />}
      <ClaimLine e={e} />
      {needsAnswer(e) && <div className="fbp-ask" data-ui="물음"><b>{isCentralAsk(e.status) ? t('앱이 묻는 것', 'The app asks') : t('Claude가 묻는 것', 'Claude asks')}</b> {e.status!.ask}</div>}
      {e.status && <Summary e={e} onOpinion={resultToApprove(e) && talk === 'closed' ? () => setTalk('focus') : undefined} />}
      {/* 주고받은 대화 옆에 그 항목을 맡은 에이전트 대화 (11/23): 넓으면 두 칸, 좁으면 위아래 */}
      <div className="fbp-talk">
        <div className="fbp-talk-row">
          <div className="fbp-talk-thread">{(e.status || e.comments) && <Conversation e={e} shut={!showTalk} onOpen={(o) => setTalk(o ? 'open' : 'closed')} />}</div>
          <FeedbackChat e={e} open={showTalk} />
        </div>
      </div>
      {e.merged && (
        <details className="fbp-merged" data-ui="합친 코멘트">
          <summary>{t(`같은 지적 ${e.merged.length}건을 이 항목으로 합침`, `Merged ${plural(e.merged.length, 'duplicate')} into this item`)} · {e.merged.map((m) => `${m.date.slice(5)} ${m.time}`).join(', ')}</summary>
          {e.merged.map((m) => (
            <div key={`${m.source ?? ''} ${m.date} ${m.time} ${m.n}`} className="fbp-merged-one">
              <span className="muted">{m.date.slice(5)} {m.time} · {m.source ? `${m.source} · ` : ''}{shown(m.kind)} · {uiShown(m.target)}</span>
              <MemoText text={m.text} />
            </div>
          ))}
        </details>
      )}
      {showTalk && <Compose e={e} focus={talk === 'focus'} />}
    </article>
  )
}

/** 왼쪽 띠의 피드백 버튼에 붙는 수: 답할 것 + 확인할 것. 피드백 화면의 "확인 필요" 수와 같다. 피드백이 바뀌면 다시 센다 */
export function FeedbackRailCount() {
  // 피드백은 프로젝트 파일이 아니라 프로젝트 알림과 상관없다: 피드백을 남기거나 고칠 때(FEEDBACK_EVENT)와 10분마다만 다시 센다 (화면 캐시)
  const client = useQueryClient()
  // 피드백 화면과 같은 키라 요청 하나를 나눠 쓴다. 받지 못하면 수를 보이지 않는다
  const all = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll() })
  const n = all.data ? railCount(all.data.entries) : null
  /** 이 맥에서 남겼지만 아직 GitHub에 등록하지 않은 피드백 수 (10/15 피드백: 등록할 것도 띠에 보이게). 올리지 않는 모드면 0 */
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  const unpublished = useQuery({ queryKey: FEEDBACK_UNPUBLISHED, queryFn: () => records.feedbackUnpublished() })
  const unregistered = state.data?.publishable && unpublished.data ? unpublished.data.count ?? unpublished.data.files.length : 0
  const [tick, setTick] = useState(0)
  useEffect(() => { if (tick) void client.invalidateQueries({ queryKey: qk.feedback }) }, [tick, client])
  useEffect(() => {
    const on = () => setTick((t) => t + 1)
    window.addEventListener(FEEDBACK_EVENT, on)
    const timer = window.setInterval(on, 10 * 60_000)
    return () => { window.removeEventListener(FEEDBACK_EVENT, on); window.clearInterval(timer) }
  }, [])
  // 남긴 피드백은 30초 뒤 저절로 등록된다(서버): 그 뒤에 한 번 더 읽어 표시를 지운다
  useEffect(() => {
    if (!unregistered) return
    const timer = window.setTimeout(() => setTick((t) => t + 1), 45_000)
    return () => window.clearTimeout(timer)
  }, [unregistered, tick])
  const turn = n ? n.ask + n.confirm : 0 // 11/23: 진한 수는 답할 것(결정 필요)만, 확인만 남으면 옅은 수
  if (!turn && !unregistered) return null
  const why = [
    turn ? t(`확인 필요 — 결정 ${n!.ask} · 확인 ${n!.confirm}`, `Needs review: decide ${n!.ask} · confirm ${n!.confirm}`) : '',
    unregistered ? t(`등록할 피드백 ${unregistered} (피드백 화면 오른쪽 위 "피드백 등록")`, `${unregistered} feedback item(s) to register ("Register feedback" at the top right of the feedback page)`) : '',
  ].filter(Boolean).join('\n')
  if (!turn) return <span className="rail-count dot" data-ui="등록할 피드백 표시" role="img" aria-label={why} title={why} />
  return <span className={`rail-count${n!.ask ? '' : ' pale'}`} data-ui="내 차례 수" title={`${t('피드백', 'Feedback')}\n${why}`}>{n!.ask || n!.confirm}</span>
}

/**
 * 피드백 글: 읽기, 고치기, 지우기. 피드백 화면과 피드백 모드의 "이번에 남긴 코멘트"가 함께 쓴다.
 * locked: 관리자가 처리한 글은 고치지 않는다 (10/9 11:18). 지우기는 남는다.
 * bubble: 피드백 화면에서는 읽을 때 오른쪽 말풍선 .ac-me (고치는 동안은 입력란이 온 폭)
 */
const PICKABLE: readonly FeedbackPickableKind[] = ['수정', '질문', '제안']
const pickable = (k: string): FeedbackPickableKind | null => PICKABLE.find((x) => x === k) ?? null

export function FeedbackText({ e, locked, bubble, onChanged }: { e: Pick<FeedbackItem, 'date' | 'time' | 'target' | 'n' | 'text' | 'kind'>; locked?: boolean; bubble?: boolean; onChanged?(text: string | null, kind?: FeedbackPickableKind): void }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(e.text)
  /** 고치는 동안 고른 유형 (10/11: 글뿐 아니라 수정 · 질문 · 제안도 고친다). 이전 기록의 유형은 고르기 전까지 그대로 */
  const [kind, setKind] = useState<FeedbackPickableKind | null>(pickable(e.kind))
  const [error, setError] = useState<string | null>(null)
  const at = { date: e.date, time: e.time, target: e.target, n: e.n }
  const changedKind = kind && kind !== e.kind ? kind : undefined
  const save = (text: string | null) => {
    api.editFeedback(at, text, text === null ? undefined : changedKind).then(() => { setEditing(false); setError(null); onChanged?.(text, changedKind) }).catch((err: Error) => setError(err.message))
  }
  const cancel = () => { setEditing(false); setKind(pickable(e.kind)) }
  if (!editing) {
    return (
      <div className={`fbp-text${bubble ? ' ac-me' : ''}`}>
        <MemoText text={e.text} />
        {/* 10/4 15:54 "고치기 지우기 우측 상단으로 옮기고 아이콘으로" */}
        <span className="fbp-edit fbp-edit-icons hover-actions">
          {!locked && <button className="icon-btn" title={t('수정', 'Edit')} aria-label={t(`수정: ${e.date} ${e.time} 피드백`, `Edit: ${e.date} ${e.time} feedback`)} onClick={() => { setDraft(e.text); setKind(pickable(e.kind)); setEditing(true) }}>{Icon.pencil}</button>}
          <button className="icon-btn" title={t('삭제', 'Delete')} aria-label={t(`삭제: ${e.date} ${e.time} 피드백`, `Delete: ${e.date} ${e.time} feedback`)}
            onClick={() => void askConfirm({ title: t('이 피드백을 지울까요?', 'Delete this feedback?'), hint: t('그날 피드백 파일에서 이 항목만 지워지고, 처리 기록(feedback/status.yaml)은 그대로 남습니다.', 'Only this item is removed from that day\'s feedback file. The handling record (feedback/status.yaml) stays.'), ok: t('삭제', 'Delete') }).then((y) => { if (y) save(null) })}>{Icon.trash}</button>
        </span>
        {error && <div className="error-text">{error}</div>}
      </div>
    )
  }
  return (
    <div className="fbp-text">
      <SendArea className="fbp-input" autoFocus value={draft} onChange={(ev) => setDraft(ev.target.value)} onSend={() => { if (draft.trim()) save(draft) }}
        onKeyDown={(ev) => { if (ev.key === 'Escape') cancel(); else onListKey(ev, setDraft) }} />
      <span className="fbp-edit on">
        <span className="segmented small fbp-kind" role="radiogroup" aria-label={t('유형', 'Type')} data-ui="피드백 유형 고르기">
          {PICKABLE.map((k) => <button key={k} type="button" role="radio" className={kind === k ? 'on' : ''} aria-checked={kind === k} onClick={() => setKind(k)}>{kindName(k)}</button>)}
        </span>
        <button className="btn" onClick={cancel}>{t('취소', 'Cancel')}</button>
        <button className="btn primary tip-end" disabled={!draft.trim()} data-tip={t('저장 (⌘↵)', 'Save (⌘↵)')} onClick={() => save(draft)}>{t('저장', 'Save')}</button>
      </span>
      {error && <div className="error-text">{error}</div>}
    </div>
  )
}

/** 교정문을 보여 주고, 원문은 눌러서 본다 (원문 고치기·지우기는 원문 쪽에서) */
function CleanText({ e }: { e: FeedbackItem }) {
  const [raw, setRaw] = useState(false)
  return (
    <div className="fbp-origin">
      {raw ? (e.source ? <div className="fbp-text ac-me"><MemoText text={e.text} /></div> : <FeedbackText e={e} locked bubble />) : <div className="fbp-text ac-me"><MemoText text={e.status!.clean!} /></div>}
      <button className="a fbp-raw" onClick={() => setRaw((v) => !v)}>{raw ? t('교정문 보기', 'Show corrected text') : t('원문 보기', 'Show original')}</button>
    </div>
  )
}

/**
 * 피드백 › 피드백 등록 (10/8 피드백: "GitHub에 올리기" 대신): 이 맥에서 남겼지만 아직 GitHub에 없는 피드백만 올려 클라우드의 Claude가 읽게 한다.
 * GitHub에 새 버전이 있어도 앱 코드는 받지 않고 피드백만 그 위에 얹는다.
 * 늘 같은 자리에 둔다 (올릴 것이 없으면 흐리게). 올리지 않는 모드(개발용 예제)에서만 숨긴다.
 * 실사용 앱은 피드백을 남기면 30초 뒤 저절로 올린다(서버). 버튼은 바로 올리거나, 자동 올리기가 실패했을 때 다시 올리는 데 쓴다.
 */
const NO_FILES: string[] = []

function PublishButton() {
  const client = useQueryClient()
  // 띠의 수와 같은 키 (피드백을 남기거나 고치면, 저절로 등록된 뒤에도 띠가 다시 받는다)
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState(), refetchOnMount: 'always' })
  const unpublished = useQuery({ queryKey: FEEDBACK_UNPUBLISHED, queryFn: () => records.feedbackUnpublished(), refetchOnMount: 'always' })
  const files = unpublished.data?.files ?? NO_FILES
  /** 올릴 피드백 항목 수 (파일 수가 아니다: 답 여럿도 reviews.yaml 한 파일) */
  const count = unpublished.data ? unpublished.data.count ?? unpublished.data.files.length : 0
  const [busy, setBusy] = useState(false)
  const publishable = !!state.data?.publishable
  const delay = state.data?.delay ?? null
  const auto = { on: !!state.data?.autoPublish && delay !== null, error: state.data?.lastAutoPublish?.error ?? null }
  // 자동 등록이 실패하면 한 번 알린다(같은 까닭은 다시 띄우지 않음). 닫을 때까지 남고 「다시 등록」
  const shownError = useRef<string | null>(null)
  useEffect(() => {
    if (!auto.error || files.length === 0 || shownError.current === auto.error) return
    shownError.current = auto.error
    flash(`${t('자동으로 등록하지 못했습니다', 'Automatic registration failed')}: ${auto.error}`, { label: t('다시 등록', 'Register again'), run: () => void publish() }, { error: true })
  })

  const publish = async () => {
    setBusy(true)
    // 결과는 화면 아래 알림으로 (11/20 시안 2절: 툴바에 글이 끼면 배치가 밀린다). 실패는 닫을 때까지 남기고 「다시 등록」
    try { flash((await records.publishFeedback()).message) } catch (e) { flash(e instanceof Error ? e.message : String(e), { label: t('다시 등록', 'Register again'), run: () => void publish() }, { error: true }) } finally {
      setBusy(false); void client.invalidateQueries({ queryKey: qk.feedback })
    }
  }

  return (
    <>
      {publishable && (
        <button className={`btn${files.length > 0 ? ' primary' : ''}`} data-ui="GitHub에 올리기" disabled={busy || files.length === 0} style={{ marginRight: 'var(--sp-2)' }} onClick={() => void publish()}
          title={files.length > 0 ? `${auto.on ? t(`남긴 뒤 ${syncEveryLabel(delay ?? 30)} 지나면 자동으로 등록됩니다. 지금 바로 등록하려면 누르세요.\n`, `Feedback is registered automatically ${syncEveryLabel(delay ?? 30, false)} after you leave it. Click to register now.\n`) : ''}${t('아직 GitHub에 없는 피드백만 GitHub에 올려 등록합니다. 다른 파일은 올리지 않습니다', 'Pushes only feedback not yet on GitHub. No other files are pushed')}\n\n${files.join('\n')}` : t('남긴 피드백이 모두 GitHub에 등록되어 있습니다', 'All feedback is registered on GitHub')}>
          {busy ? t('등록 중…', 'Registering…') : files.length > 0 ? `${t('피드백 등록', 'Register feedback')} · ${count}` : t('모두 등록함', 'All registered')}
        </button>
      )}
    </>
  )
}
