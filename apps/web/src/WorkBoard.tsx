/**
 * 오른쪽 사이드바 작업 현황의 두 절 (12/23 피드백, 명세 127, 시안 work-status-15):
 * 내 차례(사용자를 기다리는 것만, 없으면 숨김)와 관리하는 대화(이 대화가 연 대화마다 요청 · 단계 · 지금). 중앙 · 프로젝트의 주 대화 · 보통 대화가 같이 쓴다.
 * 줄은 centralBoard.ts가 정하고, 내용은 서버가 대화에 이미 있는 글에서 고른다(모델을 부르지 않는다).
 */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentChatsApi, type Chat, type ChatItem } from './api'
import { dockPending } from './AgentAskDock'
import { useChatList } from './AgentChatParts'
import { ASK_FOCUS } from './AgentAskFrame'
import { BoardAsk } from './CentralBoardAsk'
import { kidsShown, boardCounts, boardKey, boardRows, rowAttach, STALL_MIN, type BoardRow } from './centralBoard'
import { sendToChat } from './ChatChips'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { go } from './router'
import { SpecLink } from './specLink'

/** 시각 · 정체를 1분마다 다시 센다 */
function useMinute() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(h) }, [])
  return now
}

export function useBoard(id: string | undefined) {
  const q = useQuery({ queryKey: boardKey(id ?? ''), queryFn: () => agentChatsApi.board(id ?? ''), enabled: !!id })
  const now = useMinute()
  const rows = q.data ? boardRows(q.data, now) : []
  // 받지 못했으면 그 까닭 (11/26): 일이 없는 것과 구별한다
  return { rows, counts: boardCounts(rows), work: q.data?.work, error: q.data ? undefined : q.error?.message }
}

/** Ids of the cards the user answers above the input: the same test as the dock itself (AgentAskDock.tsx dockPending) */
const dockCards = (items: readonly ChatItem[]) => items.flatMap((x) => (dockPending(x) ? [x.id] : []))
export const hasTurn = (chat: Chat) => dockCards(chat.items).length > 0
/** 그 카드로 간다 */
const toDock = (id: string) => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: id }))

