// 고른 글 메뉴의 두 단추와 그 아래 뜨는 칸 (12/26 사용자 결정, 시안 select-c7): 「대화에 첨부」와 「기록」이 어디서나 같은 차례 · 같은 모양이다.
// 노트 · 보고서 · 편집기 · PDF(Comments.tsx), 작업물의 글(OutputBody.tsx), 에이전트의 답(ChatQuote.tsx)이 쓴다
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { AgentLogo } from './agentLogos'
import { agentOf } from './agentKind'
import type { Attach } from './api'
import { openRecordsSidebar, patch, keyOf, type CommentTarget } from './commentStore'
import { flash } from './flash'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { ComposeBox } from './parts/Conversation'
import { PopButton } from './parts/PopButton'
import { Popover } from './parts/Popover'
import { DockHead } from './phone/DockHead'
import { usePhone } from './phoneLayout'
import { paintPicked, type Place } from './pickedRange'
import { usePickChat } from './pickChat'
import { RecordComposer } from './RecordComposer'
import type { RecordDraft } from './RecordContext'
import { recordDrafts } from './recordDrafts'

/** 고른 글로 할 수 있는 것. 작업물과 프로젝트 밖의 대화는 첨부만, 이미 칠한 글은 기록만, 앱 문서의 고칠 수 있는 글은 수정 · 의견 · 첨부 (12/27, 명세 177) */
export function PickActions({ disabled, onEdit, onSay, onAsk, onAttach, onRecord }: { disabled?: boolean; onEdit?(): void; onSay?(): void; /** 폰의 PDF: 그 자리에 적어 에이전트에게 바로 보내거나 모은다 (맥은 막대의 「댓글」을 켠다) */ onAsk?(button: Element): void; onAttach?(button: Element): void; onRecord?(button: Element): void }) {
  // 폰에서는 「댓글」과 나란히 서므로 「기록」의 그림을 다르게 둔다
  const phone = usePhone()
  return <>
    {onAsk && <button type="button" data-ui="댓글 달기" disabled={disabled} onClick={(e) => onAsk(e.currentTarget)}><span className="ico">{Icon.comment}</span> {t('댓글', 'Ask')}</button>}
    {onEdit && <button type="button" data-ui="고른 글 수정" disabled={disabled} title={t('이 칸을 여기서 고칩니다', 'Edit this part here')} onClick={onEdit}><span className="ico">{Icon.pencil}</span> {t('수정', 'Edit')}</button>}
    {onSay && <button type="button" data-ui="고른 글에 의견" disabled={disabled} title={t('이 글 바로 아래에 의견이나 질문을 적습니다. 보내지는 않습니다', 'Write a comment or question right below this text. Nothing is sent yet')} onClick={onSay}><span className="ico">{Icon.comment}</span> {t('의견', 'Comment')}</button>}
    {onAttach && <button type="button" data-ui="대화에 첨부" disabled={disabled} title={t('할 말을 적어 에이전트 대화의 입력란에 붙입니다. 보내지는 않습니다', 'Write a note and attach it to an agent conversation. Nothing is sent yet')} onClick={(e) => onAttach(e.currentTarget)}><span className="ico">{Icon.spark}</span> {t('대화에 첨부', 'Attach to chat')}</button>}
    {onRecord && <button type="button" data-ui="기록 남기기" disabled={disabled} title={t('할 일 · 메모 · 질문으로 남깁니다. @로 에이전트를 부릅니다', 'Keep it as a to-do, memo or question. @ calls an agent')} onClick={(e) => onRecord(e.currentTarget)}><span className="ico">{phone ? Icon.memo : Icon.comment}</span> {t('기록', 'Record')}</button>}
  </>
}

/** 고른 글 아래의 띄움 층. 떠 있는 동안 고른 글을 칠해 둔다 */
function PickPopover({ place, label, onClose, children }: { place: Place; label: string; onClose(): void; children: ReactNode }) {
  const { at, range } = place
  useEffect(() => {
    paintPicked(range ?? null)
    return () => paintPicked(null)
  }, [range])
  const phone = usePhone()
  return <Popover anchor={at} align="start" follow dock onClose={onClose} className="view-comment pick-box" role="dialog" aria-label={label} data-ui="고른 글 칸">{phone && <DockHead label={label} onClose={onClose} />}{children}</Popover>
}

/** 첨부 하나: 고른 글과 그 글에 적은 말 */
const pickAttach = (ref: string, quote: string, note: string): Attach => ({
  kind: 'selection', ref: ref.slice(0, 400), label: quote.replace(/\s+/g, ' ').trim().slice(0, 40), text: quote.slice(0, 4000), ...(note.trim() && { note: note.trim().slice(0, 4000) }),
})

/**
 * 고른 글을 대화에 첨부하는 칸. 누르면 고른 대화를 열고 그 입력란에 붙인다. 보내지는 않는다.
 * 적던 말은 닫아도 남고(대화를 찾는 곳마다 하나), 말이 없으면 고른 글만 붙는다
 */
