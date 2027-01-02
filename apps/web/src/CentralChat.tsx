// 중앙 대화 (11/16 사용자 결정 "중앙 에이전트", 시안 https://claude.ai/artifact/9x2Bud4dVQyYkS6RhdnbAG §2):
// 대화 목록 맨 위에 고정한 「중앙」 줄, 처음 말하는 화면, 중앙 오른쪽 칸의 작업 현황. 하위 대화는 보통 대화와 같은 화면으로 연다
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, type ChatMessageBody, type ChatRow } from './api'
import { Composer } from './ChatComposer'
import { useCentralStart } from './AgentPick'
import { ChatLineDot, ChatLineMark, useChat, useChatList } from './AgentChatParts'
import { t } from './i18n'
import { screenLine } from './screenView'
import { qk } from './queries'
import { go } from './router'
import { useDismiss } from './useDismiss'
import { needCount, useNotices } from './NoticeBell'
import { usePhone } from './phoneLayout'
import { Sheet } from './phone/Sheet'
import { Button, TextButton } from './parts/Button'
import { BoardError, boardShown, dockCards, hasTurn, RelatedSection, turnCount, useBoard } from './WorkBoard'
import { WorkSection } from './WorkNote'
import { SideRow } from './parts/SideRow'

/** 중앙 대화가 아직 없을 때 여는 화면의 주소 id (#/agent/central) */
export const CENTRAL_PAGE = 'central'
/** 그 화면의 입력란 이름: 첨부를 보낼 때(sendToChat)도 쓴다 */
export const CENTRAL_START = 'new:central'

/** 지금 여는 중앙 대화의 id */
export const useCentralId = () => useChatList().data?.chats.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)?.id

/**
 * 대화 목록 맨 위의 「중앙」 줄 (11/21 피드백, 시안 central-line-right 안 C):
 * 이름 오른쪽에 주황 글로 「결정 n · 멈춤 n」(0인 쪽은 숨김, 둘 다 0이면 비움). 설명글은 툴팁에 (12/29)
 */
export function CentralLine({ row, on, onOpen }: { row?: ChatRow; on: boolean; onOpen?(id: string): void }) {
  const { counts } = useBoard(row?.id)
  const need = row ? [
    counts.turn > 0 && t(`결정 ${counts.turn}`, `${counts.turn} to decide`),
    counts.stopped > 0 && t(`멈춤 ${counts.stopped}`, `${counts.stopped} stopped`),
  ].filter(Boolean).join(' · ') : ''
  return (
    <SideRow on={on} data-ui="중앙 대화 줄" title={t('질문 · 앱 수정 · 프로젝트 작성을 한곳에서', 'Questions, app fixes and project writing in one place')}
      // 앱 아이콘 표지, 상태 점은 그 모서리 (12/2 안 b). 내 차례(묻고 기다림 · 끝났는데 열어 보지 않음)는 다른 대화 줄과 같은 점 (11/26)
      mark={<ChatLineMark rid={CENTRAL_RID} dot={row && <ChatLineDot c={row} />} />}
      label={!row && onOpen ? <>{t('중앙', 'Central')} <span className="muted">· {t('아래 입력란에 말하면 열립니다', 'type below to start')}</span></> : t('중앙', 'Central')}
      onClick={() => (onOpen ? row && onOpen(row.id) : go({ page: 'agent', id: row?.id ?? CENTRAL_PAGE }))}>
      {need && <span className="ac-central-need" title={t('결정: 내 답을 기다림 · 멈춤: 오류 · 멈춤 · 차례 끝남 · 정체', 'To decide: waits for your answer · Stopped: error, stopped, turn ended or stalled')}>{need}</span>}
    </SideRow>
  )
}

/**
 * 중앙 대화가 없을 때: 첫 말을 보내면 중앙을 열고 그 대화로 간다.
 * 입력란은 새 대화와 같은 상자 (11/20 피드백 "새 대화창의 디자인을 통일"): ＋ 붙이기 · 모델 · 생각 · 계정은 상자 안 아래 줄, 둥근 보내기.
 * 중앙은 파일을 고치지 않아 맡기는 정도는 고르지 않는다. 그림은 연 뒤의 입력란에서 붙인다
 */
export function CentralStart() {
  const client = useQueryClient()
  // 모델 · 노력 · 계정: 입력란에서 바꾼 칸만 보내고(12/1 검토), 나머지는 서버가 대화 기본 설정의 값으로 정한다 (사이드바 입력란 AgentSide.tsx와 같음)
  const start = useCentralStart()
  const submit = async (m: ChatMessageBody) => {
    if (m.images?.length) throw new Error(t('중앙의 첫 말에는 그림을 붙일 수 없습니다. 연 뒤에 붙이세요', 'Images can be attached after Central opens'))
    const c = await agentChatsApi.talk(m.text, screenLine(), start.body, m.attach)
    client.setQueryData(qk.agentChat(c.id), c)
    void client.invalidateQueries({ queryKey: qk.agentChatLists })
    go({ page: 'agent', id: c.id })
    return true
  }
  return (
    <div className="scroll"><div className="page-body ac-start" data-ui="중앙 시작">
      <h1 className="ac-h">{t('중앙', 'Central')}</h1>
      <div className="ac-new">
        <Composer rid={CENTRAL_RID} keep={CENTRAL_START} agentFixed noTrust autoFocus
          settings={start.settings} onSettings={start.onSettings}
          onSubmit={submit} placeholder={t('무엇이든 먼저 말하세요. 질문에는 바로 답하고, 앱 고치기 · 프로젝트 작성 · 피드백 처리는 하위 대화에 맡깁니다', 'Say anything first. Questions get answered here; app fixes, project writing and feedback go to sub-conversations')} />
      </div>
    </div></div>
  )
}

