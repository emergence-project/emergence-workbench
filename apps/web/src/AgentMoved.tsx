/**
 * 에이전트가 옮기거나 제목을 바꾼 노트의 줄 (12/28, 서버 agentMoveLine.ts): 어디서 어디로 갔는지나 옛 제목과 새 제목, 링크를 고친 노트, 「되돌리기」.
 * 카드로 묻지 않고 옮기므로, 사용자는 이 줄에서 확인하고 되돌린다.
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import type { MovedLine } from '@rw/core/contract/agentMove'
import { agentChatsApi } from './api'
import { flash } from './flash'
import { plural, t } from './i18n'
import { openDoc, undoneText, WHY } from './MoveNote'
import { Button, TextButton } from './parts/Button'
import { LinkChip } from './parts/LinkChip'
import { qk } from './queries'
import type { RowChat } from './rowChat'

const kindOf = (rid: string) => (rid === LIBRARY_RID ? 'concept' as const : 'manuscript' as const)

export function MovedNote({ chat, it, onError }: { chat: RowChat; it: MovedLine; onError(m: string): void }) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const undo = async () => {
    setBusy(true)
    try {
      const r = await agentChatsApi.undoMoved(chat.id, it.id)
      client.setQueryData(qk.agentChat(chat.id), r.chat)
      flash(undoneText(r.skipped))
    } catch (e) { onError((e as Error).message) } finally { setBusy(false) }
  }
  return <MovedRow it={it} here={!chat.machine} busy={busy} open={open} onToggle={() => setOpen(!open)} onUndo={() => void undo()} />
}

/** 줄의 모양. here = 이 컴퓨터의 대화 (다른 컴퓨터의 것은 되돌리지 못한다) */
export function MovedRow({ it, here, busy, open, onToggle, onUndo }: { it: MovedLine; here: boolean; busy: boolean; open: boolean; onToggle(): void; onUndo(): void }) {
  const undone = it.answer === 'undone', at = undone ? it.from : it.to
  const more = it.links.length + it.breaks.length
  const renamed = it.was !== undefined, title = undone ? it.was ?? it.title : it.title
  const what = renamed
    ? undone ? t('제목 바꾼 것을 되돌림', 'Rename undone') : t('노트 제목 바꿈', 'Renamed note')
    : undone ? t('옮긴 것을 되돌림', 'Move undone') : t('노트 옮김', 'Moved note')
  return (
    <li className="ac-moved" data-ui="옮긴 노트" title={new Date(it.at).toLocaleString()}>
      <div className="ac-moved-top">
        <span className="ac-moved-what">{what}</span>
        <LinkChip kind={kindOf(at.rid)} title={title} onClick={() => openDoc(at.rid, at.doc)}>{title}</LinkChip>
        {!undone && here && it.stale && <span className="muted">{t('되돌릴 기록이 남아 있지 않음', 'Can no longer be undone')}</span>}
        {!undone && here && !it.stale && <Button sm className="ac-moved-undo" data-ui="옮긴 노트 되돌리기" disabled={busy} onClick={onUndo}>{busy ? t('되돌리는 중…', 'Undoing…') : t('되돌리기', 'Undo')}</Button>}
      </div>
      <div className="ac-moved-route">{undone ? it.from.place : <><span>{it.was ?? it.from.place}</span><span aria-label={t('에서', 'to')}>→</span><b>{renamed ? it.title : it.to.place}</b></>}</div>
      {!undone && more > 0 && <TextButton sm data-ui="옮기며 바뀐 노트" aria-expanded={open} onClick={onToggle}>
        {[it.links.length && t(`링크를 고친 노트 ${it.links.length}`, `Links changed in ${plural(it.links.length, 'note')}`), it.breaks.length && t(`끊긴 링크 ${it.breaks.length}`, plural(it.breaks.length, 'broken link'))].filter(Boolean).join(' · ')} {open ? '⌄' : '›'}
      </TextButton>}
      {!undone && open && <div className="ac-moved-list">
        {it.links.map((l) => <LinkChip key={`${l.rid}:${l.doc}`} kind={kindOf(l.rid)} title={l.title} onClick={() => openDoc(l.rid, l.doc)}>{l.title}</LinkChip>)}
        {it.breaks.map((b, i) => <span key={i} className="muted">{b.title} · {WHY[b.why]()}</span>)}
      </div>}
    </li>
  )
}
