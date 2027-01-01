/**
 * 작업 현황의 「작업 목록」 절 (12/24 명세 127 PR 2, 12/25 「작업 설명」에서 이름을 바꿈. data-ui 이름은 옛 이름 그대로): 그 대화가 직접 하는 일과 맡긴 일.
 * 에이전트가 work_note로 적고, 상태는 맡은 대화의 지금 상태로 앱이 정한다 (12/27, workLines.ts). 걸린 것(「반영 전 n」)은 서버가 화면을 읽을 때 계산한다.
 * 맡은 대화가 하나면 설명 줄 끝의 「대화 열기 ›」로, 여럿이면 접는 상자(ChatsBox)로 그 대화에 간다.
 * 사용자의 답을 기다리는 작업은 맨 위에 셋까지 펴 보이고 나머지는 「답할 것 n개 더 ›」에 접는다 (2027-01-01 사용자 승인 시안: 따로 있던 「내 차례」 절을 여기에 합침).
 * 그 줄에서 허락은 카드로 바로 답하고(12/1), 계획 · 시안 · 물음은 「시안 고르기 ›」처럼 그 대화로 가서 답한다. 이 대화 자신의 카드는 「답하기 ↓」로 입력란 위에 간다.
 * 줄을 누르면 내 말(접은 원문) · 바꿀 것 · 완료 조건 · 건드릴 영역 · 둔 곳 · 링크가 펼쳐진다.
 * 차례는 내 차례 → 멈춤 → 시작 전 → 일하는 중이다: 에이전트가 일하는 동안 사용자가 할 것이 없는 작업은 맨 아래다 (2027-01-01 사용자 결정, workLines.ts Seat).
 * 시작한 작업과 다음 시작 전 작업 하나만 보이고, 나머지 시작 전 작업은 「나머지 n개 ›」에 접는다 (12/25 사용자 결정, workFold).
 * 줄은 순위(급함 · 보통 · 나중)대로다. 에이전트가 적고 사용자가 펼친 줄에서 바꾼다. 급한 작업은 제목만 굵게, 나중은 옅게 (2027-01-01 사용자 승인 시안 안 A). 자리가 바뀌면 줄이 미끄러진다.
 * 같은 순위 안의 차례는 사용자가 시작 전 줄의 ↑ · ↓로, 또는 줄을 제목째 끌어 정하고(12/26 사용자 결정, 키보드는 ⌥↑ · ⌥↓), 에이전트는 그 차례를 바꾸지 못한다.
 * 다른 컴퓨터의 대화는 읽기만 한다: 끌지 못하고 물어보기도 없다 (그 대화에는 입력란이 없다).
 */
import { useRef, useState } from 'react'
import { WORK_RANKS } from '@rw/core/contract/agentWork'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type ChatBoard, type WorkBoard, type WorkRank, type WorkSaid } from './api'
import { ASK_FOCUS } from './AgentAskFrame'
import { useChatList } from './AgentChatParts'
import { BoardAsk } from './CentralBoardAsk'
import { boardKey } from './centralBoard'
import { sendToChat } from './ChatChips'
import { flash } from './flash'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { cx } from './parts/cx'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { go } from './router'
import { SLIDE_LONG, useSlide } from './slide'
import { isSpecPath, SpecLink } from './specLink'
import { chatsLabel, DOTS_MAX, workLines, type LineChat, type Who, type WorkLine } from './workLines'
import { dropAt, freshness, LOOSE_SHOWN, looseAttach, movedOrder, restLabel, saidWords, staleFoot, staleLines, steppedOrder, TURN_SHOWN, turnFold, workAttach, workFold, workGroups, workShown, workSteps } from './workNoteRows'

/** 입력란 위의 그 카드로 간다 */
const toDock = (id: string) => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: id }))
const cardsLabel = (n: number) => t(`답할 카드 ${n}개`, `${n} card${n > 1 ? 's' : ''} to answer`)

type Move = { drag(id: string | null): void; over(id: string): void; drop(to: string): void; step(id: string, by: -1 | 1): void; can(id: string, by: -1 | 1): boolean; from: string | null; /** 놓을 자리: 이 줄의 앞이나 뒤 */ at?: { id: string; side: 'before' | 'after' } }

/** 펼친 줄의 칸 하나: 이름과 글 */
const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => <><dt>{name}</dt><dd>{children}</dd></>

