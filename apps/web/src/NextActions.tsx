import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { Chat } from './api'
import { t } from './i18n'
import { useDismiss } from './useDismiss'
import './next-actions.css'

type Actions = { turn: string; options: string[]; onPick?(): void }
export const TourActions = createContext<Actions | null>(null)

export function lastReply(chat: Chat) {
  if (chat.state !== 'idle' || chat.archived || chat.debate || chat.tasks || chat.wait || chat.draft) return
  for (let i = chat.items.length - 1; i >= 0; i--) {
    const item = chat.items[i]!
    if (item.kind === 'user') return
    if (item.kind !== 'text' || item.sub) continue
    return item
  }
}

export function followUps(chat: Chat): Actions | undefined {
  const item = lastReply(chat)
  if (!item?.nextActions?.length || item.questions?.length) return
  return { turn: chat.id + ':' + item.at, options: item.nextActions }
}

export function ChoiceToggle({ ui, label, open, toggle, disabled, trigger }: {
  ui: string; label: string; open: boolean; toggle(): void; disabled?: boolean; trigger?: React.Ref<HTMLButtonElement>
}) {
  return <button type="button" ref={trigger} data-ui={ui} aria-expanded={open} disabled={disabled}
    onClick={toggle}>{label}</button>
}

export function NextActions({ chat, blocked, send }: { chat?: Chat; blocked: boolean; send(text: string): void }) {
  const tour = useContext(TourActions)
  const actions = tour ?? (chat && !blocked ? followUps(chat) : undefined)
  if (!actions?.options.length) return null
  return <Choices key={actions.turn} options={actions.options} auto={!!tour} blocked={blocked} send={actions.onPick ?? send} />
}

function Choices({ options, auto, blocked, send }: { options: string[]; auto: boolean; blocked: boolean; send(text: string): void }) {
  const [open, setOpen] = useState(auto && !blocked)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useDismiss(open, root, () => {
    if (root.current?.contains(document.activeElement)) trigger.current?.focus()
    setOpen(false)
  })
  useEffect(() => { if (blocked) setOpen(false) }, [blocked])
  if (blocked) return null
  return <div className="ac-next" ref={root}>
    <ChoiceToggle ui="다음 행동" label={t('다음 행동', 'Next steps')} trigger={trigger} open={open} toggle={() => setOpen(!open)} />
    {open && <div className="ac-choices">{options.map(text =>
      <button type="button" key={text} onClick={() => { setOpen(false); send(text) }}>{text}</button>)}</div>}
  </div>
}
