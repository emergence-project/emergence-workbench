// 중앙 대화 새로 시작 (11/30 사용자 결정, 피드백 10:38): 「이 대화」 › 모델 · 컨텍스트의 「새로 시작」 단추와 창, 중앙 입력란 위의 「길어졌어요」 띠.
// 프로젝트의 주 대화도 같은 단추 · 창 · 띠 · 옛 대화 줄을 쓴다 (12/15 사용자 「중앙 대화와 동일하게 디자인을 맞춰」: 대화를 이어 하는 기능이 같다)
// 12/1 사용자 결정: 중앙은 보관하지 않고 대화창 정리는 이 「새로 시작」 하나로 한다(머리줄 ⋯ 메뉴의 보관 자리에도 「새로 시작」).
// 넘길 요약 초안은 서버가 가진 자료로 모으고(centralFresh.ts), 사용자가 고친 뒤 확인하면 새 중앙을 열고 옛 중앙은 보관한다(지우지 않음)
import { useEffect, useRef, useState } from 'react'
import { keptDrafts } from './unsent'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, CENTRAL_RID, type Chat } from './api'
import { askConfirm } from './askText'
import { useCmdEnter } from './cmdEnter'
import { Dialog } from './parts/Dialog'
import { VoiceArea } from './parts/VoiceArea'
import { errorOf, useChatList } from './AgentChatParts'
import { compactsOf, showLongBand } from './centralLong'
import { t } from './i18n'
import { Icon } from './icons'
import { qk } from './queries'
import { go } from './router'
import { obj, store, str, strings } from './store'
import { showPaneSection } from './WorkAside'
import { Button, IconButton, TextButton } from './parts/Button'

/** 「이 대화」 칸의 모델 · 컨텍스트 절 (띠의 「컨텍스트 보기 ›」가 여기로 내려간다) */
export const CONTEXT_SECTION = 'context'
const HIDDEN_KEY = 'rw-central-long-hidden'
/** 고친 요약 (중앙 id마다): 창이 화면에서 내려가도(칸을 바꾸거나 다른 화면으로) 남고, 남아 있는 동안 저절로 새로 고침을 미룬다 (unsent.ts, 11/30 검토) */
const edits = keptDrafts('fresh', (v): { text: string; from?: string } | undefined => { const o = obj(v), text = str(v) ?? str(o?.text), from = str(o?.from); return text === undefined ? undefined : { text, ...(from !== undefined && { from }) } })
const LIVE = new Set(['running', 'waiting', 'queued'])

/** 새로 시작을 막는 까닭 (일하는 중 · 답을 기다리는 중 · 아직 열지 않은 주 대화). 없으면 undefined. 머리줄 ⋯ 메뉴도 쓴다 */
export function freshBlocked(chat: Chat): string | undefined {
  if (LIVE.has(chat.state) || (chat.main && chat.live && !!chat.tasks)) return chat.main ? t('주 대화가 일하는 중이거나 답을 기다립니다. 차례가 끝난 뒤 새로 시작합니다', 'The main conversation is working or waiting for an answer. Start fresh after the turn') : t('중앙이 일하는 중이거나 답을 기다립니다. 차례가 끝난 뒤 새로 시작합니다', 'Central is working or waiting for an answer. Start fresh after the turn')
  if (chat.unopened) return t('아직 열지 않은 주 대화입니다', 'This main conversation has not been opened yet')
  return undefined
}
/** 「새로 시작」의 툴팁 (막는 까닭이 없을 때) */
export const freshTip = (chat: Chat): string => chat.main ? t('넘길 요약을 고친 뒤 새 주 대화로 이어 갑니다. 이 대화는 보관함에 남습니다', 'Edit a summary to carry over, then continue in a new main conversation. This one stays in the archive') : t('넘길 요약을 고친 뒤 새 중앙 대화로 이어 갑니다. 이 대화는 보관함에 남습니다', 'Edit a summary to carry over, then continue in a new central conversation. This one stays in the archive')

/** 모델 · 컨텍스트 아래 「새로 시작」 (중앙 · 주 대화). 일하는 중 · 답을 기다리는 중이면 흐리게 */
export function FreshStartButton({ chat }: { chat: Chat }) {
  const [open, setOpen] = useState(false)
  const blocked = freshBlocked(chat)
  return <>
    <Button sm className="ac-fresh" data-ui={chat.main ? '주 대화 새로 시작' : '중앙 새로 시작'} disabled={!!blocked}
      data-tip={blocked ?? freshTip(chat)}
      onClick={() => setOpen(true)}>{t('새로 시작', 'Start fresh')}</Button>
    {open && <FreshDialog chat={chat} onClose={() => setOpen(false)} />}
  </>
}