const RANK_NAME: Record<WorkRank, string> = { urgent: t('급함', 'Urgent'), normal: t('보통', 'Normal'), later: t('나중', 'Later') }
/** 펼친 줄의 순위 고르기. 사용자가 고른 순위는 에이전트가 덮지 못한다 */
function RankPick({ rank = 'normal', onRank }: { rank?: WorkRank; onRank(r: WorkRank): void }) {
  return (
    <Segmented small role="group" aria-label={t('순위', 'Rank')} data-ui="작업 목록 순위">
      {WORK_RANKS.map((r) => <button key={r} type="button" className={r === rank ? 'on' : undefined} aria-pressed={r === rank} onClick={() => { if (r !== rank) onRank(r) }}>{RANK_NAME[r]}</button>)}
    </Segmented>
  )
}

/** 사용자 말(2027-01-01에 「내 말」에서 이름을 바꿈. data-ui는 옛 이름 그대로): 원문 그대로와 한 때. 요약이 맞는지는 사용자가 이것과 견주어 본다. 처음에는 「n개 보기 ›」 한 줄로 접는다 (12/26 사용자 결정) */
export function Said({ said, opened = false }: { said: WorkSaid[]; opened?: boolean }) {
  const [open, setOpen] = useState(opened), words = saidWords(said)
  if (!words.length) return null
  return (
    <Fact name={t('사용자 말', 'Your words')}>
      <TextButton sm muted data-ui="작업 설명 내 말 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('접기 ⌄', 'Hide ⌄') : t(`${words.length}개 보기 ›`, `Show ${words.length} ›`)}</TextButton>
      {open && words.map((s) => <span key={s.at} className="cb-said" data-ui="작업 설명 내 말"><q>{s.text}</q> <span className="muted">{relativeTime(Date.parse(s.at))}</span></span>)}
    </Fact>
  )
}

