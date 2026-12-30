import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { agentEditsApi, type EditAttempt, type EditTarget } from './api'
import { plural, t } from './i18n'
import { Icon } from './icons'
import { LeftDrafts } from './LeftDrafts'
import { Banner } from './parts/Banner'
import { IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { AgentTag } from './parts/NameTag'
import { CanonCard, useCanonCards } from './AgentCanonCard'
import { useAgentEdits, useTopicsOverview } from './projectQueries'
import { qk } from './queries'
import { notesOf, openKeys } from './reviewItems'
import { ReviewNote } from './ReviewNote'
import { go } from './router'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { routeOfTarget } from './suggestionView'
import { localStamp, shortStamp } from './taskView'
import { useTasks } from './WorkTasks'

/**
 * 왼쪽 「수정 검토」 화면: 이 프로젝트의 노트에서 정할 제안을 노트마다 모아 본다 (12/28 사용자가 고른 시안, 오른쪽 「수정 검토」 칸과 같은 모양).
 * 노트마다 한 줄이고 첫 노트만 펼친다. 펼친 노트에는 전체 글과 바뀐 곳이 함께 있고, 바뀐 문단의 옆에 이유 · 댓글 · 단추가 있다 (ReviewNote.tsx). 노트들 아래에는 정본 후보가 있는 작업이 한 줄씩 있다 (명세 156 PR 4).
 * 이미 노트에 들어간 고침과 아직 넣지 않은 제안을 나누지 않는다. 확인된 노트에 대한 옛 쓰기 시도는 맨 아래 접은 한 줄이다.
 * 10/14 사용자 결정: 연구노트는 프로젝트마다 이 화면(#/r/<연구>/edits, rid를 넘김)에서 그 프로젝트 것만 본다. 모든 프로젝트를 모은 화면은 없다. 전역 #/review는 개념노트(scope=library)만 보인다.
 * (10/13 · 10/19부터 12/28까지는 검토할 노트의 표와, 고른 노트의 바뀐 곳을 전 · 후 · 검토 세 칸으로 둔 표였다.)
 */
export function AgentEditsPage({ selected, rid, onSaved }: { selected?: string; rid?: string; onSaved(msg: string): void }) {
  const scope = rid ?? LIBRARY_SCOPE
  // 목록은 화면 캐시(사이드바 · 첫 화면의 수와 같은 키). 정한 뒤 다시 받으면 그 수도 함께 바뀐다
  const client = useQueryClient()
  const query = useAgentEdits(scope), list = query.data
  const notes = useMemo(() => (list ? notesOf(list) : []), [list])
  /** 처음에 펼친 노트: 주소가 고른 것, 없으면 첫 노트. 다 정해 목록에서 빠지면 그때의 첫 노트로 넘어간다 (목록의 차례만 바뀌면 그대로 둔다) */
  const [lead, setLead] = useState(selected)
  const leadKey = notes.some((n) => n.key === lead) ? lead : notes[0]?.key
  useEffect(() => { if (leadKey && leadKey !== lead) setLead(leadKey) }, [leadKey, lead])
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const box = useRef<HTMLDivElement>(null), ready = !!list
  useEffect(() => {
    if (!selected) return
    setLead(selected)
    setPicked((p) => ({ ...p, [selected]: true }))
    if (ready) [...box.current?.querySelectorAll<HTMLElement>('[data-note]') ?? []].find((el) => el.dataset.note === selected)?.scrollIntoView({ block: 'start' })
  }, [selected, ready])
  // 노트 폴더(workbench/topics/<주제>/…)의 주제 이름
  const topics = useTopicsOverview(rid ?? '', !!rid).data?.topics
  const topicOf = (tg: EditTarget) => {
    if (tg.kind === 'task') return t('작업', 'Task')
    const tid = tg.kind === 'note' ? /^workbench\/topics\/([^/]+)\//.exec(tg.file)?.[1] : undefined
    return tid && (topics?.find((x) => x.id === tid)?.title ?? tid)
  }
  const dismiss = async (a: EditAttempt) => {
    try { await agentEditsApi.dismissAttempt(a.key); void client.invalidateQueries({ queryKey: qk.agentEdits(scope) }) } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) }
  }
  const canon = useCanonCards(rid ?? '', !!rid)
  const total = notes.reduce((n, x) => n + x.count, 0), ofTasks = notes.filter((n) => n.target.kind === 'task').length, ofNotes = notes.length - ofTasks
  return (
    <Frame inProject={!!rid}>
      <section className="pane">
        <div className="scroll ae-page">
          <div className="ae-body" ref={box}>
            {query.error && <Banner danger>{query.error.message}</Banner>}
            {list && <LeftDrafts match={(tg) => (tg.kind === 'concept' ? !rid : tg.rid === rid)} open={openKeys(list.reviews, list.suggestions)} />}
            {notes.length > 0 && <p className="ae-sum">{[ofNotes > 0 && t(`노트 ${ofNotes}개`, plural(ofNotes, 'note')), ofTasks > 0 && t(`작업 ${ofTasks}개`, plural(ofTasks, 'task')), t(`제안 ${total}개`, plural(total, 'suggestion'))].filter(Boolean).join(' · ')}</p>}
            {list && !notes.length && !canon.length && <Empty>{t('지금 검토할 제안이 없습니다.', 'No suggestions to review right now.')}</Empty>}
            {notes.map((n) => {
              const open = picked[n.key] ?? n.key === leadKey
              return <ReviewNote key={n.key} note={n} scope={scope} topic={topicOf(n.target)} open={open} onToggle={() => setPicked((p) => ({ ...p, [n.key]: !open }))} />
            })}
            {rid && <CanonTasks rid={rid} cards={canon} />}
            {list && list.attempts.length > 0 && <Attempts list={list.attempts} onDismiss={(a) => void dismiss(a)} />}
          </div>
        </div>
      </section>
    </Frame>
  )
}

