/**
 * 대화의 도구 (2027-01-01 사용자 승인 시안 tools-top, 안 3): 대화가 오른쪽(사이드바 · 크게 보기)이나 폰에 있으면 그 대화의 칸을 고를 레일이 없다.
 * 머리줄의 단추 하나가 그 대화에 있는 칸을 아이콘과 이름으로 펼치고, 고르면 그 자리에서 칸으로 바뀐다. ‹가 대화로 돌아온다.
 * 칸은 대화 위에 덮는다: 대화는 그대로 있어 보던 자리와 적던 글이 남는다. 칸의 종류 · 이름 · 기호 · 수는 오른쪽 레일과 같다 (usePaneItems)
 */
import { useState, type ReactNode } from 'react'
import type { Chat } from './api'
import { usePaneItems } from './AgentChatInfo'
import { WorkColumn } from './ChatPanes'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { Sheet } from './phone/Sheet'
import { TerminalPane, useTerminalAvailable } from './TerminalPane'
import { PANE_NAME, type PaneTab } from './WorkAside'

type Tool = PaneTab | 'terminal'
export interface ToolItem { key: Tool; icon: ReactNode; label: string; count?: number; countLabel?: string }

const TOOLS = t('대화의 도구', 'Conversation tools')
const nameOf = (k: Tool) => (k === 'terminal' ? t('터미널', 'Terminal') : PANE_NAME[k])

/** 도구 단추. 내 차례 수는 아이콘을 덮지 않고 옆에 둔다 */
export function ToolsButton({ on, turns, onClick }: { on: boolean; turns: number; onClick(): void }) {
  return <span className="ac-tools-btn">
    <IconButton sm on={on} data-ui="대화 도구 단추" data-tip={TOOLS} aria-label={TOOLS} aria-expanded={on} onClick={onClick}>{Icon.tools}</IconButton>
    {turns > 0 && <span className="rail-count" aria-label={t(`내 차례 ${turns}`, `Your turn: ${turns}`)}>{turns}</span>}
  </span>
}

/** 펼친 도구: 아이콘과 이름 */
export function ToolsGrid({ items, now, onPick }: { items: ToolItem[]; now?: Tool | undefined; onPick(k: Tool): void }) {
  return <div className="ac-tools" role="group" aria-label={TOOLS} data-ui="대화 도구">
    {items.map((x) => (
      <button key={x.key} type="button" className={cx('ac-tool', x.key === now && 'on')} data-mode={x.key} data-ui="대화 도구 고르기" aria-pressed={x.key === now} onClick={() => onPick(x.key)}>
        <span className="ac-tool-ico">{x.icon}</span>
        <span className="ac-tool-name">{x.label}{!!x.count && <span className="rail-count" aria-label={x.countLabel}>{x.count}</span>}</span>
      </button>
    ))}
  </div>
}

/** 이 대화에 있는 칸과 내 차례의 합. 터미널은 이 컴퓨터에서 연 화면에만 있다 */
function useToolItems(chat: Chat | undefined): { items: ToolItem[]; turns: number } {
  const { tabs, items } = usePaneItems(chat), terminal = useTerminalAvailable()
  const panes = tabs.map((key): ToolItem => ({ key, ...items[key] }))
  return {
    items: terminal ? [...panes, { key: 'terminal', icon: Icon.terminal, label: nameOf('terminal') }] : panes,
    turns: panes.reduce((n, x) => n + (x.count ?? 0), 0),
  }
}

/**
 * 오른쪽 사이드바와 크게 보기의 도구. button은 머리줄에, grid는 머리줄 아래에, pane은 대화를 덮게 그린다 (.ac-tooled 안).
 * outside면 머리줄이 칸 밖에 늘 보인다(크게 보기): 칸의 머리줄에 단추를 또 두지 않는다
 */
export function useChatTools(chat: Chat | undefined, onSaved: (m: string) => void, outside = false): { button: ReactNode; grid: ReactNode; pane: ReactNode } {
  const [picking, setPicking] = useState(false), [tool, setTool] = useState<Tool | null>(null)
  const { items, turns } = useToolItems(chat)
  if (!chat) return { button: null, grid: null, pane: null }
  const button = <ToolsButton on={picking} turns={turns} onClick={() => setPicking(!picking)} />
  const grid = picking && <ToolsGrid items={items} now={tool ?? undefined} onPick={(k) => { setPicking(false); setTool(k) }} />
  const back = t('대화로 돌아가기', 'Back to the conversation')
  const head = (name: ReactNode, tabs?: ReactNode) => <>
    <div className="rs-head rs-name ac-side-name" data-ui="대화 도구 머리줄">
      <IconButton sm data-ui="대화로 돌아가기" data-tip={back} aria-label={back} onClick={() => { setPicking(false); setTool(null) }}>{Icon.back}</IconButton>
      <span className="rs-name-t">{name}</span>{tabs}{!outside && button}
    </div>
    {grid}
  </>
  return {
    button, grid: !tool && grid,
    pane: tool && <div className="ac-tools-pane" data-ui="대화 도구 칸">
      {tool === 'terminal' ? <>{head(nameOf(tool))}<div className="ac-work ac-term-col ac-tools-body"><TerminalPane rid={chat.rid} attach /></div></>
        : <WorkColumn key={tool} id={chat.id} tab={tool} onSaved={onSaved} frame={(p) => <>{head(p.name, p.tabs)}<div className="ac-work ac-tools-body">{p.body}</div></>} />}
    </div>,
  }
}

/** 폰처럼 좁은 폭의 대화 머리 오른쪽 위: 같은 도구를 시트로 연다 (명세 133 C5의 작업 현황 시트를 모든 칸으로). 시트 하나가 고르기와 칸을 오가 뒤로 가기가 한 번이다 */
export function ChatToolsSheet({ chat, onSaved }: { chat: Chat; onSaved(m: string): void }) {
  const [open, setOpen] = useState(false), [tool, setTool] = useState<PaneTab | null>(null)
  const all = useToolItems(chat), items = all.items.filter((x) => x.key !== 'terminal')
  const pick = (k: Tool) => { if (k !== 'terminal') setTool(k) }
  return <>
    <ToolsButton on={open} turns={all.turns} onClick={() => { setTool(null); setOpen(true) }} />
    {open && <Sheet ui="대화 도구 시트" onClose={() => setOpen(false)}
      head={tool ? <span className="ac-tools-sheet">{PANE_NAME[tool]}<ToolsButton on={false} turns={all.turns} onClick={() => setTool(null)} /></span> : TOOLS}>
      {tool ? <WorkColumn key={tool} id={chat.id} tab={tool} onSaved={onSaved} frame={(p) => <>{p.tabs && <div className="ac-side-name ac-tools-kinds"><span className="rs-name-t">{p.name}</span>{p.tabs}</div>}<div className="ac-work">{p.body}</div></>} />
        : <ToolsGrid items={items} onPick={pick} />}
    </Sheet>}
  </>
}