/** 줄의 링크: 옅은 글로 오른쪽에. 대화 열기가 맨 오른쪽 */
function RowLinks({ r, pick, onPick }: { r: BoardRow; pick(to: () => void): () => void; onPick?(): void }) {
  const spec = useChatList().data?.chats.find((c) => c.id === r.id)?.spec
  if (!r.id) return null
  return (
    <span className="cb-links" data-ui="작업 현황 줄 링크">
      {spec && <SpecLink path={spec} onPick={onPick} />}
      {r.pr && <TextButton sm muted data-ui="대화 PR" href={r.pr.url} target="_blank" rel="noreferrer">PR #{r.pr.number} ›</TextButton>}
      {r.feedback && <TextButton sm muted data-ui="작업 현황 피드백 보고서" onClick={pick(() => go({ page: 'feedback', key: r.feedback! }))}>{t('피드백 보고서 ›', 'Feedback report ›')}</TextButton>}
      {r.task && <TextButton sm muted data-ui="작업 현황 작업 노트" onClick={pick(() => go({ page: 'task', rid: r.task!.rid, task: r.task!.id }))}>{t('작업 노트 ›', 'Task note ›')}</TextButton>}
      <TextButton sm strong data-ui="작업 현황 대화 열기" onClick={pick(() => go({ page: 'agent', id: r.id! }))}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton>
    </span>
  )
}

/** 줄 하나. 내 차례의 줄은 누르면 그 대화로 가고, 관리하는 대화의 줄은 누르면 링크를 펼친다 */
function Row({ r, chat, onPick }: { r: BoardRow; chat: string; onPick?(): void }) {
  const [open, setOpen] = useState(false)
  const pick = (to: () => void) => () => { to(); onPick?.() }
  const turn = r.group === 'turn'
  const show = pick(() => go({ page: 'agent', id: r.id! }))
  // 물어보기: 그 일을 맡은 대화의 입력란에 붙인다. 아직 대화가 없으면 이 대화의 입력란에. 보내지는 않는다
  const ask = pick(() => { const to = r.id ?? chat; if (r.id) go({ page: 'agent', id: r.id }); sendToChat(to, rowAttach(r)) })
  const time = r.at && !turn ? ` · ${relativeTime(Date.parse(r.at))}` : ''
  return (
    <div className="cb-item" data-ui="작업 현황 줄" data-ui-item={r.title}>
      <div className="cb-row">
        <span className={`cb-mark ${r.mark}`} role="img" aria-label={r.stage} />
        {r.id
          ? <button className="cb-title" data-ui="작업 현황 줄 열기" title={[r.title, r.brief].filter(Boolean).join('\n')} {...(!turn && { 'aria-expanded': open })} onClick={turn ? show : () => setOpen(!open)}>{r.title}</button>
          : <span className="cb-title" title={r.title}>{r.title}</span>}
        {turn && !r.ask
          ? <span className="cb-stage turn"><TextButton inherit onClick={show}>{r.stage}</TextButton></span>
          : <span className={turn ? 'cb-stage turn' : 'cb-stage'} title={r.stalled === undefined ? undefined : t(`${r.stalled}분 동안 움직임이 없습니다 (진행 중 ${STALL_MIN.run}분 · 검사 ${STALL_MIN.ci}분 · 합칠 준비 ${STALL_MIN.ready}분이 넘으면 정체)`, `No progress for ${r.stalled} min (stalled after ${STALL_MIN.run} min working, ${STALL_MIN.ci} min in checks, ${STALL_MIN.ready} min ready to merge)`)}>{r.stage}{time}</span>}
        <IconButton sm muted className="cb-ask-btn tip-end" data-ui="작업 현황 물어보기" data-tip={t('이 작업에 대해 물어보기', 'Ask about this task')} aria-label={t(`물어보기: ${r.title}`, `Ask about ${r.title}`)} onClick={ask}>{Icon.spark}</IconButton>
        {/* 관리하는 대화의 줄은 지금 하는 일 한 줄만, 요청은 펼친 줄에 (12/25) */}
        {r.brief && (r.group !== 'kids' || open || !r.now) && <span className="cb-brief">{r.brief}</span>}
        {r.now && !(turn && (r.ask || r.brief)) && <span className="cb-now">{r.now}</span>}
        {r.noReport && <span className="cb-now"><Tag title={t('보고 없이 끝나 앱이 한 번 다시 부탁했지만 이번에도 보고가 없습니다', 'It ended without a report; the app asked once more and still got none')}>{t('보고 없음', 'No report')}</Tag></span>}
        {open && <RowLinks r={r} pick={pick} onPick={onPick} />}
      </div>
      {/* 허락을 기다리는 줄 (12/1): 줄 아래에 그 대화의 허락 카드를 펼쳐 여기서 바로 답한다 */}
      {r.id && r.ask && <BoardAsk chat={r.id} ask={r.ask} board={chat} />}
    </div>
  )
}

/** 내 차례: 이 대화가 답을 기다리는 카드 한 줄과, 관리하는 대화 중 사용자를 기다리는 줄. 배지는 줄 수 */
export function TurnSection({ chat, rows, onPick }: { chat: Chat; rows: BoardRow[]; onPick?(): void }) {
  const mine = dockCards(chat.items), turn = rows.filter((r) => r.group === 'turn')
  const n = turn.length + (mine.length ? 1 : 0)
  if (!n) return null
  const own = mine[0]
  return (
    <section className="cb-sec" data-ui="작업 현황 내 차례">
      <h3>{t('내 차례', 'Your turn')} <span className="rail-count">{n}</span></h3>
      {own && (
        <div className="cb-item" data-ui="작업 현황 답할 카드">
          <div className="cb-row">
            <span className="cb-mark user" role="img" aria-label={t('내 차례', 'Your turn')} />
            <button className="cb-title" onClick={() => { toDock(own); onPick?.() }}>{t(`답할 카드 ${mine.length}개`, `${mine.length} card${mine.length > 1 ? 's' : ''} to answer`)}</button>
            <span className="cb-stage turn"><TextButton inherit onClick={() => { toDock(own); onPick?.() }}>{t('답하기 ↓', 'Answer ↓')}</TextButton></span>
            <span className="cb-brief">{t('입력란 위에 있습니다.', 'Above the input.')}</span>
          </div>
        </div>
      )}
      {turn.map((r) => <Row key={r.key} r={r} chat={chat.id} onPick={onPick} />)}
    </section>
  )
}

/** 관리하는 대화: 멈춤 → 진행 중 → 검사 중 → 시작 전, 오늘 끝난 것은 접어 맨 아래. 없으면 숨긴다 */
export function KidsSection({ chat, rows, onPick }: { chat: string; rows: BoardRow[]; onPick?(): void }) {
  const [more, setMore] = useState(false), [all, setAll] = useState(false)
  const kids = rows.filter((r) => r.group === 'kids'), done = rows.filter((r) => r.group === 'done')
  if (!kids.length && !done.length) return null
  const few = kidsShown(kids), rest = kids.length - few.length
  return (
    <section className="cb-sec" data-ui="작업 현황 관리하는 대화">
      <h3>{t('관리하는 대화', 'Managed conversations')} <span className="muted">{kids.length}</span></h3>
      {(all ? kids : few).map((r) => <Row key={r.key} r={r} chat={chat} onPick={onPick} />)}
      {rest > 0 && <TextButton sm muted className="cb-more" data-ui="작업 현황 나머지 대화" aria-expanded={all} onClick={() => setAll(!all)}>{t(`나머지 ${rest}개`, `${rest} more`)} {all ? '⌄' : '›'}</TextButton>}
      {done.length > 0 && <TextButton sm muted className="cb-more" data-ui="작업 현황 오늘 완료" aria-expanded={more} onClick={() => setMore(!more)}>{t(`오늘 완료 ${done.length}`, `Done today ${done.length}`)} {more ? '⌄' : '›'}</TextButton>}
      {more && done.map((r) => <Row key={r.key} r={r} chat={chat} onPick={onPick} />)}
    </section>
  )
}

/** 작업 현황을 받지 못한 까닭 */
export const BoardError = ({ error }: { error: string }) => <span className="ac-hint error-text" data-ui="작업 현황 오류">{t(`작업 현황을 불러오지 못했습니다: ${error}`, `Could not load the work status: ${error}`)}</span>
