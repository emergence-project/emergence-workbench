/**
 * 작업 현황의 「작업 목록」 절 (12/24 명세 127 PR 2, 12/25 「작업 설명」에서 이름을 바꿈. data-ui 이름은 옛 이름 그대로): 그 대화가 직접 하는 일. 에이전트가 work_note로 적고, 걸린 것(「반영 전 n」)은 서버가 화면을 읽을 때 계산한다.
 * 줄은 관리하는 대화의 줄(WorkBoard.tsx)과 같은 틀(.cb-row)이다. 줄을 누르면 내 말(접은 원문) · 바꿀 것 · 완료 조건 · 건드릴 영역 · 둔 곳 · 링크가 펼쳐진다.
 * 진행 중인 작업과 다음 시작 전 작업 하나만 보이고, 나머지 시작 전 작업은 「나머지 n개 ›」에 접는다 (12/25 사용자 결정, workFold).
 * 차례는 사용자가 시작 전 줄의 ↑ · ↓로, 또는 줄을 제목째 끌어 정하고(12/26 사용자 결정, 키보드는 ⌥↑ · ⌥↓), 에이전트는 그 차례를 바꾸지 못한다.
 * 다른 컴퓨터의 대화는 읽기만 한다: 끌지 못하고 물어보기도 없다 (그 대화에는 입력란이 없다).
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentChatsApi, type WorkBoard, type WorkRow, type WorkSaid } from './api'
import { boardKey } from './centralBoard'
import { sendToChat } from './ChatChips'
import { flash } from './flash'
import { relativeTime } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton, TextButton } from './parts/Button'
import { go } from './router'
import { isSpecPath, SpecLink } from './specLink'
import { dropAt, freshness, LOOSE_SHOWN, looseAttach, movedOrder, restLabel, saidWords, staleFoot, staleLines, steppedOrder, WORK_STAGE, workAttach, workFold, workGroups, workShown, workSteps } from './workNoteRows'

type Move = { drag(id: string | null): void; over(id: string): void; drop(to: string): void; step(id: string, by: -1 | 1): void; can(id: string, by: -1 | 1): boolean; from: string | null; /** 놓을 자리: 이 줄의 앞이나 뒤 */ at?: { id: string; side: 'before' | 'after' } }

/** 펼친 줄의 칸 하나: 이름과 글 */
const Fact = ({ name, children }: { name: string; children: React.ReactNode }) => <><dt>{name}</dt><dd>{children}</dd></>

/** 내 말: 원문 그대로와 한 때. 요약이 맞는지는 사용자가 이것과 견주어 본다. 처음에는 「n개 보기 ›」 한 줄로 접는다 (12/26 사용자 결정) */
export function Said({ said, opened = false }: { said: WorkSaid[]; opened?: boolean }) {
  const [open, setOpen] = useState(opened), words = saidWords(said)
  if (!words.length) return null
  return (
    <Fact name={t('내 말', 'My words')}>
      <TextButton sm muted data-ui="작업 설명 내 말 보기" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t('접기 ⌄', 'Hide ⌄') : t(`${words.length}개 보기 ›`, `Show ${words.length} ›`)}</TextButton>
      {open && words.map((s) => <span key={s.at} className="cb-said" data-ui="작업 설명 내 말"><q>{s.text}</q> <span className="muted">{relativeTime(Date.parse(s.at))}</span></span>)}
    </Fact>
  )
}

