// 보는 것에 다는 댓글 (명세 122): 고칠 곳을 고르면 그 옆에 입력 칸이 열리고, 바로 보내거나 모아서 한 번에 보낸다.
// 보는 곳은 파일(CommentFile)과 받는 곳(CommentTo)만 준다. 댓글은 에이전트에게 보내는 말이고, 내 기록인 「코멘트」와 다르다
import { useEffect, useState } from 'react'
import type { ChatMessageBody } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import type { Anchor } from './menuPlace'
import { circled } from './pictureMarks'
import { Button, IconButton } from './parts/Button'
import type { PillComment } from './parts/PillBar'
import { Popover } from './parts/Popover'
import { ComposeBox } from './parts/Conversation'
import { DockHead } from './phone/DockHead'
import { usePhone } from './phoneLayout'
import { COMMENTS_MAX, commentMessage, nextN, readKept, watchKept, writeKept, type CommentFile, type Spot, type ViewComment } from './viewSpots'

/** 댓글을 받는 곳. name = 「대화 이름」 또는 「새 대화」 */
export interface CommentTo { name: string; send(m: Pick<ChatMessageBody, 'text' | 'attach'>, /** 보낸 뒤의 알림. 없으면 「댓글을 보냈습니다」 */ said?: (title: string) => string): Promise<void> }

/** 옆에 입력란이 있는 창: 「모으기」가 그 입력란에 붙인다. list = 이미 붙인 것 (번호를 잇는다) */
export interface CommentInto { list: readonly ViewComment[]; add(c: ViewComment): void }

export interface ViewComments {
  /** 고칠 수 없고 읽기만 하는 파일 */
  read: boolean
  on: boolean; kept: ViewComment[]; full: boolean; note: string; busy: boolean; to: CommentTo
  /** 열린 댓글 칸. spot이 없으면 전체에 대한 말 */
  open: { at: Anchor; spot?: Spot; /** 고른 글 (폰의 아래 칸 첫 줄) */ quote?: string } | null
  pill: PillComment
  setNote(v: string): void
  place(spot: Spot, at: Anchor, quote?: string): void
  /** 한 곳을 고르지 않고 칸만 연다: 모은 댓글을 보고 보낸다 (폰의 ⋯) */
  show(at: Anchor): void
  keep(): void; send(): Promise<void>; drop(n: number): void; close(): void
  /** 댓글을 끈다 (편집으로 바꾸거나 다른 판을 볼 때) */
  off(): void
}

/**
 * 모은 댓글이 가는 곳은 하나: keep이면 이 브라우저(파일마다 이름 하나)에 남겨 다음 「보내기」에 함께 가고,
 * into면 옆에 있는 입력란에 붙어 그 입력란의 보내기로 간다(그림 + 대화). whole: 한 부분을 고를 수 없는 형식(웹 쪽)이라 전체에 대한 말만 받는다
 */
