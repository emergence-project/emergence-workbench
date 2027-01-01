/**
 * 작업 현황의 「작업 목록」 절 (12/24 명세 127 PR 2, 12/25 「작업 설명」에서 이름을 바꿈. data-ui 이름은 옛 이름 그대로): 그 대화가 직접 하는 일과 맡긴 일.
 * 에이전트가 work_note로 적고, 상태는 맡은 대화의 지금 상태로 앱이 정한다 (12/27, workLines.ts). 걸린 것(「반영 전 n」)은 서버가 화면을 읽을 때 계산한다.
 * 맡은 대화가 하나면 설명 줄 끝의 「대화 열기 ›」로, 여럿이면 접는 상자(ChatsBox)로 그 대화에 간다.
 * 줄은 내 차례의 줄(WorkBoard.tsx)과 같은 틀(.cb-row)이다. 줄을 누르면 내 말(접은 원문) · 바꿀 것 · 완료 조건 · 건드릴 영역 · 둔 곳 · 링크가 펼쳐진다.
 * 시작한 작업과 다음 시작 전 작업 하나만 보이고, 나머지 시작 전 작업은 「나머지 n개 ›」에 접는다 (12/25 사용자 결정, workFold).
 * 차례는 사용자가 시작 전 줄의 ↑ · ↓로, 또는 줄을 제목째 끌어 정하고(12/26 사용자 결정, 키보드는 ⌥↑ · ⌥↓), 에이전트는 그 차례를 바꾸지 못한다.
 * 다른 컴퓨터의 대화는 읽기만 한다: 끌지 못하고 물어보기도 없다 (그 대화에는 입력란이 없다).
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type ChatBoard, type WorkBoard, type WorkSaid } from './api'
import { useChatList } from './AgentChatParts'
import { boardKey } from './centralBoard'
import { sendToChat } from './ChatChips'
import { flash } from './flash'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { go } from './router'
import { isSpecPath, SpecLink } from './specLink'
import { chatsLabel, DOTS_MAX, workLines, type LineChat, type Who, type WorkLine } from './workLines'
import { dropAt, freshness, LOOSE_SHOWN, looseAttach, movedOrder, restLabel, saidWords, staleFoot, staleLines, steppedOrder, workAttach, workFold, workGroups, workShown, workSteps } from './workNoteRows'

type Move = { drag(id: string | null): void; over(id: string): void; drop(to: string): void; step(id: string, by: -1 | 1): void; can(id: string, by: -1 | 1): boolean; from: string | null; /** 놓을 자리: 이 줄의 앞이나 뒤 */ at?: { id: string; side: 'before' | 'after' } }