/** 넘길 요약 창: 초안을 받아 고치고, 확인하면 새 중앙(주 대화면 새 주 대화)으로 간다. 대화 머리줄 ⋯ 메뉴의 「새로 시작」도 이 창을 연다 (12/1, AgentChatItems.tsx) */
export function FreshDialog({ chat, onClose }: { chat: Chat; onClose(): void }) {
  const client = useQueryClient()
  const [draft, setDraft] = useState<{ id: string; text: string } | null>(null)
  const [text, setText] = useState('')
  const [fail, setFail] = useState('')
  const [sending, setSending] = useState(false)
  /** 고친 글이 바탕으로 삼은 초안 */
  const [from, setFrom] = useState<string>()
  const asked = useRef(false)
  useEffect(() => {
    let live = true
    const load = chat.main ? agentChatsApi.freshMainDraft(chat.id) : agentChatsApi.freshDraft()
    load.then((d) => { if (live) { const kept = edits.get(d.id); setDraft(d); setText(kept?.text ?? d.text); setFrom(kept ? kept.from : d.text) } }, (e: unknown) => { if (live) setFail(errorOf(e)) })
    return () => { live = false }
  }, [chat.main, chat.id])
  const start = async () => {
    if (!draft || !text.trim() || sending) return
    setSending(true); setFail('')
    try {
      const made = chat.main ? await agentChatsApi.freshMain(draft.id, text) : await agentChatsApi.freshStart(draft.id, text)
      edits.delete(draft.id)
      client.setQueryData(qk.agentChat(made.id), made)
      void client.invalidateQueries({ queryKey: qk.agentChatLists })
      void client.invalidateQueries({ queryKey: qk.agentChat(chat.id) })
      onClose()
      go({ page: 'agent', id: made.id })
    } catch (e) { setFail(errorOf(e)); setSending(false) }
  }
  const sendKey = useCmdEnter(() => void start())
  // 고친 요약을 버리게 되는 닫기만 묻는다 (디자인 기준 4절 「확인」)
  const close = async () => {
    if (asked.current) return
    if (draft && text !== draft.text) {
      asked.current = true
      const ok = await askConfirm({ title: t('고친 내용을 버릴까요?', 'Discard your edits?'), hint: chat.main ? t('주 대화는 그대로입니다', 'The main conversation stays as it is') : t('중앙 대화는 그대로입니다', 'The central conversation stays as it is'), ok: t('버리기', 'Discard') })
      asked.current = false
      if (!ok) return
    }
    if (draft) edits.delete(draft.id)
    onClose()
  }
  return (
    <Dialog wide ui={chat.main ? '주 대화 새로 시작' : '중앙 새로 시작'} title={chat.main ? t('주 대화 새로 시작', 'Start the main conversation fresh') : t('중앙 대화 새로 시작', 'Start central fresh')} onClose={() => void close()} footer={<>
      <Button onClick={() => void close()}>{t('취소', 'Cancel')}</Button>
      <Button primary data-tip={t('새로 시작 (⌘↵)', 'Start fresh (⌘↵)')} disabled={!draft || !text.trim() || sending} onClick={() => void start()}>{t('새로 시작', 'Start fresh')}</Button>
    </>}>
      <p className="muted ask-hint">{chat.main ? t('아래 요약이 새 주 대화의 첫 말이 됩니다. 이 대화는 지우지 않고 보관함에 두고 읽기만 합니다. 남길 것은 프로젝트 기록 · 할 일에 있는지 먼저 보세요.', 'The summary below becomes the first message of the new main conversation. This conversation is archived, not deleted, and becomes read-only. Make sure what should last is in the project records and to-dos.') : t('아래 요약이 새 중앙 대화의 첫 말이 됩니다. 하위 대화와 작업 현황은 새 중앙으로 옮기고, 이 대화는 지우지 않고 보관함에 둡니다.', 'The summary below becomes the first message of the new central conversation. Sub-conversations and work status move to it; this conversation is archived, not deleted.')}</p>
      <label className="field"><span>{t('넘길 요약', 'Summary to carry over')}</span>
        <VoiceArea className="ac-fresh-text" aria-label={t('넘길 요약', 'Summary to carry over')} data-ui="넘길 요약" rows={16} value={draft ? text : t('요약을 모으는 중…', 'Gathering the summary…')} disabled={!draft || sending}
          onText={(v) => { setText(v); if (draft) { if (v === draft.text) { edits.delete(draft.id); setFrom(draft.text) } else edits.set(draft.id, { text: v, ...(from !== undefined && { from }) }) } }} onKeyDown={sendKey.onKeyDown} onCompositionEnd={sendKey.onCompositionEnd} /></label>
      {draft && from !== draft.text && text !== draft.text && <p className="muted ask-hint" data-ui="요약이 낡음">{t('전에 고치던 요약입니다. 그 뒤에 대화가 더 진행되어 새 일이 빠졌을 수 있습니다.', 'This is the summary you were editing earlier. The conversation has moved on since, so newer work may be missing.')} <TextButton data-ui="새 요약으로 바꾸기" onClick={() => { setText(draft.text); setFrom(draft.text); edits.delete(draft.id) }}>{t('새 요약으로 바꾸기', 'Use the new summary')}</TextButton></p>}
      {fail && <p className="ac-fresh-fail" role="alert">{fail}</p>}
    </Dialog>
  )
}