/** 펼친 줄: 원본(명세 · 작업 노트 · 피드백 · PR)이 있으면 변경 · 완료 조건 · 건드릴 영역은 그 원본에 있어 여기 없다 (서버가 뺀다) */
export function Detail({ r, pick, onPick, onAsk }: { r: WorkRow; pick(to: () => void): () => void; onPick?(): void; onAsk?(): void }) {
  return (
    <div className="cb-detail" data-ui="작업 설명 자세히">
      <dl className="cb-facts">
        <Said said={r.said} />
        {r.change && <Fact name={t('변경', 'Changes')}>{r.change}</Fact>}
        {r.done && <Fact name={t('완료 조건', 'Done condition')}>{r.done}</Fact>}
        {r.areas && <Fact name={t('건드릴 영역', 'Areas')}>{r.areas}</Fact>}
        {r.place && <Fact name={t('위치', 'Location')}>{r.place}</Fact>}
        {r.spec && <Fact name={r.spec.startsWith('.agents/goals/') ? t('목표', 'Goal') : t('명세', 'Spec')}>{isSpecPath(r.spec) ? <SpecLink path={r.spec} onPick={onPick} /> : r.spec}</Fact>}
      </dl>
      <span className="cb-links" data-ui="작업 설명 링크">
        {r.pr && (r.pr.url
          ? <TextButton sm muted data-ui="대화 PR" href={r.pr.url} target="_blank" rel="noreferrer">PR #{r.pr.number} ›</TextButton>
          : <span className="muted">PR #{r.pr.number}</span>)}
        {r.feedback && <TextButton sm muted data-ui="작업 현황 피드백 보고서" onClick={pick(() => go({ page: 'feedback', key: r.feedback! }))}>{t('피드백 보고서 ›', 'Feedback report ›')}</TextButton>}
        {r.task && <TextButton sm muted data-ui="작업 현황 작업 노트" onClick={pick(() => go({ page: 'task', rid: r.task!.rid, task: r.task!.id }))}>{t('작업 노트 ›', 'Task note ›')}</TextButton>}
        {onAsk && <TextButton sm strong data-ui="작업 현황 물어보기" onClick={onAsk}>{t('물어보기 ›', 'Ask ›')}</TextButton>}
      </span>
    </div>
  )
}

/** 시작 전 작업의 ↑ · ↓: 「시작 전」 글자 자리에 둔다 (12/26 사용자 결정). 끝 줄에서도 줄이 맞도록 숨기지 않고 끈다. 옮길 곳이 아예 없으면(하나뿐) 없다 */
function MoveButtons({ r, move }: { r: WorkRow; move: Move }) {
  const up = move.can(r.id, -1), down = move.can(r.id, 1)
  if (!up && !down) return null
  return (
    <span className="cb-move">
      <IconButton sm muted disabled={!up} data-ui="작업 설명 위로" data-tip={t('위로', 'Move up')} aria-label={t(`${r.title} 위로`, `Move ${r.title} up`)} onClick={() => move.step(r.id, -1)}>{Icon.up}</IconButton>
      <IconButton sm muted disabled={!down} data-ui="작업 설명 아래로" data-tip={t('아래로', 'Move down')} aria-label={t(`${r.title} 아래로`, `Move ${r.title} down`)} onClick={() => move.step(r.id, 1)}>{Icon.down}</IconButton>
    </span>
  )
}

/** 작업 한 줄: 점 · 제목 · 단계, 아래에 설명 하나. 물어보기는 펼친 줄에 (12/26) */
function WorkLine({ r, chat, onPick, move, readonly, step }: { r: WorkRow; chat: string; onPick?(): void; move?: Move; readonly?: boolean; /** 이 줄의 점에서 이어지는 선 (workNoteRows.ts workSteps) */ step?: string }) {
  const [open, setOpen] = useState(false)
  const pick = (to: () => void) => () => { to(); onPick?.() }
  const stage = WORK_STAGE[r.stage], stale = r.stale?.map((s) => s.why).join(' · ')
  // 접힌 줄만 끈다: 펼친 줄의 글은 골라 복사할 수 있어야 한다
  const drag = move && !open
  // 시작 전은 속이 빈 점과 들여쓰기로 보이므로 글자를 적지 않는다 (12/26 사용자 결정). 읽기만 하는 대화는 ↑ · ↓가 없어 글자를 둔다
  const words = [(r.stage !== 'todo' || readonly) && stage.name(), stale && t('반영 전', 'not reflected')].filter(Boolean).join(' · ')
  return (
    <div className={['cb-item', step, move?.from === r.id && 'lifted', move?.at?.id === r.id && `drop-${move.at.side}`].filter(Boolean).join(' ')} data-ui="작업 설명 줄" data-ui-item={r.title}
      {...(drag && {
        draggable: true,
        onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.id); move.drag(r.id) },
        onDragEnd: () => move.drag(null),
      })}
      {...(move && { onDragOver: (e: React.DragEvent) => { move.over(r.id); if (move.at?.id === r.id) e.preventDefault() }, onDrop: (e: React.DragEvent) => { e.preventDefault(); move.drop(r.id) } })}>
      <div className="cb-row">
        <span className={`cb-mark ${stage.mark}`} role="img" aria-label={stage.name()} title={stage.name()} />
        <button className="cb-title" data-ui="작업 설명 줄 펼치기" title={[r.title, r.brief, move && t('끌어서 순서 바꾸기 (⌥↑ · ⌥↓)', 'Drag to reorder (⌥↑ · ⌥↓)')].filter(Boolean).join('\n')} aria-expanded={open} aria-keyshortcuts={move && 'Alt+ArrowUp Alt+ArrowDown'}
          onKeyDown={move && ((e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move.step(r.id, e.key === 'ArrowUp' ? -1 : 1) } })} onClick={() => setOpen(!open)}>{r.title}</button>
        <span className={stale ? 'cb-stage stale' : 'cb-stage'} title={stale}>{words}{r.stage === 'todo' && move && <MoveButtons r={r} move={move} />}</span>
        {/* 접힌 줄의 설명은 하나만: 진행 중은 지금 하는 일, 그 밖은 요청 (12/26) */}
        {r.brief && (open || !r.now || r.stage === 'done') && <span className="cb-brief">{r.brief}</span>}
        {r.now && r.stage !== 'done' && <span className="cb-now">{r.now}</span>}
        {open && <Detail r={r} pick={pick} onPick={onPick} onAsk={readonly ? undefined : pick(() => { void sendToChat(chat, workAttach(r)) })} />}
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
 * 「작업 목록」 절. 보일 것이 없으면(작업도, 정리 전인 말도, 걸린 것도 없음) 숨긴다.
 * chat = 이 작업 현황의 대화 (물어보기가 그 입력란에 붙이고, 차례를 그 대화에 적는다)
 */
export function WorkSection({ chat, work, onPick }: { chat: string; work: WorkBoard | undefined; onPick?(): void }) {
  const client = useQueryClient()
  const [why, setWhy] = useState(false), [more, setMore] = useState(false), [older, setOlder] = useState(false), [rest, setRest] = useState(false), [from, setFrom] = useState<string | null>(null), [over, setOver] = useState<string | null>(null)
  if (!workShown(work)) return null
  const { open, done } = workGroups(work), fresh = freshness(work), fold = workFold(open, rest), steps = workSteps(fold.shown, !rest && fold.rest.length > 0)
  // 정리 전인 말은 가장 새 것 몇 줄만 보이고 나머지는 접는다 (에이전트가 설명을 쓰지 않는 대화에서 이 절이 아래 절을 밀어내지 않게)
  const hidden = older ? 0 : Math.max(0, work.loose.length - LOOSE_SHOWN), ro = work.readonly
  const save = (order: string[] | undefined) => {
    if (!order) return
    agentChatsApi.workOrder(chat, order).then((b) => client.setQueryData(boardKey(chat), b), (e: Error) => flash(t(`차례를 바꾸지 못했습니다: ${e.message}`, `Could not change the order: ${e.message}`), undefined, { error: true }))
  }
  const move: Move | undefined = work.readonly || open.length < 2 ? undefined : {
    from, at: from && over ? dropAt(open, from, over) : undefined,
    drag: (id) => { setFrom(id); setOver(null) }, over: setOver,
    drop: (to) => { if (from && dropAt(open, from, to)) save(movedOrder(work, from, to)); setFrom(null); setOver(null) },
    step: (id, by) => save(steppedOrder(work, id, by)), can: (id, by) => !!steppedOrder(work, id, by),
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
      {fold.shown.map((r, i) => <WorkLine key={r.id} step={steps[i]} r={r} chat={chat} onPick={onPick} move={move} readonly={ro} />)}
      {fold.rest.length > 0 && <TextButton sm muted className={['cb-more', open[0]?.stage === 'doing' && 'under', !rest && 'to-here'].filter(Boolean).join(' ')} data-ui="작업 목록 나머지" aria-expanded={rest} onClick={() => setRest(!rest)}>{restLabel(rest, t(`나머지 ${fold.rest.length}개`, `${fold.rest.length} more`))}</TextButton>}
      {work.loose.slice(hidden).map((s) => <LooseLine key={s.at} s={s} chat={chat} onPick={onPick} readonly={ro} />)}
      {work.loose.length > LOOSE_SHOWN && <TextButton sm muted className="cb-more" data-ui="작업 설명 정리 전 더 보기" aria-expanded={older} onClick={() => setOlder(!older)}>{restLabel(older, t(`정리 전 ${work.loose.length - LOOSE_SHOWN}개 더`, `${work.loose.length - LOOSE_SHOWN} more not sorted`))}</TextButton>}
      {done.length > 0 && <TextButton sm muted className="cb-more" data-ui="작업 설명 완료한 요청" aria-expanded={more} onClick={() => setMore(!more)}>{t(`완료한 요청 ${done.length}`, `Finished requests ${done.length}`)} {more ? '⌄' : '›'}</TextButton>}
      {more && done.map((r) => <WorkLine key={r.id} r={r} chat={chat} onPick={onPick} readonly={ro} />)}
    </section>
  )
}
