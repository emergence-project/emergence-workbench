// 중앙 대화 (11/16 사용자 결정 "중앙 에이전트", 시안 https://claude.ai/artifact/9x2Bud4dVQyYkS6RhdnbAG §2):
// 대화 목록 맨 위에 고정한 「중앙」 줄, 처음 말하는 화면, 중앙 오른쪽 칸의 작업 현황. 하위 대화는 보통 대화와 같은 화면으로 연다
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { kindStart } from '@rw/core'
import { agentChatsApi, CENTRAL_RID, CLAUDE_START_MODEL, type ChatEffort, type ChatMessageBody, type ChatRow } from './api'
import { Composer } from './ChatComposer'
import { useNewChatAccount, useStartKinds } from './AgentPick'
import { ChatLineDot, ChatLineMark, useChat, useChatList } from './AgentChatParts'
import { t } from './i18n'
import { screenLine } from './screenView'
import { qk } from './queries'
import { go } from './router'
import { useDismiss } from './useDismiss'
import { Button } from './parts/Button'
import { BoardError, boardShown, hasTurn, RelatedSection, TurnSection, useBoard } from './WorkBoard'
import { WorkSection } from './WorkNote'

/** 중앙 대화가 아직 없을 때 여는 화면의 주소 id (#/agent/central) */
export const CENTRAL_PAGE = 'central'

/** 지금 여는 중앙 대화의 id */
const useCentralId = () => useChatList().data?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)?.id

/**
 * 대화 목록 맨 위의 「중앙」 줄 (11/21 피드백, 시안 central-line-right 안 C):
 * 이름 줄 오른쪽에 주황 글로 「결정 n · 멈춤 n」(0인 쪽은 숨김, 둘 다 0이면 비움), 아래 줄은 늘 설명글
 */
export function CentralLine({ row, on, onOpen }: { row?: ChatRow; on: boolean; onOpen?(id: string): void }) {
  const { counts } = useBoard(row?.id)
  const need = row ? [
    counts.turn > 0 && t(`결정 ${counts.turn}`, `${counts.turn} to decide`),
    counts.stopped > 0 && t(`멈춤 ${counts.stopped}`, `${counts.stopped} stopped`),
  ].filter(Boolean).join(' · ') : ''
  return (
    <button className={`nav ac-line ac-central${on ? ' on' : ''}`} data-ui="중앙 대화 줄" onClick={() => (onOpen ? row && onOpen(row.id) : go({ page: 'agent', id: row?.id ?? CENTRAL_PAGE }))}>
      <span className="ac-line-top">
        {/* 앱 아이콘 표지, 상태 점은 그 모서리 (12/2 안 b). 내 차례(묻고 기다림 · 끝났는데 열어 보지 않음)는 다른 대화 줄과 같은 점 (11/26) */}
        <ChatLineMark rid={CENTRAL_RID} dot={row && <ChatLineDot c={row} />} /><span className="label">{t('중앙', 'Central')}</span>
        {need && <span className="ac-central-need" title={t('결정: 내 답을 기다림 · 멈춤: 오류 · 멈춤 · 차례 끝남 · 정체', 'To decide: waits for your answer · Stopped: error, stopped, turn ended or stalled')}>{need}</span>}
      </span>
      <span className="ac-line-meta">
        {!row && onOpen ? t('아래 입력란에 말하면 중앙이 열립니다', 'Type below to start the central conversation') : t('질문 · 앱 고치기 · 프로젝트 작성을 한곳에서', 'Questions, app fixes and project writing in one place')}
      </span>
    </button>
  )
}

/**
 * 중앙 대화가 없을 때: 첫 말을 보내면 중앙을 열고 그 대화로 간다.
 * 입력란은 새 대화와 같은 상자 (11/20 피드백 "새 대화창의 디자인을 통일"): ＋ 붙이기 · 모델 · 생각 · 계정은 상자 안 아래 줄, 둥근 보내기.
 * 중앙은 파일을 고치지 않아 맡기는 정도는 고르지 않는다. 그림은 연 뒤의 입력란에서 붙인다
 */