export function useViewComments({ keep: key, into, file, to, whole = false }: { keep?: string; into?: CommentInto; file: CommentFile; to: CommentTo; whole?: boolean }): ViewComments {
  const [on, setOn] = useState(false)
  const [kept, setKept] = useState(() => (key ? readKept(key) : []))
  const [note, setNote] = useState('')
  const [open, setOpen] = useState<ViewComments['open']>(null)
  const [busy, setBusy] = useState(false)
  const save = (list: ViewComment[]) => { setKept(list); if (key) writeKept(key, list) }
  useEffect(() => (key ? watchKept((k, list) => { if (k === key) setKept([...list]) }) : undefined), [key])
  const collected = into?.list ?? kept
  const full = collected.length >= COMMENTS_MAX - 1
  const typed = (): ViewComment[] => (note.trim() ? [{ n: nextN(collected), note: note.trim(), ...(open?.spot && { spot: open.spot }) }] : [])
  const close = () => setOpen(null)
  const toggle = (el: Element) => {
    if (on) { setOn(false); close(); return }
    setOn(true)
    if (whole || kept.length) setOpen({ at: el.getBoundingClientRect() })
  }
  // 켜 둔 채 Esc: 열린 칸은 칸이 닫고(Popover), 닫혀 있으면 댓글을 끈다
  const idle = on && !open
  useEffect(() => {
    if (!idle) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) { e.preventDefault(); setOn(false) } }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [idle])
  return {
    read: !!file.read, on, kept, full, note, busy, to, open, setNote, close,
    pill: {
      on, count: collected.length, onToggle: toggle,
      tip: on ? t('댓글 끄기', 'Stop asking') : whole ? t('에이전트에게 말하기', 'Tell the agent') : file.read ? t('한 곳을 골라 에이전트에게 묻기', 'Pick a place and ask the agent') : t('고칠 곳을 골라 에이전트에게 말하기', 'Pick a place and tell the agent'),
    },
    place: (spot, at, quote) => setOpen({ spot, at, quote }),
    show: (at) => setOpen({ at }),
    off: () => { setOn(false); close() },
    keep: () => { const add = typed(); if (!add.length || full) return; if (into) into.add(add[0]!); else save([...kept, ...add]); setNote(''); close() },
    drop: (n) => save(kept.filter((c) => c.n !== n)),
    send: async () => {
      const list = [...kept, ...typed()]
      if (!list.length || busy) return
      setBusy(true)
      try {
        await to.send(commentMessage(file, list))
        save([]); setNote(''); close(); setOn(false)
      } catch (e) {
        // 보내지 못하면 쓴 말도 모은 것도 그대로 둔다
        flash(e instanceof Error ? e.message : String(e), undefined, { error: true })
      } finally { setBusy(false) }
    },
  }
}

/** 고른 곳 옆에 뜨는 댓글 칸. 모아 둔 댓글이 있으면 위에 보이고 함께 보낸다 */
export function CommentBox({ c }: { c: ViewComments }) {
  const phone = usePhone()
  if (!c.open) return null
  const n = c.kept.length + (c.note.trim() ? 1 : 0)
  const label = c.open.spot ? t('고른 곳에 댓글', 'Ask about this place') : t('전체에 댓글', 'Ask about the whole file')
  return (
    <Popover key={`${c.open.at.left},${c.open.at.top}`} anchor={c.open.at} align="start" follow dock onClose={c.close} className="view-comment" role="dialog" aria-label={label} data-ui="댓글 칸">
      {phone && <DockHead label={t('댓글', 'Ask')} quote={c.open.quote} onClose={c.close} />}
      {c.kept.length > 0 && <ul className="view-comment-list" data-ui="모은 댓글">
        {c.kept.map((k) => <li key={k.n}><b>{circled(k.n)}</b><span title={k.spot?.where}>{k.note}</span>
          <IconButton sm muted aria-label={t(`${circled(k.n)} 댓글 제거`, `Remove ${circled(k.n)}`)} onClick={() => c.drop(k.n)}>{Icon.x}</IconButton></li>)}
      </ul>}
      <ComposeBox focus maxLength={2000} value={c.note} onChange={c.setNote} placeholder={c.read ? t('무엇을 물을까요?', 'What do you want to ask?') : c.open.spot ? t('여기를 어떻게 고칠까요?', 'What should change here?') : t('무엇을 고칠까요?', 'What should change?')}
        start={<><Button sm type="button" data-ui="댓글 모으기" disabled={!c.note.trim() || c.busy || c.full} data-tip={t('붙여 두고 다음 곳을 고릅니다', 'Keep it and pick the next place')} onClick={c.keep}>{t('모으기', 'Collect')}</Button>
          <span className="muted view-comment-to" title={c.to.name}>{t(`${c.to.name}에 보냄`, `To ${c.to.name}`)}</span></>}
        send={{ onSend: () => void c.send(), disabled: !n || c.busy, ui: '댓글 보내기', tip: n > 1 ? t(`${n}개 보내기 (⌘↵)`, `Send ${n} (⌘↵)`) : undefined }} />
    </Popover>
  )
}
