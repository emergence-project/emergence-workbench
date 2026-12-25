/** 답할 카드(허락 · 계획 · 시안 · 질문 · 피드백 · 프로젝트 · 보내기)가 함께 쓰는 틀 · 번호 붙은 답 · 답 보내기 (AgentChatItems.tsx에서 나눔: 카드들이 대화 줄을 거꾸로 부르지 않게) */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type AskAnswer, type Chat, type ChatItem, type ChatMode } from './api'
import { useCmdEnter } from './cmdEnter'
import { forgetKept, useKept } from './keptEdit'
import { t } from './i18n'
import { qk } from './queries'
import { errorOf } from './AgentChatParts'
import { ListArea } from './parts/ListArea'
import { cardClass } from './parts/Card'
import { Button } from './parts/Button'

interface Choice { label: string; ui: string; run(): void; /** 왼쪽 자리: 고치는 쪽(수정 · 이유 쓰기) */ left?: boolean; /** 아직 못 누름 (무거운 허락의 문장이 맞기 전) */ disabled?: boolean; /** 지우기 모양(빨강), 번호 키로는 눌리지 않는다: 버튼 한 번으로 허락하는 무거운 카드 (12/25) */ danger?: boolean }

/**
 * 답 단추 줄 (12/15 사용자 결정 「대화 카드 모음」 새 틀): 카드 맨 아래 한 줄, 앱 기본 단추(28px).
 * 왼쪽은 고치는 쪽(「아니요, …」 할 말 · 수정), 오른쪽은 끝내는 쪽이고 맨 오른쪽 주 행동 하나(첫 답)만 검정.
 * 번호 키는 그대로: 1 · 2 · 3이 choices 순서, 마지막이 할 말(say). 번호는 단추 툴팁에.
 * 할 말을 고르면 단추 줄 위에 할 말 칸이 열린다
 */
export function Choices({ choices, say, busy }: { choices: Choice[]; say?: { label: string; placeholder: string; send(note: string): void; /** 적던 말을 둘 이름 (askScope): 다른 화면을 보고 와도 남는다 */ keep: string }; busy: boolean }) {
  const [note, setNote] = useKept(say?.keep ?? 'ask', 'note', '')
  const [saying, setSaying] = useState(!!note)
  const group = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // 입력 중이 아니면 단추 줄에 초점 (번호 키로 바로 답한다). 단추 하나에 두면 그 툴팁이 늘 떠 있어 줄 자체에 둔다
    const a = document.activeElement
    if (!a || a === document.body) group.current?.focus({ preventScroll: true })
  }, [])
  const all: Choice[] = [...choices, ...(say ? [{ label: say.label, ui: '다르게 말하기', run: () => setSaying(true), left: true }] : [])]
  const sayKey = useCmdEnter(() => say?.send(note.trim()))
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (saying || e.metaKey || e.ctrlKey || e.altKey) return
    const n = Number(e.key)
    if (n >= 1 && n <= all.length && !all[n - 1]!.disabled && !all[n - 1]!.danger) { e.preventDefault(); all[n - 1]!.run() }
  }
  const primary = all.findIndex((c) => !c.left)
  const btn = (c: Choice, i: number) => (
    <Button key={`${c.ui}${i}`} primary={i === primary && !c.danger} danger={c.danger} on={saying && c.ui === '다르게 말하기'} data-ui={c.ui} {...(!c.danger && { 'data-tip': String(i + 1) })} disabled={busy || c.disabled} onClick={c.run}>{c.label}</Button>
  )
  return (
    <div ref={group} tabIndex={-1} className="ac-answers" role="group" onKeyDown={onKey}>
      {say && saying && (
        <div className="ac-say-box" onCompositionEnd={sayKey.onCompositionEnd} onKeyDown={(e) => { // 칸 전체에서: 단추로 옮겨 간 뒤에도 (11/19 피드백 09:04). 한글을 친 직후의 ⌘↵는 조합이 끝난 뒤에 보낸다
          if (!sayKey.onKeyDown(e) && !e.nativeEvent.isComposing && e.key === 'Escape') { e.preventDefault(); setSaying(false) }
        }}>
          <ListArea rows={2} autoFocus value={note} placeholder={say.placeholder} aria-label={say.placeholder} onText={setNote} />
          <div className="ac-card-row"><span className="sp" /><Button onClick={() => setSaying(false)}>{t('취소', 'Cancel')}</Button><Button primary data-ui="다르게 말하기 보내기" data-tip="⌘↵" disabled={busy} onClick={() => say.send(note.trim())}>{t('보내기', 'Send')}</Button></div>
        </div>
      )}
      {!saying && (
        <div className="ac-card-row ac-answer-row">
          {all.map((c, i) => c.left ? btn(c, i) : null)}
          <span className="sp" />
          {/* 오른쪽은 끝내는 쪽부터, 주 행동이 맨 오른쪽 */}
          {all.map((c, i) => [c, i] as const).filter(([c]) => !c.left).reverse().map(([c, i]) => btn(c, i))}
        </div>
      )}
    </div>
  )
}

/** 답할 카드에 고르거나 적던 답을 둘 이름 (keptEdit.ts, 12/22): 다른 대화 · 화면을 보고 와도 남고, 답하면 지운다 */
export const askScope = (chat: string, ask: string) => `ask:${chat}:${ask}`

export function useAnswer(chat: Chat, id: string, onError: (m: string) => void) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const answer = async (a: AskAnswer, more?: { note?: string; mode?: ChatMode; choice?: number; typed?: string; answers?: Record<string, string> }) => {
    setBusy(true)
    try { client.setQueryData(qk.agentChat(chat.id), await agentChatsApi.answer(chat.id, id, a, more)); forgetKept(askScope(chat.id, id)) } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  return { busy, answer }
}

export type Ask = Extract<ChatItem, { kind: 'ask' }>

/** 아직 답할 카드 (답하지 않았고 멈추지도 않음) */
export const askPending = (it: ChatItem): it is Ask => it.kind === 'ask' && !it.answer && !it.expired
/** 흐름 속 그 자리 줄을 누르면 입력란 위 카드를 그 카드로 넘긴다 */
export const ASK_FOCUS = 'rw-ask-focus'

/** 카드 자리: 대화 줄(li) 또는 입력란 위 답할 카드(div, AgentAskDock.tsx). pager는 상단줄 끝 자리의 「‹ 1 / 3 ›」 */
export interface CardProps { chat: Chat; it: Ask; onError(m: string): void; dock?: boolean; pager?: ReactNode }

/**
 * 허락 · 계획 · 시안 카드의 틀 (12/1 「카드 통일」 가-2a, Card.tsx의 카드 틀): 상단줄 [차례 점][이름][하는 일 태그][도구] … 끝 자리, 본문줄 회색 상자와 번호 목록.
 * 대화 줄에서는 li, 입력란 위에서는 div라 Card(article) 대신 같은 클래스를 입힌다. 기다릴 때도 테두리는 무채색이고 차례는 점만, 답한 뒤에는 접힌 한 줄(is-line)
 */
export function AskFrame({ dock, kind, done, ui, className, top, children }: { dock?: boolean; kind: 'permit' | 'plan'; done: boolean; ui: string; className: string; top: ReactNode; children?: ReactNode }) {
  const Box = dock ? 'div' : 'li'
  return (
    <Box className={cardClass({ line: done, float: dock, className: `ac-card ${className}${done ? ' done' : ' wait'}` })} data-kind={kind} data-ui={ui}>
      <div className="kcard-top">{top}</div>
      {children && <div className="kcard-body">{children}</div>}
    </Box>
  )
}