/** 펼친 줄: 원본(명세 · 작업 노트 · 피드백 · PR)이 있으면 변경 · 완료 조건 · 건드릴 영역은 그 원본에 있어 여기 없다 (서버가 뺀다). 맡은 대화가 하나면 그 대화의 PR · 피드백 · 작업 노트 · 명세도 여기에 */
export function Detail({ l, spec: chatSpec, pick, onPick, onAsk, onRank, onOpen }: { l: WorkLine; /** 맡은 대화의 명세 */ spec?: string; pick(to: () => void): () => void; onPick?(): void; onAsk?(): void; /** 순위를 바꿀 수 있는 작업에만 */ onRank?(r: WorkRank): void; /** 줄에 「대화 열기 ›」가 없는 허락 줄에만 */ onOpen?(): void }) {
  const r = l.row, one = l.chats.length === 1 ? l.chats[0]!.row : undefined
  const pr = r?.pr ?? one?.pr, feedback = r?.feedback ?? one?.feedback, task = r?.task ?? one?.task, spec = r?.spec ?? chatSpec
  return (
    <div className="cb-detail" data-ui="작업 설명 자세히">
      {(r || spec) && <dl className="cb-facts">
        {onRank && <><dt className="mid">{t('순위', 'Rank')}</dt><dd><RankPick rank={l.rank} onRank={onRank} /></dd></>}
        {r && <Said said={r.said} />}
        {r?.change && <Fact name={t('변경', 'Changes')}>{r.change}</Fact>}
        {r?.done && <Fact name={t('완료 조건', 'Done condition')}>{r.done}</Fact>}
        {r?.areas && <Fact name={t('건드릴 영역', 'Areas')}>{r.areas}</Fact>}
        {r?.place && <Fact name={t('위치', 'Location')}>{r.place}</Fact>}
        {spec && <Fact name={spec.startsWith('.agents/goals/') ? t('목표', 'Goal') : t('명세', 'Spec')}>{isSpecPath(spec) ? <SpecLink path={spec} onPick={onPick} /> : spec}</Fact>}
      </dl>}
      <span className="cb-links" data-ui="작업 설명 링크">
        {pr && (pr.url
          ? <TextButton sm muted data-ui="대화 PR" href={pr.url} target="_blank" rel="noreferrer">PR #{pr.number} ›</TextButton>
          : <span className="muted">PR #{pr.number}</span>)}
        {feedback && <TextButton sm muted data-ui="작업 현황 피드백 보고서" onClick={pick(() => go({ page: 'feedback', key: feedback }))}>{t('피드백 보고서 ›', 'Feedback report ›')}</TextButton>}
        {task && <TextButton sm muted data-ui="작업 현황 작업 노트" onClick={pick(() => go({ page: 'task', rid: task.rid, task: task.id }))}>{t('작업 노트 ›', 'Task note ›')}</TextButton>}
        {onOpen && <TextButton sm muted data-ui="작업 현황 대화 열기" onClick={onOpen}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton>}
        {onAsk && <TextButton sm strong data-ui="작업 현황 물어보기" onClick={onAsk}>{t('물어보기 ›', 'Ask ›')}</TextButton>}
      </span>
    </div>
  )
}

/** 시작 전 작업의 ↑ · ↓: 「시작 전」 글자 자리에 둔다 (12/26 사용자 결정). 끝 줄에서도 줄이 맞도록 숨기지 않고 끈다. 옮길 곳이 아예 없으면(하나뿐) 없다 */
function MoveButtons({ id, title, move }: { id: string; title: string; move: Move }) {
  const up = move.can(id, -1), down = move.can(id, 1)
  if (!up && !down) return null
  return (
    <span className="cb-move">
      <IconButton sm muted disabled={!up} data-ui="작업 설명 위로" data-tip={t('위로', 'Move up')} aria-label={t(`${title} 위로`, `Move ${title} up`)} onClick={() => move.step(id, -1)}>{Icon.up}</IconButton>
      <IconButton sm muted disabled={!down} data-ui="작업 설명 아래로" data-tip={t('아래로', 'Move down')} aria-label={t(`${title} 아래로`, `Move ${title} down`)} onClick={() => move.step(id, 1)}>{Icon.down}</IconButton>
    </span>
  )
}

/**
 * 맡은 대화가 여럿인 작업의 상자 (12/27 사용자 결정): 처음에는 한 줄로 접혀 점 하나가 대화 하나를 보이고, 누르면 그 자리에서 펴진다.
 * 펴도 머리줄은 그 자리에 남아 다시 누르면 접힌다. 급한 대화가 위, 끝난 대화는 아래에 옅게. 줄 전체가 그 대화로 가는 링크다
 */
export function ChatsBox({ title, chats, onOpen, opened = false }: { title: string; chats: LineChat[]; onOpen(id: string): void; opened?: boolean }) {
  const [open, setOpen] = useState(opened)
  return (
    <div className={open ? 'cb-chats open' : 'cb-chats'} data-ui="작업 목록 맡은 대화">
      <button className="cb-chats-h" data-ui="작업 목록 맡은 대화 펼치기" aria-expanded={open} aria-label={`${title} · ${chatsLabel(chats)}`} onClick={() => setOpen(!open)}>
        {!open && <span className="cb-dots" aria-hidden>{chats.slice(0, DOTS_MAX).map((c) => <span key={c.id} className={`cb-mark ${c.mark}`} />)}</span>}
        <span>{chatsLabel(chats)}</span>
        <span className="cb-chev" aria-hidden>{Icon.forward}</span>
      </button>
      {open && chats.map((c) => (
        <button key={c.id} className={c.state === 'done' ? 'cb-chat end' : 'cb-chat'} data-ui="작업 현황 대화 열기" title={[c.title, c.row.now].filter(Boolean).join('\n')} onClick={() => onOpen(c.id)}>
          <span className={`cb-mark ${c.mark}`} aria-hidden /><span className="cb-chat-t">{c.title}</span><span className={c.state === 'turn' ? 'cb-stage turn' : 'cb-stage'}>{c.stage} ›</span>
        </button>
      ))}
    </div>
  )
}

/** 펼친 곳: 맡은 대화가 하나면 그 대화의 명세도 보인다 (대화 목록은 펼친 줄만 읽는다) */
function OpenDetail({ one, ...rest }: Omit<Parameters<typeof Detail>[0], 'spec'> & { one?: string }) {
  const list = useChatList().data?.chats
  return <Detail {...rest} spec={one ? list?.find((c) => c.id === one)?.spec : undefined} />
}

/** 작업 한 줄: 점 · 제목 · 상태, 아래에 설명 하나와 맡은 대화. 물어보기는 펼친 줄에 (12/26) */
function WorkItem({ l, chat, cards = [], onSay, onPick, onRank, move: moves, readonly, step }: { l: WorkLine; chat: string; /** 이 대화 자신의 답할 카드 */ cards?: readonly string[]; /** 허락 카드에 할 말을 적는다 */ onSay?(key: string): void; onPick?(): void; onRank?(id: string, r: WorkRank): void; move?: Move; readonly?: boolean; /** 이 줄의 점에서 이어지는 선 (workNoteRows.ts workSteps) */ step?: string }) {
  const [open, setOpen] = useState(false)
  const pick = (to: () => void) => () => { to(); onPick?.() }
  const id = l.move, move = id ? moves : undefined, one = l.chats.length === 1 ? l.chats[0]! : undefined
  // 접힌 줄만 끈다: 펼친 줄의 글은 골라 복사할 수 있어야 한다
  // 답을 기다리는 대화: 여럿이면 급한 것 하나씩. 허락 카드가 열린 줄도 글을 고를 수 있게 끌지 않는다
  const wait = l.state === 'turn' ? l.chats.find((c) => c.state === 'turn') : undefined, ask0 = wait?.row.ask, mine = l.own && cards[0]
  const drag = move && id && !open && !ask0
  // 내가 차례를 바꾸는 시작 전 작업은 속이 빈 점과 들여쓰기로 보이므로 글자를 적지 않는다 (12/26 사용자 결정). 자리를 기다리는 일과 읽기만 하는 대화는 ↑ · ↓가 없어 글자를 둔다
  const act = wait && !ask0 ? { text: wait.row.stage, go: () => go1(wait.id) } : mine ? { text: t('답하기 ↓', 'Answer ↓'), go: pick(() => toDock(mine)) } : undefined
  const words = [!act && (l.group !== 'todo' || readonly || !id) && (ask0 ? wait.row.stage : l.stage), l.late && l.stage !== t('반영 전', 'Not reflected') && t('반영 전', 'not reflected')].filter(Boolean).join(' · ')
  const noReport = one?.row.noReport && one.state !== 'done'
  const go1 = (to: string) => pick(() => go({ page: 'agent', id: to }))()
  // 물어보기: 앱이 만든 줄은 그 일을 맡은 대화의 입력란에, 작업은 이 대화의 입력란에 붙인다. 보내지는 않는다
  const ask = pick(() => { const to = !l.row && one ? one.id : chat; if (to !== chat) go({ page: 'agent', id: to }); void sendToChat(to, workAttach(l)) })
  const text = mine ? `${cardsLabel(cards.length)} · ${t('입력란 위에 있습니다.', 'Above the input.')}` : l.now
  const brief = !!l.brief && (open || !text || l.group === 'done'), now = !!text && l.group !== 'done'
  const link = one && !wait && <span className="cb-open"><TextButton sm muted data-ui="작업 현황 대화 열기" onClick={() => go1(one.id)}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton></span>
  return (
    <div className={['cb-item', step, id && move?.from === id && 'lifted', id && move?.at?.id === id && `drop-${move.at.side}`].filter(Boolean).join(' ')} data-ui="작업 설명 줄" data-ui-item={l.title} data-line={l.key}
      {...(drag && {
        draggable: true,
        onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); move.drag(id) },
        onDragEnd: () => move.drag(null),
      })}
      {...(move && id && { onDragOver: (e: React.DragEvent) => { move.over(id); if (move.at?.id === id) e.preventDefault() }, onDrop: (e: React.DragEvent) => { e.preventDefault(); move.drop(id) } })}>
      <div className="cb-row">
        <span className={`cb-mark ${l.mark}`} role="img" aria-label={[l.stage, l.rank && RANK_NAME[l.rank]].filter(Boolean).join(' · ')} title={l.stage} />
        <button className={cx('cb-title', l.rank)} data-ui="작업 설명 줄 펼치기" title={[l.title, l.rank && t(`순위: ${RANK_NAME[l.rank]}`, `Rank: ${RANK_NAME[l.rank]}`), l.brief, move && t('끌어서 순서 바꾸기 (⌥↑ · ⌥↓)', 'Drag to reorder (⌥↑ · ⌥↓)')].filter(Boolean).join('\n')} aria-expanded={open} aria-keyshortcuts={move && 'Alt+ArrowUp Alt+ArrowDown'}
          onKeyDown={move && id ? (e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move.step(id, e.key === 'ArrowUp' ? -1 : 1) } } : undefined} onClick={() => setOpen(!open)}>{l.title}</button>
        <span className={['cb-stage', l.state === 'turn' && 'turn', l.stage === t('반영 전', 'Not reflected') && 'stale'].filter(Boolean).join(' ')} title={l.late}>{act && <TextButton inherit data-ui="작업 목록 답하기" onClick={act.go}>{act.text}</TextButton>}{act && words && ' · '}{words}{l.group === 'todo' && move && id && <MoveButtons id={id} title={l.title} move={move} />}</span>
        {/* 접힌 줄의 설명은 하나만: 시작한 일은 지금 하는 일, 그 밖은 요청 (12/26). 맡은 대화가 하나면 그 오른쪽 끝에 「대화 열기 ›」 */}
        {brief && <span className={link && !now ? 'cb-brief short' : 'cb-brief'}>{l.brief}</span>}
        {link && !now && link}
        {now && <span className={link ? 'cb-now short' : 'cb-now'}>{text}</span>}
        {link && now && link}
        {noReport && <span className="cb-now"><Tag title={t('보고 없이 끝나 앱이 한 번 다시 부탁했지만 이번에도 보고가 없습니다', 'It ended without a report; the app asked once more and still got none')}>{t('보고 없음', 'No report')}</Tag></span>}
        {/* 허락을 기다리는 줄 (12/1): 그 대화의 허락 카드를 펼쳐 여기서 바로 답한다 */}
        {wait && ask0 && <div className="cb-ask-at" onInput={() => onSay?.(l.key)}><BoardAsk key={wait.id} chat={wait.id} ask={ask0} board={chat} /></div>}
        {l.chats.length > 1 && <ChatsBox title={l.title} chats={l.chats} onOpen={go1} />}
        {open && <OpenDetail l={l} one={one?.id} pick={pick} onPick={onPick} onAsk={readonly ? undefined : ask} onRank={onRank && l.row && l.group !== 'done' ? (r) => onRank(l.key, r) : undefined} onOpen={one && ask0 ? () => go1(one.id) : undefined} />}
      </div>
    </div>
  )
}