/** 대화 목록을 받지 못했으면 그 까닭 한 줄 (11/26, 에이전트 패널 둘): 전에는 빈 목록으로 보여 대화가 없는 것과 구별되지 않았다 */
export function ChatListError({ rid }: { rid?: string }) {
  const q = useQuery({ queryKey: qk.agentChatList(rid), queryFn: () => agentChatsApi.list(rid) })
  const text = q.error && !q.data ? t(`대화 목록을 불러오지 못했습니다: ${q.error.message}`, `Could not load conversations: ${q.error.message}`) : q.data?.failed !== undefined ? archiveErrorText(q.data.failed) : null
  return text && <p className="ac-place error-text" data-ui="대화 목록 오류">{text}</p>
}
/** 보관한 대화만 받지 못했을 때의 말 (chatArchive.ts의 failed). 앱이 스스로 다시 받는다 */
export const archiveErrorText = (why: string) => t(`보관한 대화를 불러오지 못했습니다: ${why}`, `Could not load archived conversations: ${why}`)

/**
 * 중앙의 작업 현황 (11/19 피드백 "뭐가 남아있고, 뭐가 정체되어 있는지", 12/23 명세 127): 작업 목록(WorkNote.tsx): 답할 것이 맨 위이고 맡긴 일도 여기에 있다.
 * 줄은 서버가 대화를 바꿀 때마다(차례 끝 · 허락 · CI · 합침 · 사용자 고름) 바로 바뀐다.
 * titled=false: 오른쪽 사이드바 머리줄이 이미 「작업 현황」이라 제목을 뺀다 (11/29)
 * grouped: 폰의 시트에서는 세로선 대신 묶음 이름과 상자로 나눈다 (2027-01-02)
 */
export function CentralBoard({ onPick, titled = true, grouped }: { onPick?(): void; titled?: boolean; grouped?: boolean }) {
  const id = useCentralId(), chat = useChat(id ?? '', !!id).data
  const { rows, board, now, error } = useBoard(id)
  // 「앱 전체 n ›」 (2027-01-01 시안 A): 배지는 중앙이 맡긴 일만 세므로, 그 밖까지 모은 「내 차례」 화면으로 가는 길. 수는 알림 종과 같다
  const app = needCount(useNotices().notices)
  if (!chat) return null
  return <div className="cb-board" data-ui="작업 현황">
    {titled && <h3 className="cb-head">{t('작업 현황', 'Work status')}</h3>}
    <WorkSection chat={chat.id} board={board} who="central" cards={dockCards(chat.items)} need={turnCount(chat, rows)} app={app} now={now} onPick={onPick} grouped={grouped} />
    <RelatedSection board={board} now={now} onPick={onPick} />
    {error ? <BoardError error={error} />
      : !hasTurn(chat) && !boardShown(board, now) && <span className="muted ac-hint">{t('아직 작업이 없습니다. 중앙에게 말하면 작업이 여기에 한 줄씩 보입니다', 'No work yet. Ask Central and each piece of work shows here as a row')}</span>}
  </div>
}

/** 중앙 대화 머리의 「작업 현황 n 남음」: 오른쪽 칸이 닫혔거나 좁은 화면(900px 아래, 칸이 숨음)에서 팝오버로 */
export function CentralBoardButton({ narrowOnly }: { narrowOnly: boolean }) {
  const { counts } = useBoard(useCentralId())
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  // 줄 아래 허락 카드의 「아니요」 할 말을 적는 중이면 바깥을 눌러도 · Esc에도 닫지 않는다 (12/1 검토: 닫히면 적던 글이 사라졌다). 버튼을 다시 누르면 닫힌다
  const typing = () => [...(box.current?.querySelectorAll('.cb-ask textarea') ?? [])].some((el) => el instanceof HTMLTextAreaElement && el.value.trim() !== '')
  const phone = usePhone()
  useDismiss(open && !phone, box, () => { if (!typing()) setOpen(false) })
  // 폰은 아래에서 올라오는 시트로 (2027-01-02 사용자 승인 시안 phone-v2): 좁은 팝오버는 왼쪽이 화면 밖으로 나갔다. 버튼은 머리줄에 있고, 수는 내 차례만
  if (phone) return <>
    <TextButton strong className="ph-bar-work" data-ui="작업 현황 버튼" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      {t('작업 현황', 'Work status')}{counts.turn > 0 && <span className="rail-count" aria-label={t(`내 차례 ${counts.turn}`, `Your turn: ${counts.turn}`)}>{counts.turn}</span>}
    </TextButton>
    {open && <Sheet ui="작업 현황 시트" head={t('작업 현황', 'Work status')} held={typing} onClose={() => setOpen(false)}><span className="cb-sheet" ref={box}><CentralBoard titled={false} grouped onPick={() => setOpen(false)} /></span></Sheet>}
  </>
  return (
    <span className={`cb-pop-wrap${narrowOnly ? ' narrow-only' : ''}`} ref={box}>
      <Button sm on={open} data-ui="작업 현황 버튼" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('작업 현황', 'Work status')}{counts.left > 0 && <span className={counts.turn ? 'ac-central-turn' : 'muted'}>{t(` ${counts.left} 남음`, ` ${counts.left} left`)}</span>}
      </Button>
      {open && <div className="cb-pop" data-ui="작업 현황 팝오버"><CentralBoard onPick={() => setOpen(false)} /></div>}
    </span>
  )
}