export function AttachBox({ place, quote, source, rid, here, onAttach, onClose }: {
  place: Place; quote: string; /** 어디의 글인지 (에이전트가 받는 자리). 받을 대화에 따라 다르면 함수 */ source: string | ((to?: string) => string); rid: string
  /** 고른 글이 든 대화: 처음 받을 대화 */ here?: string
  /** here에 붙일 때 (그 대화의 입력란에 바로) */ onAttach?(a: Attach): void
  onClose(): void
}) {
  const chat = usePickChat(rid, { here })
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  // 고르기 전에는 지금 열린 대화, 없으면 새 대화. 새 대화를 못 여는 곳은 맨 위의 것
  const to = picked !== undefined ? chat.list.find((c) => c.id === picked) : chat.open ?? (chat.canNew ? undefined : chat.list[0])
  const key = `attach|${rid}`
  const { draft } = useSyncExternalStore((f) => recordDrafts.subscribe(key, f), () => recordDrafts.read(key, 'yellow'))
  const ready = !chat.loading && (!!to || chat.canNew)
  const attach = () => {
    // 다른 곳의 대화(중앙 등)에 붙이면 어느 프로젝트의 글인지 앞에 적는다
    const a = pickAttach(typeof source === 'function' ? source(to?.id) : (to?.rid ?? chat.rid) !== rid ? `${rid}:${source}` : source, quote, draft.text)
    recordDrafts.write(key, { ...draft, text: '' })
    if (to && to.id === here && onAttach) onAttach(a)
    else chat.attach(to?.id ?? null, a)
    onClose()
  }
  const name = to ? to.title : t('새 대화', 'New conversation')
  return <PickPopover place={place} label={t('대화에 첨부', 'Attach to chat')} onClose={onClose}>
    <ComposeBox focus ui="고른 글 첨부 칸" maxLength={4000} value={draft.text} onChange={(text) => recordDrafts.write(key, { ...draft, text })} placeholder={t('이 글에 대해 할 말', 'What to say about this text')}
      lead={<div className="record-attached"><span title={quote}>{quote}</span></div>}
      start={<PopButton ui="받을 대화" tip={name} pill down start label={<>{to ? <AgentLogo agent={agentOf(to.agent)} /> : <span className="pick-chat-ico ico" aria-hidden>{Icon.plus}</span>}<span className="ac-pick-name">{chat.loading ? t('불러오는 중…', 'Loading…') : name}</span> ▾</>}>
        {(close) => <div className="pick-chats">
          {chat.list.map((c) => <button key={c.id} type="button" role="menuitemradio" aria-checked={c.id === to?.id} className={`ac-pop-item${c.id === to?.id ? ' on' : ''}`} title={c.title} onClick={() => { close(); setPicked(c.id) }}>
            <AgentLogo agent={agentOf(c.agent)} /><span className="pick-chat-t">{c.title}</span><span className="muted">{c.id === chat.open?.id ? t('열려 있음', 'Open') : relativeTime(Date.parse(c.updated))}</span></button>)}
          {chat.canNew && <button type="button" role="menuitemradio" aria-checked={!to} className={`ac-pop-item pick-chat-new${to ? '' : ' on'}`} onClick={() => { close(); setPicked(null) }}><span className="pick-chat-ico ico" aria-hidden>{Icon.plus}</span><span className="pick-chat-t">{t('새 대화', 'New conversation')}</span></button>}
        </div>}
      </PopButton>}
      send={{ onSend: attach, disabled: !ready, ui: '첨부하기', tip: t('첨부 (⌘↵)', 'Attach (⌘↵)'), icon: Icon.clip }} />
  </PickPopover>
}

/**
 * 고른 글을 기록으로 남기는 칸. 남기면 닫고, 오른쪽에 무엇이 열려 있든 그대로 둔다.
 * origin: 대화에서 고른 글이면 그 대화의 링크 (RecordComposer가 기록의 끝에 붙인다). onView: 「보기」가 오른쪽 기록 칸 대신 여는 곳
 */
export function RecordBox({ place, rid, target, draft, origin, onView, onClose }: { place: Place; rid: string; target: CommentTarget; draft: RecordDraft; origin?: string; onView?(id: string): void; onClose(): void }) {
  const saved = (id: string) => {
    onClose()
    flash(t('기록에 남김', 'Saved to records'), { label: t('보기', 'View'), run: () => { if (onView) return onView(id); patch(keyOf(rid, target.target), { active: id }); openRecordsSidebar() } })
  }
  return <PickPopover place={place} label={t('기록 남기기', 'Leave a record')} onClose={onClose}>
    <RecordComposer rid={rid} target={target} pick={draft} origin={origin} onSaved={saved} />
  </PickPopover>
}

/** 기록을 남길 수 있는 곳(노트 · 보고서 · 편집기 · PDF)에서 열린 칸 */
export interface Picking { mode: 'attach' | 'record'; place: Place; draft: RecordDraft }
export function PickBox({ rid, target, picking: { mode, place, draft }, onClose }: { rid: string; target: CommentTarget; picking: Picking; onClose(): void }) {
  if (mode === 'record') return <RecordBox place={place} rid={rid} target={target} draft={draft} onClose={onClose} />
  // 파일 경로가 있으면 경로로, 없으면(보고서 · 원고) 기록 대상의 이름으로
  const file = target.source && /[/.]/.test(target.source) ? target.source : target.target
  return <AttachBox place={place} rid={rid} quote={draft.quote ?? ''}
    source={`${file}${draft.line ? `:${draft.line}` : draft.page ? ` p. ${draft.page}` : ''}`} onClose={onClose} />
}
