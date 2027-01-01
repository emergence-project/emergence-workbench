/**
 * 오른쪽 사이드바 작업 현황의 두 절 (12/23 피드백, 명세 127):
 * 내 차례(사용자를 기다리는 것만, 없으면 숨김)와 관련 대화(12/27: 답이 아직 오가지 않은 부탁과, 맡은 작업이 없는 직접 연 대화만. 없으면 숨김). 중앙 · 프로젝트의 주 대화 · 보통 대화가 같이 쓴다.
 * 맡긴 대화는 「작업 목록」(WorkNote.tsx)에 작업으로 보인다. 줄은 centralBoard.ts · workLines.ts가 정하고, 내용은 서버가 대화에 이미 있는 글에서 고른다(모델을 부르지 않는다).
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, type Chat, type ChatBoard, type ChatItem } from './api'
import { dockPending } from './AgentAskDock'
import { ChatLineMark, useProjects } from './AgentChatParts'
import { ASK_FOCUS } from './AgentAskFrame'
import { BoardAsk } from './CentralBoardAsk'
import { boardCounts, boardKey, boardRows, type BoardRow } from './centralBoard'
import { relativeTime } from './format'
import { t } from './i18n'
import { TextButton } from './parts/Button'
import { go } from './router'
import { relatedLines, workLines, type Who } from './workLines'
import { workShown } from './workNoteRows'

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
  return { rows, counts: boardCounts(rows), board: q.data, now, error: q.data ? undefined : q.error?.message }
}

/** 이 대화의 역할 */
export const whoOf = (chat: Pick<Chat, 'rid' | 'main'>): Who => (chat.rid === CENTRAL_RID ? 'central' : chat.main ? 'main' : 'chat')
/** 작업 현황에 보일 줄이 있는가 (작업 목록 · 관련 대화) */
export const boardShown = (b: ChatBoard | undefined, now?: number): boolean => !!b && (workShown(b.work) || workLines(b, { who: 'chat', now }).length > 0 || relatedLines(b, now).length > 0)

/** Ids of the cards the user answers above the input: the same test as the dock itself (AgentAskDock.tsx dockPending) */
const dockCards = (items: readonly ChatItem[]) => items.flatMap((x) => (dockPending(x) ? [x.id] : []))
export const hasTurn = (chat: Chat) => dockCards(chat.items).length > 0
/** 그 카드로 간다 */
const toDock = (id: string) => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: id }))

/** 내 차례의 줄 하나. 맨 앞은 대화 목록과 같은 대상 표지와 모서리 점(12/26). 누르면 그 대화로 간다 */
function TurnRow({ r, chat, onPick }: { r: BoardRow; chat: string; onPick?(): void }) {
  const projects = useProjects(), show = () => { if (r.id) go({ page: 'agent', id: r.id }); onPick?.() }
  return (
    <div className="cb-item" data-ui="작업 현황 줄" data-ui-item={r.title}>
      <div className="cb-row">
        <ChatLineMark rid={r.rid} projects={projects} dot={<span className={`cb-mark ${r.mark}`} role="img" aria-label={r.stage} />} />
        <button className="cb-title" data-ui="작업 현황 줄 열기" title={[r.title, r.brief].filter(Boolean).join('\n')} onClick={show}>{r.title}</button>
        <span className="cb-stage turn">{r.ask ? r.stage : <TextButton inherit onClick={show}>{r.stage}</TextButton>}</span>
        {r.brief ? <span className="cb-brief">{r.brief}</span> : r.now && !r.ask && <span className="cb-now">{r.now}</span>}
      </div>
      {/* 허락을 기다리는 줄 (12/1): 줄 아래에 그 대화의 허락 카드를 펼쳐 여기서 바로 답한다 */}
      {r.id && r.ask && <BoardAsk chat={r.id} ask={r.ask} board={chat} />}
    </div>
  )
}

/** 「내 차례」의 줄 수: 이 대화 자신의 답할 카드 한 줄 + 맡긴 대화 중 사용자를 기다리는 줄. 패널의 배지와 오른쪽 레일 단추의 수(AgentChatInfo.tsx)가 같이 쓴다 */
export const turnCount = (chat: Chat, rows: readonly BoardRow[]): number => boardCounts(rows).turn + (hasTurn(chat) ? 1 : 0)

/** 내 차례: 이 대화가 답을 기다리는 카드 한 줄과, 맡긴 대화 중 사용자를 기다리는 줄. 배지는 줄 수 */
export function TurnSection({ chat, rows, all, onPick }: { chat: Chat; rows: BoardRow[]; /** 제목 줄 오른쪽: 중앙의 「앱 전체 n ›」 (CentralChat.tsx) */ all?: ReactNode; onPick?(): void }) {
  const mine = dockCards(chat.items), turn = rows.filter((r) => r.group === 'turn')
  const n = turnCount(chat, rows)
  if (!n) return null
  const own = mine[0]
  return (
    <section className="cb-sec" data-ui="작업 현황 내 차례">
      <h3>{t('내 차례', 'Your turn')} <span className="rail-count">{n}</span>{all}</h3>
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
      {turn.map((r) => <TurnRow key={r.key} r={r} chat={chat.id} onPick={onPick} />)}
    </section>
  )
}

/** 관련 대화 (12/27): 줄을 누르면 그 대화로 간다. 부탁의 답이 오가면 그 줄은 사라진다 */
export function RelatedSection({ board, now, onPick }: { board: ChatBoard | undefined; now?: number; onPick?(): void }) {
  const projects = useProjects(), rows = board ? relatedLines(board, now) : []
  if (!rows.length) return null
  return (
    <section className="cb-sec" data-ui="작업 현황 관련 대화">
      <h3>{t('관련 대화', 'Related conversations')} <span className="muted">{rows.length}</span></h3>
      {rows.map((r) => (
        <div key={r.key} className="cb-item" data-ui="작업 현황 관련 대화 줄" data-ui-item={r.title}>
          <div className="cb-row">
            <ChatLineMark rid={r.rid} projects={projects} dot={<span className={`cb-mark ${r.mark}`} role="img" aria-label={r.stage} />} />
            <button className="cb-title" data-ui="작업 현황 줄 열기" title={r.title} onClick={() => { go({ page: 'agent', id: r.id }); onPick?.() }}>{r.title}</button>
            <span className="cb-stage">{r.stage} · {relativeTime(Date.parse(r.at), now)}</span>
            <span className="cb-now">{r.now}</span>
          </div>
        </div>
      ))}
    </section>
  )
}

/** 작업 현황을 받지 못한 까닭 */
export const BoardError = ({ error }: { error: string }) => <span className="ac-hint error-text" data-ui="작업 현황 오류">{t(`작업 현황을 불러오지 못했습니다: ${error}`, `Could not load the work status: ${error}`)}</span>
