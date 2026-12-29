import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { topicMoveApi, type DocMovePlaces, type DocMoveTo, type TopicMovePlan } from './api'
import { failedSavers } from './autosave'
import { flash } from './flash'
import { josa, plural, t } from './i18n'
import { Icon } from './icons'
import { notesOf, PlanBreaks, PlanLinks, PlanUnread, Section, spaceTitle, Tile, undoAction, type MoveRow } from './MoveNote'
import { noteGone } from './noteGone'
import { Button } from './parts/Button'
import { cx } from './parts/cx'
import { Dialog } from './parts/Dialog'
import { FindBox } from './parts/FindBox'
import { go } from './router'

/**
 * 「주제 옮기기」 창 (12/29 사용자 결정 안 가): 노트 옮기기 창과 같은 모양으로, 주제와 그 노트를 통째로 다른 프로젝트로 옮긴다.
 * 프로젝트를 고르면 새 주제로, 그 아래 주제를 고르면 그 주제에 합친다. 먼저 풀어야 할 노트가 하나라도 있으면 옮기지 못한다 (서버 topicMove.ts).
 */

/** 프로젝트와 그 아래 「…에 합치기」. 지금 프로젝트는 자리만 보인다 */
export function topicRows(places: DocMovePlaces, find = ''): MoveRow[] {
  const q = find.trim().toLowerCase(), has = (title: string) => title.toLowerCase().includes(q)
  return places.projects.flatMap((p) => {
    const own = has(p.title), topics = p.rid === places.here.rid ? [] : p.topics.filter((x) => own || has(x.title))
    if (!own && !topics.length) return []
    return [{ key: `p:${p.rid}`, to: { rid: p.rid, group: null }, title: p.title, depth: 0, meta: t('새 주제로', 'As a new topic'), project: true },
      ...topics.map((x): MoveRow => ({ key: `t:${p.rid}:${x.id}`, to: { rid: p.rid, group: x.id }, title: t(`「${x.title}」에 합치기`, `Merge into "${x.title}"`), depth: 1, meta: notesOf(x.notes) }))]
  })
}
const topicTitle = (places: DocMovePlaces, { rid, group }: DocMoveTo) => places.projects.find((p) => p.rid === rid)?.topics.find((x) => x.id === group)

/** 맨 위의 「지금 → 옮긴 뒤」 */
export function TopicRoute({ places, to, title, notes }: { places: DocMovePlaces | null; to: DocMoveTo | null; title: string; notes: number }) {
  const stop = (label: string, at: DocMoveTo | null, what: string) => (
    <div className={cx('mv-stop', !at && 'unset')}>
      <span className="mv-stop-l">{label}</span>
      {places && at ? <>
        <span className="mv-stop-p"><Tile rid={at.rid} title={spaceTitle(places, at.rid)} /><b title={spaceTitle(places, at.rid)}>{spaceTitle(places, at.rid)}</b></span>
        <span className="mv-stop-t" title={what}>{what}</span>
      </> : <span className="muted">{places ? t('아래에서 옮길 곳을 고르세요', 'Pick a place below') : t('읽는 중…', 'Loading…')}</span>}
    </div>)
  const into = places && to?.group ? topicTitle(places, to) : undefined
  const after = into ? t(`주제 「${into.title}」 · 노트 ${into.notes} → ${into.notes + notes}`, `Topic "${into.title}" · ${into.notes} → ${plural(into.notes + notes, 'note')}`)
    : t(`새 주제 「${title}」 · 노트 ${notes}`, `New topic "${title}" · ${plural(notes, 'note')}`)
  return <div className="mv-route" data-ui="지금과 옮긴 뒤">
    {stop(t('지금', 'Now'), places?.here ?? null, t(`주제 「${title}」 · 노트 ${notes}`, `Topic "${title}" · ${plural(notes, 'note')}`))}
    <span className="mv-arrow" aria-hidden>{Icon.goto}</span>
    {stop(t('옮긴 뒤', 'After the move'), to, after)}
  </div>
}

const BLOCK = { locked: () => t('잠긴 노트', 'Locked note'), edits: () => t('검토하지 않은 에이전트 고침', 'Agent edits to review') }
const NOTE = Icon.manuscript
const line = (key: string, icon: ReactNode, name: string, more?: string) => (
  <div key={key} className="mv-line"><span className="sr-icon" aria-hidden>{icon}</span><span className="mv-name">{name}</span>{more && <span className="muted">{more}</span>}</div>)