/** 이 대화 자신의 답할 카드 한 줄: 어느 작업의 카드인지 알 수 없을 때(직접 하는 작업이 없거나 여럿)만 맨 위에 둔다 */
function CardsLine({ cards, step, onPick }: { cards: readonly string[]; step?: string; onPick?(): void }) {
  const to = () => { toDock(cards[0]!); onPick?.() }
  return (
    <div className={cx('cb-item', step)} data-ui="작업 현황 답할 카드">
      <div className="cb-row">
        <span className="cb-mark user" role="img" aria-label={t('내 차례', 'Your turn')} />
        <button className="cb-title" onClick={to}>{cardsLabel(cards.length)}</button>
        <span className="cb-stage turn"><TextButton inherit onClick={to}>{t('답하기 ↓', 'Answer ↓')}</TextButton></span>
        <span className="cb-brief">{t('입력란 위에 있습니다.', 'Above the input.')}</span>
      </div>
    </div>
  )
}

/** 정리 전: 어느 작업에도 들지 않은 내 말을 원문 그대로. 긴 말은 세 줄까지 보이고 누르면 다 펼친다 */
function LooseLine({ s, chat, onPick, readonly }: { s: WorkSaid; chat: string; onPick?(): void; readonly?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="cb-item" data-ui="작업 설명 정리 전" data-ui-item={s.text.slice(0, 40)}>
      <div className="cb-row">
        <span className="cb-mark held" role="img" aria-label={t('정리 전', 'Not sorted')} />
        <button className={open ? 'cb-title cb-loose open' : 'cb-title cb-loose'} data-ui="작업 설명 정리 전 펼치기" aria-expanded={open} onClick={() => setOpen(!open)}>{s.text}</button>
        <span className="cb-stage">{t('정리 전', 'Not sorted')} · {relativeTime(Date.parse(s.at))}</span>
        {open && !readonly && <span className="cb-links"><TextButton sm strong data-ui="작업 현황 물어보기" onClick={() => { void sendToChat(chat, looseAttach(s)); onPick?.() }}>{t('물어보기 ›', 'Ask ›')}</TextButton></span>}
      </div>
    </div>
  )
}