/** 프로젝트 안에서는 작업 화면 칸 하나(갈래 화면), 지식의 개념노트 검토는 따로 된 전체 화면 */
function Frame({ inProject, children }: { inProject: boolean; children: ReactNode }) {
  return inProject ? <div className="ws-doc" data-ui="고침 검토">{children}</div> : <main className="stage full" data-ui="고침 검토">{children}</main>
}

/** 정본으로 옮길 후보가 있는 작업마다 한 줄 (명세 156 PR 4). 펼치면 노트마다 후보 카드가 있다. 후보가 없는 작업은 나오지 않는다 */
function CanonTasks({ rid, cards }: { rid: string; cards: ReturnType<typeof useCanonCards> }) {
  const tasks = useTasks(rid).tasks, [open, setOpen] = useState<Record<string, boolean>>({})
  return [...new Set(cards.map((x) => x.card.task))].map((id) => {
    const mine = cards.filter((x) => x.card.task === id), on = !!open[id], title = tasks.find((x) => x.id === id)?.title ?? id
    const toggle = () => setOpen((o) => ({ ...o, [id]: !on })), fold = on ? t('접기', 'Collapse') : t('펼치기', 'Expand')
    return (
      <section key={id} className="ae-asks" data-ui="정본 후보가 있는 작업" data-ui-item={title}>
        <div className="rvn-head">
          <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={on} data-tip={fold} aria-label={`${fold} — ${title}`} onClick={toggle}>{on ? Icon.collapse : Icon.expand}</IconButton>
          <h2><TextButton inherit onClick={toggle}>{title}</TextButton></h2>
          <span className="sp" />
          <span className="rvn-n">{t(`정본 후보 ${mine.length}개`, mine.length === 1 ? '1 canon candidate' : `${mine.length} canon candidates`)}</span>
        </div>
        {on && <div className="ae-canon">{mine.map((x) => <CanonCard key={x.card.id} chat={x.chat} it={x.card} dock />)}</div>}
      </section>
    )
  })
}

/** 확인된 노트를 고치려던 요청: 명세 136 뒤로는 새로 생기지 않아 접은 한 줄로 둔다 */
function Attempts({ list, onDismiss }: { list: readonly EditAttempt[]; onDismiss(a: EditAttempt): void }) {
  const [open, setOpen] = useState(false)
  const name = t(`확인된 노트 수정 요청 ${list.length}개`, list.length === 1 ? '1 request to edit a reviewed note' : `${list.length} requests to edit reviewed notes`)
  return (
    <section className="ae-asks" data-ui="쓰기 요청">
      <div className="rvn-head">
        <IconButton sm className="tip-start" data-ui="펼치기 버튼" aria-expanded={open} data-tip={open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} aria-label={name} onClick={() => setOpen(!open)}>{open ? Icon.collapse : Icon.expand}</IconButton>
        <TextButton inherit onClick={() => setOpen(!open)}>{name}</TextButton>
      </div>
      {open && <>
        <p className="muted ae-hint">{t('사용자가 확인한 노트라 에이전트가 쓰지 않았습니다. 그 대화에서 허락하면 에이전트가 다시 씁니다.', 'The agent did not write because you reviewed this note. If you agree in that conversation, the agent writes again.')}</p>
        <ul className="ae-rows">
          {list.map((a) => (
            <li key={a.key} className="ae-row" data-ui="쓰기 요청 줄" data-ui-item={a.title}>
              <span className="turn-dot" aria-hidden />
              <TextButton className="ae-title" onClick={() => go(routeOfTarget(a.target))}>{a.title}</TextButton>
              {a.target.kind === 'note' && <span className="ae-where">{a.target.file}</span>}
              {a.summary && <span className="ae-what" title={a.summary}>{a.summary}</span>}
              <span className="ae-when">{a.agent && <><AgentTag by={a.agent} /> · </>}{shortStamp(localStamp(Date.parse(a.at)))}</span>
              <IconButton data-tip={t('목록에서 제거', 'Remove from list')} aria-label={t(`목록에서 제거 — ${a.title}`, `Remove from list: ${a.title}`)} onClick={() => onDismiss(a)}>{Icon.x}</IconButton>
            </li>
          ))}
        </ul>
      </>}
    </section>
  )
}