/**
 * 중앙 · 주 대화 입력란 위 띠 (압축 2번 이상): 무채색 점 · 「이 대화가 길어졌어요 · 압축 n번」 · 「컨텍스트 보기 ›」 · ×.
 * 닫으면 그 대화에서는 다시 보이지 않는다(이 브라우저가 기억)
 */
export function LongBand({ chat }: { chat: Chat }) {
  const [hidden, setHidden] = useState(() => store.get<string[]>(HIDDEN_KEY, [], strings))
  if (!showLongBand(chat, hidden)) return null
  const n = compactsOf(chat).count
  const hide = () => { const next = [...hidden.filter((x) => x !== chat.id), chat.id].slice(-20); store.set(HIDDEN_KEY, next); setHidden(next) }
  const look = () => { if (!showPaneSection(true, 'info', CONTEXT_SECTION)) go({ page: 'agent', id: chat.id }) }
  return (
    <div className="ac-bar" data-ui="중앙이 길어짐">
      <div className="ac-bar-line ac-long">
        <i className="ac-long-dot" aria-hidden />
        <span className="ac-bar-text">{t(`이 대화가 길어졌어요 · 압축 ${n}번`, `This conversation got long · compacted ${n} time${n > 1 ? 's' : ''}`)}</span>
        <TextButton sm data-ui="컨텍스트 보기" onClick={look}>{t('컨텍스트 보기 ›', 'See context ›')}</TextButton>
        <IconButton sm data-ui="길어짐 띠 닫기" data-tip={t('닫기', 'Close')} aria-label={t('닫기', 'Close')} onClick={hide}>{Icon.x}</IconButton>
      </div>
    </div>
  )
}

/**
 * 보관함의 옛 중앙 대화 (새로 시작으로 물러난 것, 12/1 전에 보관한 것): 읽기만 한다. 입력란 대신 이 줄과 지금 중앙으로 가는 단추 (12/1 사용자 결정).
 * 새로 시작으로 물러난 옛 주 대화(main = 그 대화, 12/15)도 같은 줄에 지금 주 대화로 가는 단추. 다른 컴퓨터의 대화 줄(AgentForeign.tsx)과 같은 모양
 */
export function OldCentralBar({ main }: { main?: Chat }) {
  const chats = useChatList().data?.chats
  if (main) {
    const now = chats?.find((c) => c.rid === main.rid && c.main && !c.archived && !c.machine)
    return (
      <div className="ac-compose ac-foreign" data-ui="옛 주 대화">
        <div className="ac-foreign-text">
          <b>{t('옛 주 대화', 'Earlier main conversation')}</b>
          <span className="muted">{t('새로 시작으로 물러난 대화라 읽기만 합니다. 이어서 할 말은 지금 주 대화에 하세요.', 'Read-only: the main conversation started fresh after this one. Continue in the current main conversation.')}</span>
        </div>
        <div className="ac-foreign-act"><Button sm data-ui="지금 주 대화로" disabled={!now} data-tip={now ? undefined : t('지금 주 대화가 없습니다. 프로젝트를 열면 새로 만듭니다', 'No current main conversation. Opening the project makes one')} onClick={() => { if (now) go({ page: 'agent', id: now.id }) }}>{t('지금 주 대화로', 'Go to main conversation')}</Button></div>
      </div>
    )
  }
  const now = chats?.find((c) => c.rid === CENTRAL_RID && !c.archived && !c.local)
  return (
    <div className="ac-compose ac-foreign" data-ui="옛 중앙 대화">
      <div className="ac-foreign-text">
        <b>{t('옛 중앙 대화', 'Earlier central conversation')}</b>
        <span className="muted">{t('새로 시작으로 물러난 대화라 읽기만 합니다. 하위 대화와 작업 현황은 지금 중앙에 있습니다.', 'Read-only: Central started fresh after this one. Sub-conversations and work status are in the current Central.')}</span>
      </div>
      <div className="ac-foreign-act"><Button sm data-ui="지금 중앙으로" onClick={() => go({ page: 'agent', id: now?.id ?? 'central' })}>{t('지금 중앙으로', 'Go to Central')}</Button></div>
    </div>
  )
}