/** 펼친 줄의 칸 하나: 이름과 글 */
const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => <><dt>{name}</dt><dd>{children}</dd></>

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
export function Detail({ l, spec: chatSpec, pick, onPick, onAsk }: { l: WorkLine; /** 맡은 대화의 명세 */ spec?: string; pick(to: () => void): () => void; onPick?(): void; onAsk?(): void }) {
  const r = l.row, one = l.chats.length === 1 ? l.chats[0]!.row : undefined
  const pr = r?.pr ?? one?.pr, feedback = r?.feedback ?? one?.feedback, task = r?.task ?? one?.task, spec = r?.spec ?? chatSpec
  return (
    <div className="cb-detail" data-ui="작업 설명 자세히">
      {(r || spec) && <dl className="cb-facts">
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
function WorkItem({ l, chat, onPick, move: moves, readonly, step }: { l: WorkLine; chat: string; onPick?(): void; move?: Move; readonly?: boolean; /** 이 줄의 점에서 이어지는 선 (workNoteRows.ts workSteps) */ step?: string }) {
  const [open, setOpen] = useState(false)
  const pick = (to: () => void) => () => { to(); onPick?.() }
  const id = l.move, move = id ? moves : undefined, one = l.chats.length === 1 ? l.chats[0]! : undefined
  // 접힌 줄만 끈다: 펼친 줄의 글은 골라 복사할 수 있어야 한다
  const drag = move && id && !open
  // 내가 차례를 바꾸는 시작 전 작업은 속이 빈 점과 들여쓰기로 보이므로 글자를 적지 않는다 (12/26 사용자 결정). 자리를 기다리는 일과 읽기만 하는 대화는 ↑ · ↓가 없어 글자를 둔다
  const words = [(l.group !== 'todo' || readonly || !id) && l.stage, l.late && l.stage !== t('반영 전', 'Not reflected') && t('반영 전', 'not reflected')].filter(Boolean).join(' · ')
  const noReport = one?.row.noReport && one.state !== 'done'
  const go1 = (to: string) => pick(() => go({ page: 'agent', id: to }))()
  // 물어보기: 앱이 만든 줄은 그 일을 맡은 대화의 입력란에, 작업은 이 대화의 입력란에 붙인다. 보내지는 않는다
  const ask = pick(() => { const to = !l.row && one ? one.id : chat; if (to !== chat) go({ page: 'agent', id: to }); void sendToChat(to, workAttach(l)) })
  const brief = !!l.brief && (open || !l.now || l.group === 'done'), now = !!l.now && l.group !== 'done'
  const link = one && <span className="cb-open"><TextButton sm muted data-ui="작업 현황 대화 열기" onClick={() => go1(one.id)}>{t('대화 열기 ›', 'Open conversation ›')}</TextButton></span>
  return (
    <div className={['cb-item', step, id && move?.from === id && 'lifted', id && move?.at?.id === id && `drop-${move.at.side}`].filter(Boolean).join(' ')} data-ui="작업 설명 줄" data-ui-item={l.title}
      {...(drag && {
        draggable: true,
        onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); move.drag(id) },
        onDragEnd: () => move.drag(null),
      })}
      {...(move && id && { onDragOver: (e: React.DragEvent) => { move.over(id); if (move.at?.id === id) e.preventDefault() }, onDrop: (e: React.DragEvent) => { e.preventDefault(); move.drop(id) } })}>
      <div className="cb-row">
        <span className={`cb-mark ${l.mark}`} role="img" aria-label={l.stage} title={l.stage} />
        <button className="cb-title" data-ui="작업 설명 줄 펼치기" title={[l.title, l.brief, move && t('끌어서 순서 바꾸기 (⌥↑ · ⌥↓)', 'Drag to reorder (⌥↑ · ⌥↓)')].filter(Boolean).join('\n')} aria-expanded={open} aria-keyshortcuts={move && 'Alt+ArrowUp Alt+ArrowDown'}
          onKeyDown={move && id ? (e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move.step(id, e.key === 'ArrowUp' ? -1 : 1) } } : undefined} onClick={() => setOpen(!open)}>{l.title}</button>
        <span className={['cb-stage', l.state === 'turn' && 'turn', l.stage === t('반영 전', 'Not reflected') && 'stale'].filter(Boolean).join(' ')} title={l.late}>{words}{l.group === 'todo' && move && id && <MoveButtons id={id} title={l.title} move={move} />}</span>
        {/* 접힌 줄의 설명은 하나만: 시작한 일은 지금 하는 일, 그 밖은 요청 (12/26). 맡은 대화가 하나면 그 오른쪽 끝에 「대화 열기 ›」 */}
        {brief && <span className={link && !now ? 'cb-brief short' : 'cb-brief'}>{l.brief}</span>}
        {link && !now && link}
        {now && <span className={link ? 'cb-now short' : 'cb-now'}>{l.now}</span>}
        {link && now && link}
        {noReport && <span className="cb-now"><Tag title={t('보고 없이 끝나 앱이 한 번 다시 부탁했지만 이번에도 보고가 없습니다', 'It ended without a report; the app asked once more and still got none')}>{t('보고 없음', 'No report')}</Tag></span>}
        {l.chats.length > 1 && <ChatsBox title={l.title} chats={l.chats} onOpen={go1} />}
        {open && <OpenDetail l={l} one={one?.id} pick={pick} onPick={onPick} onAsk={readonly ? undefined : ask} />}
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
 * chat = 이 작업 현황의 대화 (물어보기가 그 입력란에 붙이고, 차례를 그 대화에 적는다), who = 그 대화의 역할, turn = 그 대화 자신이 사용자의 답을 기다린다
 */
export function WorkSection({ chat, board, who = 'chat', turn, now, onPick }: { chat: string; board: ChatBoard | undefined; who?: Who; turn?: boolean; now?: number; onPick?(): void }) {
  const client = useQueryClient()
  const [why, setWhy] = useState(false), [more, setMore] = useState(false), [older, setOlder] = useState(false), [rest, setRest] = useState(false), [from, setFrom] = useState<string | null>(null), [over, setOver] = useState<string | null>(null)
  const lines = board ? workLines(board, { who, turn, now }) : []
  if (!lines.length && !workShown(board?.work)) return null
  // 작업 목록을 쓰기 전인 대화도 맡긴 대화가 있으면 앱이 만든 줄이 보인다
  const work: WorkBoard = board?.work ?? { rows: [], loose: [], turns: 0, stale: 0 }
  const { open, done } = workGroups(lines), fresh = freshness(work), fold = workFold(open, rest), steps = workSteps(fold.shown, !rest && fold.rest.length > 0)
  // 정리 전인 말은 가장 새 것 몇 줄만 보이고 나머지는 접는다 (에이전트가 설명을 쓰지 않는 대화에서 이 절이 아래 절을 밀어내지 않게)
  const hidden = older ? 0 : Math.max(0, work.loose.length - LOOSE_SHOWN), ro = work.readonly
  const save = (order: string[] | undefined) => {
    if (!order) return
    agentChatsApi.workOrder(chat, order).then((b) => client.setQueryData(boardKey(chat), b), (e: Error) => flash(t(`차례를 바꾸지 못했습니다: ${e.message}`, `Could not change the order: ${e.message}`), undefined, { error: true }))
  }
  const move: Move | undefined = work.readonly || open.filter((l) => l.move).length < 2 ? undefined : {
    from, at: from && over ? dropAt(open, from, over) : undefined,
    drag: (id) => { setFrom(id); setOver(null) }, over: setOver,
    drop: (to) => { if (from && dropAt(open, from, to)) save(movedOrder(lines, from, to)); setFrom(null); setOver(null) },
    step: (id, by) => save(steppedOrder(lines, id, by)), can: (id, by) => !!steppedOrder(lines, id, by),
  }
  return (
    <section className="cb-sec" data-ui="작업 설명">
      <h3>
        {t('작업 목록', 'Work list')} <span className="muted">{open.length}</span>
        {fresh && (fresh.stale
          ? <span className="cb-fresh stale"><TextButton inherit data-ui="작업 설명 반영 전" aria-expanded={why} onClick={() => setWhy(!why)}>{fresh.text} {why ? '⌄' : '›'}</TextButton></span>
          : <span className="cb-fresh" data-ui="작업 설명 최신">{fresh.text}</span>)}
      </h3>
      {why && work.stale > 0 && <StaleWhy work={work} />}
      {fold.shown.map((l, i) => <WorkItem key={l.key} step={steps[i]} l={l} chat={chat} onPick={onPick} move={move} readonly={ro} />)}
      {fold.rest.length > 0 && <TextButton sm muted className={['cb-more', open[0]?.group === 'on' && 'under', !rest && 'to-here'].filter(Boolean).join(' ')} data-ui="작업 목록 나머지" aria-expanded={rest} onClick={() => setRest(!rest)}>{restLabel(rest, t(`나머지 ${fold.rest.length}개`, `${fold.rest.length} more`))}</TextButton>}
      {work.loose.slice(hidden).map((s) => <LooseLine key={s.at} s={s} chat={chat} onPick={onPick} readonly={ro} />)}
      {work.loose.length > LOOSE_SHOWN && <TextButton sm muted className="cb-more" data-ui="작업 설명 정리 전 더 보기" aria-expanded={older} onClick={() => setOlder(!older)}>{restLabel(older, t(`정리 전 ${work.loose.length - LOOSE_SHOWN}개 더`, `${work.loose.length - LOOSE_SHOWN} more not sorted`))}</TextButton>}
      {done.length > 0 && <TextButton sm muted className="cb-more" data-ui="작업 설명 완료한 요청" aria-expanded={more} onClick={() => setMore(!more)}>{t(`완료한 요청 ${done.length}`, `Finished requests ${done.length}`)} {more ? '⌄' : '›'}</TextButton>}
      {more && done.map((l) => <WorkItem key={l.key} l={l} chat={chat} onPick={onPick} readonly={ro} />)}
    </section>
  )
}