/** 옮기면 바뀌는 것 (오른쪽 칸) */
export function TopicPlanView({ places, to, plan }: { places: DocMovePlaces; to: DocMoveTo; plan: TopicMovePlan | null }) {
  if (!plan) return <p className="muted mv-wait">{t('바뀌는 것을 확인하는 중…', 'Checking what changes…')}</p>
  if (plan.refuse) return <p className="mv-refuse" role="alert">{plan.refuse}</p>
  const copies = plan.pictures.filter((p) => p.copy).length, { stays } = plan
  return (
    <>
      {plan.blocked.length > 0 && <Section title={t('먼저 풀어야 할 노트', 'Notes to clear first')} count={plan.blocked.length}>
        {plan.blocked.map((b) => (b.why === 'other'
          ? <div key={b.doc} className="mv-block">{line(b.doc, NOTE, b.title)}<p className="muted">{b.message}</p></div>
          : line(b.doc, b.why === 'locked' ? Icon.lock : NOTE, b.title, BLOCK[b.why]())))}
      </Section>}
      <Section title={t('함께 옮기는 것', 'Moved with the topic')}>
        {line('notes', NOTE, notesOf(plan.notes), to.group === null ? t('주제의 이름 · 설명 · 카드도', 'With the topic name, description and card') : t('주제의 이름 · 설명 · 카드는 없어짐', 'The topic name, description and card are dropped'))}
        {plan.pictures.length > 0 && line('pictures', Icon.image, t(`그림 ${plan.pictures.length}`, plural(plan.pictures.length, 'figure')), copies ? t(`${copies}개는 다른 노트도 써서 복사`, `${copies} copied, other notes use ${copies === 1 ? 'it' : 'them'}`) : undefined)}
        {plan.records > 0 && line('records', Icon.comment, t(`노트와 주제에 단 기록 ${plan.records}`, `${plural(plan.records, 'record')} on the notes and the topic`))}
      </Section>
      <PlanLinks places={places} links={plan.links} />
      <PlanBreaks breaks={plan.breaks} />
      {(stays.tasks > 0 || stays.notes.length > 0) && <Section title={t(`${spaceTitle(places, places.here.rid)}에 남는 것`, `Stays in ${spaceTitle(places, places.here.rid)}`)}>
        {stays.tasks > 0 && line('tasks', Icon.task, t(`이 주제의 작업 ${stays.tasks}`, `${plural(stays.tasks, 'task')} of this topic`), t('계산 코드가 이 저장소에 있음', 'Their code is in this repository'))}
        {stays.notes.map((title, i) => line(`n${i}`, NOTE, title, t('주 주제가 다른 노트', 'Its main topic is another')))}
      </Section>}
      <PlanUnread unread={plan.unread} />
    </>
  )
}

