// The rows of a conversation. A row is drawn again only when something it shows has changed (spec 141):
// every notice from the server brings the whole conversation again, and drawing 400 rows of text and formulas each time made the page stutter.
import { replaceEqualDeep } from '@tanstack/react-query'
import { memo, useMemo, useRef } from 'react'
import { APP_RID, CENTRAL_RID, type Chat, type ChatItem } from './api'
import { AnswerView } from './AgentAnswer'
import { isLive } from './AgentChatParts'
import { ItemView } from './AgentChatItems'
import { GuideAnswerLine, guideAnswers, type GuideAnswerBlock } from './AgentGuideAnswer'
import { StoppedView } from './AgentStopped'
import { TurnThread } from './AgentTurnEdits'
import { hostWhoAt } from './CentralRoom'
import { turnSpan } from './OutputChatCards'
import type { RowChat } from './rowChat'
import { chatFold } from './talkFold'
import { HandedCard } from './TaskHandOver'
import { blockKeys, chatLog, ProcLine, type Block, type LogEntry } from './WorkLog'

/** One row with all it shows besides the conversation itself. Plain data: two rows are compared by their content */
export type ChatRowData = {
  key: string
  b: Block | GuideAnswerBlock
  /** Central's answer: who was asked (CentralRoom.tsx) */
  who: ReturnType<typeof hostWhoAt>
  /** The steps of a 「과정」 line, or of a turn that was cut off */
  steps: LogEntry[]
  /** The turn of an answer: its outputs are the ones handed in between */
  span?: ReturnType<typeof turnSpan>
  /** The last review by that reviewer (only that one can be passed on or asked again) */
  lastReview?: boolean
}

export function chatRows(items: ChatItem[], chat: Pick<Chat, 'rid' | 'state'>): ChatRowData[] {
  const { blocks, log } = chatLog(items, chat.rid === APP_RID, isLive(chat.state))
  const keys = blockKeys(blocks, log)
  const reviews = new Map(items.flatMap((x) => (x.kind === 'review' ? [[x.by, x]] : [])))
  const rows = blocks.map((b, i): ChatRowData => {
    const proc = b.kind === 'proc' ? b : b.kind === 'stopped' ? b.proc : undefined
    return {
      key: keys[i] ?? String(i), b, who: chat.rid === CENTRAL_RID && hostWhoAt(blocks, i), steps: proc ? log.slice(proc.from - 1, proc.to) : [],
      ...(b.kind === 'answer' && { span: turnSpan(items, b.item) }),
      ...(b.kind === 'one' && b.item.kind === 'review' && { lastReview: reviews.get(b.item.by) === b.item }),
    }
  })
  // From the last one, so that the places of the earlier ones stay right
  for (const { before, block } of guideAnswers(blocks, log).reverse()) rows.splice(before, 0, { key: `guide-answer ${block.item.id}`, b: block, who: false, steps: [] })
  return rows
}

/** The new rows, with the very same object for each row whose content is the same (found by its key: the first rows of a full conversation drop out) */
export function keepRows(before: readonly ChatRowData[], now: ChatRowData[]): ChatRowData[] {
  const old = new Map(before.map((r) => [r.key, r]))
  return now.map((r) => { const was = old.get(r.key); return was ? replaceEqualDeep(was, r) : r })
}

/** What rows call back. Each must stay the same function while the conversation is open */
type RowActs = { onError(m: string): void; onChanges?(): void; onRewind(point: string): void; onPass(text: string): void }

const ChatRow = memo(function ChatRow({ chat, row: { b, who, steps, span, lastReview }, ...acts }: { chat: RowChat; row: ChatRowData } & RowActs) {
  const { onChanges } = acts
  switch (b.kind) {
    case 'proc': return <ProcLine from={b.from} to={b.to} steps={steps} />
    case 'answer': return <AnswerView chat={chat} b={b} who={who} span={span} onChanges={onChanges} />
    case 'edits': return <li><TurnThread chat={chat} work={b} onChanges={onChanges} /></li>
    case 'guide-answer': return <GuideAnswerLine chat={chat} it={b.item} />
    case 'stopped': return <StoppedView chat={chat} b={b} steps={steps} onChanges={onChanges} />
    default: return <>
      <ItemView chat={chat} it={b.item} who={who} lastReview={lastReview} docked={!chat.machine} {...acts} />
      {b.item.kind === 'user' && b.item.task && <HandedCard rid={chat.rid} task={b.item.task} />}
    </>
  }
})

/** The rows to show, and which of them stay when the conversation is folded (talkFold.ts). A new object only when a row changed */
export function useChatRows(chat: RowChat | undefined, items: ChatItem[] | undefined, acts: RowActs) {
  const last = useRef<ChatRowData[]>([])
  const rid = chat?.rid, state = chat?.state
  const rows = useMemo(() => {
    if (!items || rid === undefined || state === undefined) return null
    const next = keepRows(last.current, chatRows(items, { rid, state }))
    last.current = next
    return next
  }, [items, rid, state])
  const { onError, onChanges, onRewind, onPass } = acts
  return useMemo(() => chat && rows && {
    ...chatFold(rows.map((r) => r.b)),
    lines: rows.map((row) => <ChatRow key={row.key} chat={chat} row={row} onError={onError} onChanges={onChanges} onRewind={onRewind} onPass={onPass} />),
  }, [chat, rows, onError, onChanges, onRewind, onPass])
}