/** 「반영 전 n ›」을 펼친 까닭: 걸린 것마다 한 줄, 끝에 그것이 어떻게 풀리는지 한 줄 */
export function StaleWhy({ work }: { work: WorkBoard }) {
  return (
    <ul className="cb-why" data-ui="작업 설명 반영 전 까닭">
      {staleLines(work).map((x) => <li key={x}>{x}</li>)}
      <li className="muted">{staleFoot(work)}</li>
    </ul>
  )
}

/**
 * 「작업 목록」 절. 보일 것이 없으면(작업도, 맡긴 대화도, 정리 전인 말도, 걸린 것도 없음) 숨긴다.
 * chat = 이 작업 현황의 대화 (물어보기가 그 입력란에 붙이고, 차례를 그 대화에 적는다), who = 그 대화의 역할, cards = 그 대화 자신의 답할 카드(입력란 위),
 * need = 머리줄의 주황 배지(WorkBoard.tsx turnCount: 레일 단추의 수와 같다), app = 「앱 전체 n ›」의 수(중앙에만)
 */
export function WorkSection({ chat, board, who = 'chat', cards = [], need = 0, app = 0, now, onPick }: { chat: string; board: ChatBoard | undefined; who?: Who; cards?: readonly string[]; need?: number; app?: number; now?: number; onPick?(): void }) {
  const client = useQueryClient(), box = useRef<HTMLElement>(null)
  const [why, setWhy] = useState(false), [more, setMore] = useState(false), [older, setOlder] = useState(false), [rest, setRest] = useState(false), [turns, setTurns] = useState(false), [saying, setSaying] = useState<string>(), [from, setFrom] = useState<string | null>(null), [over, setOver] = useState<string | null>(null)
  const lines = board ? workLines(board, { who, turn: cards.length > 0, now }) : []
  useSlide(box, lines.map((l) => l.key).join('\n'), 'data-line', SLIDE_LONG)
  if (!lines.length && !cards.length && !workShown(board?.work)) return null
  // 작업 목록을 쓰기 전인 대화도 맡긴 대화가 있으면 앱이 만든 줄이 보인다
  const work: WorkBoard = board?.work ?? { rows: [], loose: [], turns: 0, stale: 0 }
  const { open, done } = workGroups(lines), fresh = freshness(work), fold = workFold(open, rest)
  // 맨 위: 답할 것 셋까지 → 그 밖의 답할 것과 앱 전체로 가는 줄(foot) → 나머지 작업
  const ownRow = cards.length > 0 && !open.some((l) => l.own)
  const asks = turnFold(open.filter((l) => l.seat === 'turn'), { max: TURN_SHOWN - (ownRow ? 1 : 0), all: turns, keep: saying })
  const tail = fold.shown.filter((l) => l.seat !== 'turn'), toApp = need > 0 && app > 0
  const on = { group: 'on' as const }, top = [...(ownRow ? [on] : []), ...asks.shown], foot = asks.more > 0 || (toApp && top.length > 0 && tail.length > 0)
  const steps = workSteps([...top, ...(foot ? [on] : []), ...tail], !rest && fold.rest.length > 0), tailAt = top.length + (foot ? 1 : 0)
  // 정리 전인 말은 가장 새 것 몇 줄만 보이고 나머지는 접는다 (에이전트가 설명을 쓰지 않는 대화에서 이 절이 아래 절을 밀어내지 않게)
  const hidden = older ? 0 : Math.max(0, work.loose.length - LOOSE_SHOWN), ro = work.readonly
  const order = work.rows.map((r) => r.id)
  const save = (to: string[] | undefined) => {
    if (!to) return
    agentChatsApi.workOrder(chat, to).then((b) => client.setQueryData(boardKey(chat), b), (e: Error) => flash(t(`차례를 바꾸지 못했습니다: ${e.message}`, `Could not change the order: ${e.message}`), undefined, { error: true }))
  }
  const rank = ro ? undefined : (id: string, r: WorkRank) => {
    agentChatsApi.workRank(chat, id, r).then((b) => client.setQueryData(boardKey(chat), b), (e: Error) => flash(t(`순위를 바꾸지 못했습니다: ${e.message}`, `Could not change the rank: ${e.message}`), undefined, { error: true }))
  }
  const move: Move | undefined = work.readonly || open.filter((l) => l.move).length < 2 ? undefined : {
    from, at: from && over ? dropAt(open, from, over) : undefined,
    drag: (id) => { setFrom(id); setOver(null) }, over: setOver,
    drop: (to) => { if (from && dropAt(open, from, to)) save(movedOrder(order, from, to)); setFrom(null); setOver(null) },
    step: (id, by) => save(steppedOrder(lines, order, id, by)), can: (id, by) => !!steppedOrder(lines, order, id, by),
  }
  // 접힌 나머지는 시작 전 작업 바로 뒤에: 그 아래에 일하는 작업이 온다
  const lastTodo = tail.map((l) => l.group).lastIndexOf('todo'), restBtn = fold.rest.length > 0 && <TextButton key="rest" sm muted className={cx('cb-more', (tailAt > 0 || tail[0]?.group === 'on') && 'under', !rest && 'to-here', lastTodo < tail.length - 1 && 'pass')} data-ui="작업 목록 나머지" aria-expanded={rest} onClick={() => setRest(!rest)}>{restLabel(rest, t(`나머지 ${fold.rest.length}개`, `${fold.rest.length} more`))}</TextButton>
  const item = (l: WorkLine, step?: string) => <WorkItem key={l.key} step={step} l={l} chat={chat} cards={cards} onSay={setSaying} onPick={onPick} onRank={rank} move={move} readonly={ro} />
  return (
    <section className="cb-sec" ref={box} data-ui="작업 설명">
      <h3>
        {t('작업 목록', 'Work list')} {open.length > 0 && <span className="muted">{open.length}</span>}{need > 0 && <> <span className="rail-count" role="img" aria-label={t(`내 차례 ${need}`, `Your turn ${need}`)}>{need}</span></>}
        {fresh && (fresh.stale
          ? <span className="cb-fresh stale"><TextButton inherit data-ui="작업 설명 반영 전" aria-expanded={why} onClick={() => setWhy(!why)}>{fresh.text} {why ? '⌄' : '›'}</TextButton></span>
          : <span className="cb-fresh" data-ui="작업 설명 최신">{fresh.text}</span>)}
      </h3>
      {why && work.stale > 0 && <StaleWhy work={work} />}
      {ownRow && <CardsLine cards={cards} step={steps[0]} onPick={onPick} />}
      {[...asks.shown.map((l, i) => item(l, steps[i + (ownRow ? 1 : 0)])),
        (foot || toApp) && <div key="foot" className={cx('cb-item', 'cb-foot', foot && steps[top.length], !asks.more && 'bare')} data-ui="작업 목록 답할 것 더">
          <div className="cb-row">
            {asks.more > 0 && <><span className="cb-dot" aria-hidden /><TextButton sm muted data-ui="작업 목록 답할 것 더 보기" aria-expanded={turns} onClick={() => setTurns(!turns)}>{restLabel(turns, t(`답할 것 ${asks.left}개 더`, `${asks.left} more to answer`))}</TextButton></>}
            {toApp && <TextButton sm muted className="cb-app" data-ui="작업 현황 앱 전체" onClick={() => { go({ page: 'turns' }); onPick?.() }}>{t(`앱 전체 ${app} ›`, `Whole app ${app} ›`)}</TextButton>}
          </div>
        </div>,
        ...tail.flatMap((l, i) => [item(l, steps[tailAt + i]), i === lastTodo && restBtn])]}
      {work.loose.slice(hidden).map((s) => <LooseLine key={s.at} s={s} chat={chat} onPick={onPick} readonly={ro} />)}
      {work.loose.length > LOOSE_SHOWN && <TextButton sm muted className="cb-more" data-ui="작업 설명 정리 전 더 보기" aria-expanded={older} onClick={() => setOlder(!older)}>{restLabel(older, t(`정리 전 ${work.loose.length - LOOSE_SHOWN}개 더`, `${work.loose.length - LOOSE_SHOWN} more not sorted`))}</TextButton>}
      {done.length > 0 && <TextButton sm muted className="cb-more" data-ui="작업 설명 완료한 요청" aria-expanded={more} onClick={() => setMore(!more)}>{t(`완료한 요청 ${done.length}`, `Finished requests ${done.length}`)} {more ? '⌄' : '›'}</TextButton>}
      {more && done.map((l) => <WorkItem key={l.key} l={l} chat={chat} onPick={onPick} readonly={ro} />)}
    </section>
  )
}