export function MoveTopicDialog({ rid, topic, notes, files, onClose, onChanged }: {
  rid: string; topic: { id: string; title: string }
  /** 이 주제가 주 주제인 노트 수와 그 본문 파일 (옮긴 뒤 연 탭을 닫는다) */
  notes: number; files: string[]
  onClose(): void
  /** 옮겼거나 되돌렸다: 목록을 다시 읽는다 */
  onChanged(): void
}) {
  const [places, setPlaces] = useState<DocMovePlaces | null>(null)
  const [find, setFind] = useState('')
  const [to, setTo] = useState<DocMoveTo | null>(null)
  const [plan, setPlan] = useState<TopicMovePlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** 계획을 다시 세울 차례 (옮기는 사이 노트가 바뀌었을 때) */
  const [round, setRound] = useState(0)
  const tid = topic.id
  useEffect(() => { topicMoveApi(rid, tid).places().then(setPlaces, (e: Error) => setError(e.message)) }, [rid, tid])
  useEffect(() => {
    if (!to) return
    let live = true
    setPlan(null)
    topicMoveApi(rid, tid).preview(to).then((p) => { if (live) setPlan(p) }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [rid, tid, to, round])

  const blocked = plan?.blocked.length ?? 0, total = plan && !plan.refuse ? plan.notes : notes
  const move = async () => {
    if (!to || !plan || plan.refuse || blocked || busy) return
    if (failedSavers().length) return setError(t('저장하지 못한 글이 있어 옮기지 않았습니다. 저장 상태를 확인해 주세요.', 'Not moved: some text is not saved. Check the save status.'))
    setBusy(true); setError(null)
    try {
      const r = await topicMoveApi(rid, tid).move(to, plan.plan), where = places ? spaceTitle(places, r.rid) : r.rid
      onClose()
      // 옮긴 노트와 주제를 연 탭은 닫는다: 그 파일은 이제 없다
      for (const file of files) noteGone(rid, { k: 'part', file })
      noteGone(rid, { k: 'topic', tid })
      onChanged()
      go({ page: 'topic', rid: r.rid, tid: r.tid })
      flash(t(`주제 "${topic.title}"의 노트 ${r.docs.length}개를 「${where}」${josa(where, '로')} 옮겼습니다`, `Moved topic "${topic.title}" and ${plural(r.docs.length, 'note')} to ${where}`) + (r.links ? t(` · 노트 ${r.links}개의 링크를 고쳤습니다`, ` · fixed the links in ${plural(r.links, 'note')}`) : ''), undoAction(r.undo, () => {
        for (const file of r.docs) noteGone(r.rid, { k: 'part', file })
        if (to.group === null) noteGone(r.rid, { k: 'topic', tid: r.tid })
        onChanged()
        go({ page: 'topic', rid, tid })
      }))
    } catch (e) { setError((e as Error).message); setRound((n) => n + 1) } finally { setBusy(false) }
  }

  const row = (r: MoveRow) => {
    const isHere = r.to.rid === rid, on = !!to && r.to.rid === to.rid && r.to.group === to.group
    return (
      <button key={r.key} type="button" className={cx('sr-row', on && 'on')} style={{ '--mv-depth': r.depth } as CSSProperties} aria-pressed={on} disabled={isHere || busy} title={r.title} data-ui="옮길 곳" data-ui-item={r.key} onClick={() => { setError(null); setTo(r.to) }}>
        {r.project && <Tile rid={r.to.rid} title={r.title} />}
        <span className="sr-title">{r.title}</span>
        <span className="sr-kind">{isHere ? t('지금 자리', 'Now here') : on ? <span className="sr-icon" aria-hidden>{Icon.check}</span> : r.meta}</span>
      </button>)
  }
  const rows = places ? topicRows(places, find) : []
  return (
    <Dialog title={t('주제 옮기기', 'Move topic')} ui="주제 옮기기" className="mv-dialog" onClose={onClose}
      footer={<><span className="muted mv-undo" role="status">{blocked ? t(`노트 ${blocked}개를 풀면 ${total}개를 한 번에 옮깁니다`, `Clear ${plural(blocked, 'note')} to move all ${total} at once`) : t('옮긴 뒤 알림에서 되돌릴 수 있습니다', 'You can undo it from the notice after moving')}</span>
        <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
        <Button primary data-ui="주제 옮기기 확인" disabled={!plan || !!plan.refuse || blocked > 0 || busy} onClick={() => void move()}>{busy ? t('옮기는 중…', 'Moving…') : to?.group ? t('이 주제에 합치기', 'Merge into this topic') : t('이 프로젝트로 옮기기', 'Move to this project')}</Button></>}>
      <TopicRoute places={places} to={to} title={topic.title} notes={total} />
      <div className="mv-two">
        <div className="mv-left">
          <div className="mv-h">{t('옮길 곳 고르기', 'Pick a place')}</div>
          <FindBox slash={false} value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('프로젝트 · 주제 찾기', 'Find a project or topic')} aria-label={t('옮길 곳 찾기', 'Find where to move')} data-ui="옮길 곳 찾기" />
          <div className="mv-list" data-ui="옮길 곳 목록">
            {!places && !error && <p className="muted mv-wait">{t('읽는 중…', 'Loading…')}</p>}
            {rows.length > 0 && <div><div className="sr-head">{t('프로젝트', 'Projects')}</div>{rows.map(row)}</div>}
            {places && !rows.length && <p className="muted mv-wait">{t('맞는 곳이 없습니다', 'No match')}</p>}
          </div>
        </div>
        <div className="mv-right" data-ui="옮기면 바뀌는 것" aria-live="polite">
          <div className="mv-h">{t('옮기면 바뀌는 것', 'What changes')}</div>
          {error && <p className="mv-refuse" role="alert">{error}</p>}
          {places && to ? <TopicPlanView places={places} to={to} plan={plan} /> : !error && <p className="muted mv-wait">{t('옮길 곳을 고르면 함께 옮기는 것과 남는 것을 보입니다', 'Pick a place to see what moves with the topic and what stays')}</p>}
        </div>
      </div>
    </Dialog>
  )
}