export function CentralStart() {
  const client = useQueryClient()
  // 모델 · 노력: 입력란에서 바꾼 칸만 보내고(12/1 검토), 나머지는 서버가 대화 기본 설정의 값으로 정한다 (사이드바 입력란 AgentSide.tsx와 같음)
  const [start, setStart] = useState<{ model?: string; effort?: ChatEffort }>({})
  const kinds = useStartKinds(), shown = kinds ? kindStart(kinds, 'central', 'claude-code') : undefined
  // 계정: 고르지 않으면 중앙의 계정(설정 › 중앙이 쓸 계정)을 따르고, 고른 것만 보낸다 (12/1: 전에는 고르지 않으면 「이 컴퓨터」로 보였다)
  const acc = useNewChatAccount('claude', 'central', (s) => setStart((o) => ({ ...o, ...(s.model && { model: s.model }), ...(s.effort && { effort: s.effort }) })))
  const submit = async (m: ChatMessageBody) => {
    if (m.images?.length) throw new Error(t('중앙의 첫 말에는 그림을 붙일 수 없습니다. 연 뒤에 붙이세요', 'Images can be attached after Central opens'))
    const c = await agentChatsApi.talk(m.text, screenLine(), { ...start, ...(acc.picked && { account: acc.picked }) }, m.attach)
    client.setQueryData(qk.agentChat(c.id), c)
    void client.invalidateQueries({ queryKey: qk.agentChatLists })
    go({ page: 'agent', id: c.id })
    return true
  }
  return (
    <div className="scroll"><div className="page-body ac-start" data-ui="중앙 시작">
      <h1 className="ac-h">{t('중앙', 'Central')}</h1>
      <div className="ac-new">
        <Composer rid={CENTRAL_RID} keep="new:central" agentFixed noTrust autoFocus
          settings={{ trust: 'read', agent: 'claude', model: start.model ?? shown?.model ?? CLAUDE_START_MODEL, effort: start.effort ?? shown?.effort ?? 'medium', ...acc.shown }}
          onSettings={acc.onSettings}
          onSubmit={submit} placeholder={t('무엇이든 먼저 말하세요. 질문에는 바로 답하고, 앱 고치기 · 프로젝트 작성 · 피드백 처리는 하위 대화에 맡깁니다', 'Say anything first. Questions get answered here; app fixes, project writing and feedback go to sub-conversations')} />
      </div>
    </div></div>
  )
}

/** 대화 목록을 받지 못했으면 그 까닭 한 줄 (11/26, 에이전트 패널 둘): 전에는 빈 목록으로 보여 대화가 없는 것과 구별되지 않았다 */
export function ChatListError({ rid }: { rid?: string }) {
  const q = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) })
  return q.error && !q.data ? <p className="ac-place error-text" data-ui="대화 목록 오류">{t(`대화 목록을 불러오지 못했습니다: ${q.error.message}`, `Could not load conversations: ${q.error.message}`)}</p> : null
}

/**
 * 중앙의 작업 현황 (11/19 피드백 "뭐가 남아있고, 뭐가 정체되어 있는지", 12/23 명세 127): 내 차례(WorkBoard.tsx) → 작업 목록(WorkNote.tsx, 맡긴 일도 여기에).
 * 줄은 서버가 대화를 바꿀 때마다(차례 끝 · 허락 · CI · 합침 · 사용자 고름) 바로 바뀐다.
 * titled=false: 오른쪽 사이드바 머리줄이 이미 「작업 현황」이라 제목을 뺀다 (11/29)
 */
export function CentralBoard({ onPick, titled = true }: { onPick?(): void; titled?: boolean }) {
  const id = useCentralId(), chat = useChat(id ?? '', !!id).data
  const { rows, board, now, error } = useBoard(id)
  if (!chat) return null
  return <div className="cb-board" data-ui="작업 현황">
    {titled && <h3 className="cb-head">{t('작업 현황', 'Work status')}</h3>}
    <TurnSection chat={chat} rows={rows} onPick={onPick} />
    <WorkSection chat={chat.id} board={board} who="central" turn={hasTurn(chat)} now={now} onPick={onPick} />
    <RelatedSection board={board} now={now} onPick={onPick} />
    {error ? <BoardError error={error} />
      : !boardShown(board, now) && <span className="muted ac-hint">{t('아직 작업이 없습니다. 중앙에게 말하면 작업이 여기에 한 줄씩 보입니다', 'No work yet. Ask Central and each piece of work shows here as a row')}</span>}
  </div>
}

/** 중앙 대화 머리의 「작업 현황 n 남음」: 오른쪽 칸이 닫혔거나 좁은 화면(900px 아래, 칸이 숨음)에서 팝오버로 */
export function CentralBoardButton({ narrowOnly }: { narrowOnly: boolean }) {
  const { counts } = useBoard(useCentralId())
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  // 줄 아래 허락 카드의 「아니요」 할 말을 적는 중이면 바깥을 눌러도 · Esc에도 닫지 않는다 (12/1 검토: 닫히면 적던 글이 사라졌다). 버튼을 다시 누르면 닫힌다
  const typing = () => [...(box.current?.querySelectorAll('.cb-ask textarea') ?? [])].some((el) => el instanceof HTMLTextAreaElement && el.value.trim() !== '')
  useDismiss(open, box, () => { if (!typing()) setOpen(false) })
  return (
    <span className={`cb-pop-wrap${narrowOnly ? ' narrow-only' : ''}`} ref={box}>
      <Button sm on={open} data-ui="작업 현황 버튼" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('작업 현황', 'Work status')}{counts.left > 0 && <span className={counts.turn ? 'ac-central-turn' : 'muted'}>{t(` ${counts.left} 남음`, ` ${counts.left} left`)}</span>}
      </Button>
      {open && <div className="cb-pop" data-ui="작업 현황 팝오버"><CentralBoard onPick={() => setOpen(false)} /></div>}
    </span>
  )
}
