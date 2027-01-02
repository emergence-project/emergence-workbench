import { LIBRARY_RID } from '@rw/core'
import { useEffect, useState, type ReactNode } from 'react'
import { api, canonApi, docsApi, undoDocs, type DocMoveBreak, type DocMovePlaces, type DocMovePlan, type DocMoveTo, type NoteDoc, type NoteToDocPlan } from './api'
import { CANON_HINT, MOVE_REVIEWED, useCanonRefresh } from './canon'
import { flash, type FlashAction } from './flash'
import { josa, plural, t } from './i18n'
import { Icon } from './icons'
import { MoveFrame, PlaceRow, Route, Tile, type MoveRow, type MoveStop } from './MoveFrame'
import { MoveText } from './MoveText'
import { noteGone } from './noteGone'
import { TASK_NOTE_LABEL } from './noteKinds'
import { studyChanged } from './studyData'
import { placeTag } from './studyModel'
import { STUDY_NOTE, studyPlaceName } from './studyNote'
import { Button } from './parts/Button'
import { cx } from './parts/cx'
import { LinkChip } from './parts/LinkChip'
import { go } from './router'

/**
 * 「옮기기…」 창 (12/28 사용자 결정 안 B, 두 칸): 왼쪽에서 받는 곳(프로젝트의 주제 · 라이브러리의 분류)을 고르면
 * 오른쪽에 링크를 고칠 노트 · 함께 옮기는 것 · 끊기는 링크를 보인다. 무엇이 바뀌는지는 서버의 계획(noteMove.ts)이 정한다.
 * 이 프로젝트의 주제를 고르면 「옮기고 확인함」으로 정본이 된다 (명세 156, 12/29에 「정본으로 옮기기」 창을 여기에 합침).
 */

const keyOf = (to: DocMoveTo) => `${to.rid}\n${to.group ?? ''}\n${to.task ?? ''}\n${to.study ?? ''}\n${to.onto ?? ''}`
const LIBRARY = () => t('지식 라이브러리', 'Knowledge library')
const STUDY = () => t('공부', 'Study')
const NO_TOPIC = () => t('주제 없음', 'No topic')
const NO_SUBJECT = () => t('분류 없음', 'No subject')
export const notesOf = (n: number) => t(`노트 ${n}`, plural(n, 'note'))
const has = (title: string, q: string) => title.toLowerCase().includes(q)

/** 프로젝트와 그 주제. 프로젝트가 찾는 말에 맞으면 주제를 모두, 주제가 맞으면 그 주제와 프로젝트를 보인다 */
export function projectRows(places: DocMovePlaces, find = ''): MoveRow[] {
  const q = find.trim().toLowerCase()
  return places.projects.flatMap((p) => {
    const own = has(p.title, q)
    const topics = p.topics.filter((x) => own || has(x.title, q))
    if (!own && !topics.length) return []
    const head: MoveRow = { key: `p:${p.rid}`, to: { rid: p.rid, group: null }, title: p.title, depth: 0, meta: notesOf(p.notes), project: true }
    const rows = topics.map((x): MoveRow => ({ key: `t:${p.rid}:${x.id}`, to: { rid: p.rid, group: x.id }, title: x.title, depth: 1, meta: notesOf(x.notes) }))
    return [head, ...rows, ...(own && p.topics.length ? [{ key: `n:${p.rid}`, to: { rid: p.rid, group: null }, title: NO_TOPIC(), depth: 1, meta: notesOf(p.loose) }] : [])]
  })
}

/** 라이브러리의 분류 나무 (위 분류 먼저). 분류를 쓰지 않는 라이브러리는 한 줄 */
export function libraryRows(places: DocMovePlaces, find = ''): MoveRow[] {
  const lib = places.library, q = find.trim().toLowerCase()
  if (!lib) return []
  const all: MoveRow[] = []
  const walk = (parent: string | undefined, depth: number) => {
    for (const s of lib.subjects) {
      if (s.parent !== parent || all.some((r) => r.to.group === s.id)) continue
      all.push({ key: `s:${s.id}`, to: { rid: LIBRARY_RID, group: s.id }, title: s.title, depth, meta: notesOf(s.notes) })
      walk(s.id, depth + 1)
    }
  }
  if (lib.enabled) walk(undefined, 0)
  all.push({ key: 's:', to: { rid: LIBRARY_RID, group: null }, title: all.length ? NO_SUBJECT() : LIBRARY(), depth: 0, meta: notesOf(all.length ? lib.loose : lib.notes) })
  return has(LIBRARY(), q) ? all : all.filter((r) => has(r.title, q))
}

/** 이 노트를 장에 적은 공부 (명세 175): 다듬는 공부이거나, 확인하지 않은 노트를 공부 노트로 돌릴 곳 */
export const studyRows = (places: DocMovePlaces, find = ''): MoveRow[] => (places.study ?? []).filter((s) => [s.title, STUDY()].some((x) => has(x, find.trim().toLowerCase())))
  .map((s) => ({ key: `b:${s.id}`, to: { rid: LIBRARY_RID, group: null, study: s.id }, title: s.title, depth: 0, meta: s.no ? placeTag(s) : '' }))

/** 사본이면 반영할 원래 개념노트 (명세 175): 맨 위의 한 줄 */
export const originalRows = ({ original }: DocMovePlaces, find = ''): MoveRow[] => (original && has(original.title, find.trim().toLowerCase())
  ? [{ key: `o:${original.doc}`, to: { rid: LIBRARY_RID, group: null, onto: original.doc }, title: original.title, depth: 0, meta: '' }] : [])

/** 찾지 않을 때 보이는 작업의 수: 작업이 많아도 아래의 주제와 분류가 밀려나지 않게 */
const TASKS_SHOWN = 5
/** 이 노트의 프로젝트에서 노트를 딸리게 할 작업 (명세 156 Q16). 닫은 작업과 나머지는 찾을 때만. more = 보이지 않은 수 */
export function taskRows(places: DocMovePlaces, find = ''): { rows: MoveRow[]; more: number } {
  const q = find.trim().toLowerCase(), rid = places.here.rid, own = has(t('작업', 'Tasks'), q)
  const all = places.tasks.filter((x) => (q ? own || has(x.title, q) : !x.closed || x.id === places.here.task))
  const shown = q ? all : [...all.filter((x) => x.id === places.here.task), ...all.filter((x) => x.id !== places.here.task)].slice(0, TASKS_SHOWN)
  return { rows: shown.map((x) => ({ key: `w:${x.id}`, to: { rid, group: null, task: x.id }, title: x.title, depth: 0, meta: notesOf(x.notes) })), more: all.length - shown.length }
}

export const spaceTitle = (places: DocMovePlaces, rid: string) => (rid === LIBRARY_RID ? LIBRARY() : places.projects.find((p) => p.rid === rid)?.title ?? rid)
/** 주제 · 작업 · 분류의 이름. 분류를 쓰지 않는 라이브러리에는 없다 */
function groupTitle(places: DocMovePlaces, { rid, group: picked, task, onto }: DocMoveTo): string | null {
  const group = onto ? places.original?.group ?? null : picked
  if (task) return places.tasks.find((x) => x.id === task)?.title ?? task
  if (rid === LIBRARY_RID && !places.library?.enabled) return null
  if (rid === LIBRARY_RID) return group ?places.library?.subjects.find((s) => s.id === group)?.title ?? group : NO_SUBJECT()
  return group ? places.projects.find((p) => p.rid === rid)?.topics.find((x) => x.id === group)?.title ?? group : NO_TOPIC()
}

/** 공부의 이름과 몇째 장: 「Graph Theory 3장」 */
const studyTitle = (places: DocMovePlaces, id: string) => { const s = places.study?.find((x) => x.id === id); return s ? studyPlaceName(s) : id }
const placeTitle = (places: DocMovePlaces, to: DocMoveTo) => (to.study ? `${STUDY()} › ${studyTitle(places, to.study)}` : [spaceTitle(places, to.rid), groupTitle(places, to)].filter(Boolean).join(' › '))

/** 그 자리에 있는 노트의 종류 */
const noteKind = ({ rid, task, study }: DocMoveTo) => (study ? STUDY_NOTE() : rid === LIBRARY_RID ? t('개념노트', 'Concept note') : task ? TASK_NOTE_LABEL : t('연구노트', 'Research note'))
/** 같은 곳 안에서 옮길 때 바뀌는 것 */
function withinText(places: DocMovePlaces, to: DocMoveTo): string {
  const { here } = places
  if (to.onto) return t('사본의 글이 개념노트에 들어가고 ✓와 오늘 날짜가 남습니다. 사본은 휴지통으로 갑니다. 개념노트를 가리키는 링크는 그대로입니다', 'The text of the copy goes into the concept note, which gets ✓ and today\'s date. The copy goes to the trash. Links to the concept note stay as they are')
  if (to.study) return t('개념노트가 공부 노트로 돌아가고 지식에는 나오지 않습니다. 에이전트가 쓴 문단의 고침은 바로 반영됩니다. 링크는 그대로입니다', 'The concept note goes back to a study note and leaves Knowledge. Agent edits to agent paragraphs apply at once. Links stay as they are')
  if (here.study && to.rid === LIBRARY_RID) return t('공부 노트가 ✓ 개념노트가 되고 지식에 보입니다. 그 뒤 에이전트의 고침은 제안으로 옵니다', 'The study note becomes a ✓ concept note and shows in Knowledge. Agent edits then come as suggestions')
  if (to.rid === LIBRARY_RID) return t('분류만 바꿉니다. 링크는 그대로입니다', 'Only the subject changes. Links stay as they are')
  if (to.task && here.task) return t('노트가 이 작업의 「노트와 작업물」로 옮겨집니다. 링크는 그대로입니다', 'The note moves to this task\'s notes and outputs. Links stay as they are')
  if (to.task) return t('노트가 이 작업의 「노트와 작업물」에 놓이고 주제에서 빠집니다. 링크는 그대로입니다', 'The note goes to this task\'s notes and outputs and leaves its topics. Links stay as they are')
  if (here.task) return to.group ? t('노트가 주제에 놓입니다. 나온 작업은 노트 정보에 남고, 링크는 그대로입니다', 'The note goes to the topic. Its info keeps the task it came from. Links stay as they are') : t('노트를 작업에서 뗍니다. 링크는 그대로입니다', 'The note leaves the task. Links stay as they are')
  return t('주제만 바꿉니다. 링크는 그대로입니다', 'Only the topic changes. Links stay as they are')
}

/** 「운영 문서」의 자리 (명세 158 PR 3): 맨 위와 그 한 겹 폴더. folder = null이면 맨 위 */
const OPERATIONS = () => t('운영 문서', 'Operating documents')
export interface OpsRow { folder: string | null; title: string; docs: number }
export function opsRows(docs: readonly { folder: string | null }[], find = ''): OpsRow[] {
  const q = find.trim().toLowerCase(), folders = [...new Set(docs.flatMap((d) => d.folder ?? []))]
  const all = [null, ...folders].map((folder): OpsRow => ({ folder, title: folder ?? t('폴더 없음', 'No folder'), docs: docs.filter((d) => d.folder === folder).length }))
  return has(OPERATIONS(), q) ? all : all.filter((r) => r.folder !== null && has(r.title, q))
}
const opsPlace = (folder: string | null) => [OPERATIONS(), folder].filter(Boolean).join(' › ')

/** 운영 문서로 옮기면 없어지는 것 · 끊기는 링크 · 휴지통에 남는 것 (오른쪽 칸) */
export function OpsPlanView({ places, plan }: { places: DocMovePlaces; plan: NoteToDocPlan | null }) {
  if (!plan) return <p className="muted mv-wait">{t('바뀌는 것을 확인하는 중…', 'Checking what changes…')}</p>
  if (plan.refuse) return <p className="mv-refuse" role="alert">{plan.refuse}</p>
  const line = (icon: ReactNode, name: string, note: string) => <div key={name} className="mv-line"><span className="sr-icon" aria-hidden>{icon}</span><span className="mv-name">{name}</span><span className="muted">{note}</span></div>
  return (
    <>
      <p className="mv-wait">{t('에이전트가 이 글을 승인 없이 고칩니다. 내가 쓴 문단을 바꾸는 것은 제안으로 옵니다', 'Agents edit this text without approval. Changes to paragraphs you wrote come as suggestions')}</p>
      {(plan.checked || plan.task) && <Section title={t('없어지는 것', 'Lost in the move')}>
        {plan.checked && line(Icon.check, t('확인함', 'Reviewed'), t('운영 문서에는 확인이 없음', 'Operating documents have no review'))}
        {plan.task && line(Icon.task, t('나온 작업', 'Source task'), plan.task)}
      </Section>}
      {plan.links.length > 0 && <Section title={t('끊기는 링크', 'Links that break')} count={plan.links.length}>
        {plan.links.map((l) => <div key={`${l.rid}:${l.doc}`} className="mv-line"><span className="sr-icon" aria-hidden>{Icon.link}</span><span className="mv-name">{l.title}</span><span className="muted">{spaceTitle(places, l.rid)}</span></div>)}
      </Section>}
      {plan.files.length > 0 && <Section title={t('휴지통에 남는 파일', 'Files left in the trash')} count={plan.files.length}>
        {plan.files.map((f) => line(Icon.image, f, t('글에서 보이지 않음', 'Not shown in the text')))}
      </Section>}
      <PlanUnread unread={plan.unread} />
    </>)
}

/** 맨 위의 「지금 → 옮긴 뒤」: 어디에 있는 무슨 노트가 어디의 무슨 노트가 되는지. canon = 정본으로만 옮기는 창, ops = 받는 곳이 운영 문서일 때 그 폴더 */
export function MoveRoute({ places, to, title, canon, ops }: { places: DocMovePlaces | null; to: DocMoveTo | null; title: string; canon?: boolean; ops?: string | null | undefined }) {
  /** 공부 노트를 분류로 옮기면 확인함이 함께 적힌다 */
  const reviewed = !!to?.onto || (!!places?.here.study && to?.rid === LIBRARY_RID && !to.study)
  const stop = (at: DocMoveTo | null | undefined, kind: (at: DocMoveTo) => string): MoveStop | null => (places && at ? { rid: at.rid, study: !!at.study, space: spaceTitle(places, at.rid), place: placeTitle(places, at),
    what: <LinkChip kind={at.study ? 'draft' : at.rid === LIBRARY_RID ? 'concept' : 'manuscript'} title={title}>{kind(at)} · {title}</LinkChip> } : null)
  const opsStop = (at: DocMovePlaces, folder: string | null): MoveStop => ({ rid: at.here.rid, space: spaceTitle(at, at.here.rid), place: `${spaceTitle(at, at.here.rid)} › ${opsPlace(folder)}`,
    what: <LinkChip kind="manuscript" title={title}>{t('운영 문서', 'Operating document')} · {title}</LinkChip> })
  return <Route loading={!places} now={stop(places?.here, noteKind)} after={places && ops !== undefined ? opsStop(places, ops) : stop(to, canon ? () => t('✓ 정본', '✓ Canonical note') : reviewed ? () => t('✓ 개념노트', '✓ Concept note') : noteKind)} />
}

export const WHY: Record<DocMoveBreak, () => string> = {
  locked: () => t('잠긴 노트라 고치지 않음', 'Locked, so not changed'),
  section: () => t('노트는 열리지만 그 절로 가지 않음', 'Opens the note, but not that section'),
  block: () => t('블록이 보이지 않음', 'The block will not show'),
  list: () => t('개념노트 목록에서 빠짐', 'Removed from the list of concept notes'),
}

export const Section = ({ title, count, children }: { title: string; count?: number; children: ReactNode }) => (
  <section className="mv-sec"><div className="mv-h">{title}{count !== undefined && <span className="muted">{count}</span>}</div>{children}</section>)

/** 링크를 고칠 노트를 곳마다 묶어서 (주제 옮기기 창도 쓴다) */
export function PlanLinks({ places, links }: { places: DocMovePlaces; links: DocMovePlan['links'] }) {
  if (!links.length) return null
  return (
    <Section title={t('링크를 고칠 노트', 'Notes whose links change')} count={links.length}>
      {[...new Set(links.map((l) => l.rid))].map((rid) => <div key={rid} className="mv-place"><div className="mv-pname"><Tile rid={rid} title={spaceTitle(places, rid)} /><span>{spaceTitle(places, rid)}</span></div>
        <div className="mv-chips">{links.filter((l) => l.rid === rid).map((l) => <LinkChip key={l.doc} kind={rid === LIBRARY_RID ? 'concept' : 'manuscript'} title={l.title}>{l.title}</LinkChip>)}</div></div>)}
    </Section>)
}
export const PlanBreaks = ({ breaks }: { breaks: DocMovePlan['breaks'] }) => (breaks.length > 0 ? <Section title={t('끊기는 링크', 'Links that break')} count={breaks.length}>
  {breaks.map((b, i) => <div key={i} className="mv-line"><span className="sr-icon" aria-hidden>{b.why === 'locked' ? Icon.lock : Icon.link}</span><span className="mv-name">{b.title}</span><span className="muted">{WHY[b.why]()}</span></div>)}
</Section> : null)
export const PlanUnread = ({ unread }: { unread?: string[] }) => (unread?.length ? <p className="mv-wait">{t(`지금 열 수 없어 링크를 확인하지 못한 프로젝트: ${unread.join(', ')}`, `Not checked for links, because the project cannot be opened now: ${unread.join(', ')}`)}</p> : null)

/** 옮기면 바뀌는 것 (오른쪽 칸) */
export function MovePlanView({ places, to, plan }: { places: DocMovePlaces; to: DocMoveTo; plan: DocMovePlan | null }) {
  return (
    <>
      {plan && !plan.refuse && places.here.rid === to.rid && <p className="mv-wait">{withinText(places, to)}</p>}
      {plan && !plan.refuse && places.here.study && to.rid === LIBRARY_RID && !to.study && !to.onto && <p className="mv-wait">{t(`${studyTitle(places, places.here.study)}의 목록에 그대로 남고 체크됩니다. 링크는 그대로입니다`, `It stays in the list of ${studyTitle(places, places.here.study)} and gets checked. Links stay as they are`)}</p>}
      {!plan && <p className="muted mv-wait">{t('바뀌는 것을 확인하는 중…', 'Checking what changes…')}</p>}
      {plan?.refuse && <p className="mv-refuse" role="alert">{plan.refuse}</p>}
      {plan && !plan.refuse && <>
        <PlanLinks places={places} links={plan.links} />
        {(plan.pictures.length > 0 || plan.records > 0) && <Section title={t('함께 옮기는 것', 'Moved with the note')}>
          {plan.pictures.map((p) => <div key={p.name} className="mv-line"><span className="sr-icon" aria-hidden>{Icon.image}</span><span className="mv-name">{p.name}</span><span className="muted">{p.copy ? t('그림 · 다른 노트도 써서 복사', 'Figure · copied, other notes use it') : t('그림', 'Figure')}</span></div>)}
          {plan.records > 0 && <div className="mv-line"><span className="sr-icon" aria-hidden>{Icon.comment}</span><span>{t(`노트에 단 기록 ${plan.records}`, plural(plan.records, 'record'))}</span></div>}
        </Section>}
        <PlanBreaks breaks={plan.breaks} />
        <PlanUnread unread={plan.unread} />
        {!plan.links.length && !plan.pictures.length && !plan.records && !plan.breaks.length && places.here.rid !== to.rid && <p className="muted mv-wait">{t('이 노트를 가리키는 링크와 함께 옮길 그림이 없습니다', 'No links point to this note, and it has no figures to move')}</p>}
      </>}
    </>
  )
}

/** 옮긴 노트를 연다 */
export const openDoc = (rid: string, doc: string) => go(rid === LIBRARY_RID ? { page: 'library', topic: doc } : { page: 'part', rid, file: doc })

/** 되돌린 뒤의 알림 글. skipped = 그 뒤에 또 바뀌어 그대로 둔 노트 */
export const undoneText = (skipped: string[]) => (skipped.length
  ? t(`되돌렸습니다. 그 뒤에 바뀐 ${skipped.length}개는 그대로 두었습니다: ${skipped.join(', ')}`, `Undone. ${skipped.length} changed since then and stay as they are: ${skipped.join(', ')}`)
  : t('되돌렸습니다', 'Undone'))

/** 알림의 「되돌리기」: 옮기기와 제목 바꾸기가 함께 쓴다. 그사이 또 고친 노트는 그대로 두고 이름을 알린다 */
export function undoAction(undo: string, onBack: (at: { rid: string; doc: string }) => void): FlashAction {
  return { label: t('되돌리기', 'Undo'), run: () => void undoDocs(undo).then((r) => {
    onBack(r)
    flash(undoneText(r.skipped))
  }, (e: Error) => flash(e.message, undefined, { error: true })) }
}

export function MoveNoteDialog({ rid, note, keep, canon, onClose, onMoved, onUndone }: {
  rid: string; note: Pick<NoteDoc, 'doc' | 'title'>
  /** 「지식에 넣기…」로 열었다: 적어 둔 분류가 없으면 지식 라이브러리를 먼저 고른다 (명세 175 PR 4) */
  keep?: boolean
  /** 「정본으로 옮기기」로 열었다: 이 프로젝트의 주제만 보이고 「옮기고 확인함」만 둔다 */
  canon?: boolean
  onClose(): void
  /** 옮긴 뒤: other면 노트가 다른 곳으로 갔다 (연 화면을 닫고 새 자리를 연다) */
  onMoved(at: { rid: string; doc: string }, other: boolean): void
  onUndone(at: { rid: string; doc: string }, other: boolean): void
}) {
  const refresh = useCanonRefresh(rid)
  const [places, setPlaces] = useState<DocMovePlaces | null>(null)
  const [find, setFind] = useState('')
  const [to, setTo] = useState<DocMoveTo | null>(null)
  const [plan, setPlan] = useState<DocMovePlan | null>(null)
  /** 창을 연 때 본문의 해시. 정본이 될 수 있는 노트에만 있다. 그 뒤에 본문이 바뀌었으면 서버가 확인함을 적지 않는다 */
  const [body, setBody] = useState<string | null>(null)
  /** 받는 곳으로 고른 운영 문서의 폴더 (null = 맨 위, undefined = 고르지 않음) */
  const [ops, setOps] = useState<string | null | undefined>(undefined)
  const [opsPlan, setOpsPlan] = useState<NoteToDocPlan | null>(null)
  const [opsDocs, setOpsDocs] = useState<{ folder: string | null }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** 계획을 다시 세울 차례 (옮기는 사이 노트가 바뀌었을 때) */
  const [round, setRound] = useState(0)
  const doc = note.doc
  const here = places ? keyOf(places.here) : '', inPlace = !!to && keyOf(to) === here
  useEffect(() => {
    docsApi(rid).movePlaces(doc).then((p) => {
      setPlaces(p)
      if (canon && p.here.group) setTo(p.here)
      // 공부 노트: 적어 둔 분류를 먼저 고른다 (명세 175)
      const own = p.polishing?.subject
      if (p.original) setTo({ rid: LIBRARY_RID, group: null, onto: p.original.doc })
      else if (own && p.library?.subjects.some((s) => s.id === own)) setTo({ rid: LIBRARY_RID, group: own })
      else if (keep) setTo({ rid: LIBRARY_RID, group: null })
    }, (e: Error) => setError(e.message))
    if (rid !== LIBRARY_RID) canonApi.bodies(rid, [doc]).then(([n]) => setBody(n && !n.no ? n.body : null), (e: Error) => setError(e.message))
  }, [rid, doc, canon, keep])
  useEffect(() => {
    setPlan(null)
    if (!to || inPlace) return
    let live = true
    docsApi(rid).movePreview(doc, to).then((p) => { if (live) setPlan(p) }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [rid, doc, to, inPlace, round])

  /** 공부 노트를 분류로 옮기거나 사본을 반영한다: 확인함을 함께 적는다 (명세 175) */
  const onto = to?.onto, promotes = !!onto || (!!places?.here.study && to?.rid === LIBRARY_RID && !to.study)
  /** 정본의 자리: 이 프로젝트의 주제 */
  const canBe = (at: DocMoveTo | null) => body !== null && !!at && at.rid === rid && at.group !== null && !at.task
  const ready = !busy && !!to && (inPlace || (!!plan && !plan.refuse))
  useEffect(() => { if (rid !== LIBRARY_RID) api.research(rid).operatingDocs().then((r) => setOpsDocs(r.docs), (e: Error) => setError(e.message)) }, [rid])
  useEffect(() => {
    if (ops === undefined) return
    let live = true
    setOpsPlan(null)
    api.research(rid).noteToDocPreview(doc, ops).then((p) => { if (live) setOpsPlan(p) }, (e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [rid, doc, ops, round])

  const pick = (next: DocMoveTo) => { setError(null); setOps(undefined); setTo(next) }
  const pickOps = (folder: string | null) => { setError(null); setTo(null); setOps(folder) }
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError(null)
    try { await work() } catch (e) { setError((e as Error).message); setRound((n) => n + 1) } finally { setBusy(false) }
  }
  const moveToOps = (folder: string | null) => run(async () => {
    if (!opsPlan || opsPlan.refuse) return
    const r = await api.research(rid).noteToDoc(doc, folder, opsPlan.plan), where = opsPlace(folder)
    onClose(); onMoved({ rid, doc: r.file }, true)
    flash(t(`"${r.title}" 노트를 「${where}」${josa(where, '로')} 옮겼습니다`, `Moved "${r.title}" to ${where}`), undoAction(r.undo, (at) => { noteGone(rid, { k: 'part', file: r.file }); onUndone(at, true) }))
  })
  const move = () => run(async () => {
    if (!to || !plan) return
    const r = await docsApi(rid).move(doc, to, plan.plan, promotes ? places?.polishing?.body : undefined), other = r.rid !== rid || !!onto
    const where = places ? placeTitle(places, to) : ''
    onClose(); onMoved(r, other)
    if (places?.here.study || to.study) studyChanged()
    flash((onto ? t(`"${r.title}" 개념노트에 반영하고 확인함으로 표시했습니다`, `Applied to the concept note "${r.title}" and marked it as reviewed`) : promotes ? t(`"${r.title}" 노트를 「${where}」의 확인한 개념노트로 옮겼습니다`, `Moved "${r.title}" to ${where} as a reviewed concept note`) : t(`"${r.title}" 노트를 「${where}」${josa(where, '로')} 옮겼습니다`, `Moved "${r.title}" to ${where}`)) + (r.links ? t(` · 노트 ${r.links}개의 링크를 고쳤습니다`, ` · fixed the links in ${plural(r.links, 'note')}`) : ''), undoAction(r.undo, (at) => {
      // 옮긴 자리를 연 탭은 닫는다: 그 파일은 이제 없다
      if (other && r.rid !== LIBRARY_RID) noteGone(r.rid, { k: 'part', file: r.doc })
      onUndone(at, other)
    }))
  })
  const moveReviewed = () => run(async () => {
    if (!to?.group || body === null) return
    const r = await canonApi.move(rid, { file: doc, topic: to.group, body }), where = places ? groupTitle(places, to) ?? '' : ''
    onClose(); refresh(); onMoved({ rid, doc: r.file }, false)
    flash(t(`"${r.title}" 노트를 「${where}」의 정본으로 옮겼습니다`, `Moved "${r.title}" to the canon of ${where}`), undoAction(r.undo, (at) => { refresh(); onUndone(at, false) }))
  })

  const row = (r: MoveRow) => {
    // 주제가 있는 프로젝트의 「주제 없음」은 제 줄이 따로 있다: 프로젝트 줄은 고른 표시를 하지 않는다
    const twin = r.project && !!places?.projects.find((p) => p.rid === r.to.rid)?.topics.length
    const at = keyOf(r.to) === here
    // 지금 자리도 정본의 자리면 고를 수 있다: 자리는 그대로 두고 확인함만 적는다
    return <PlaceRow key={r.key} r={r} here={!twin && at} on={!twin && !!to && keyOf(r.to) === keyOf(to)} disabled={at && !canBe(r.to)} onPick={pick} />
  }
  const opsRow = (r: OpsRow) => <button key={r.folder ?? ''} type="button" className={cx('sr-row', ops === r.folder && 'on')} aria-pressed={ops === r.folder} title={r.title} data-ui="옮길 운영 폴더" data-ui-item={r.folder ?? ''} onClick={() => pickOps(r.folder)}>
    <span className="sr-icon" aria-hidden>{Icon.folder}</span><span className="sr-title">{r.title}</span>
    <span className="sr-kind">{ops === r.folder ? <span className="sr-icon" aria-hidden>{Icon.check}</span> : t(`글 ${r.docs}`, plural(r.docs, 'document'))}</span></button>
  const opsList = places && opsDocs && !canon ? opsRows(opsDocs, find) : []
  const projects = places ? projectRows(places, find) : [], library = places && !canon ? libraryRows(places, find) : [], tasks = places && !canon ? taskRows(places, find) : { rows: [], more: 0 }
  // 노트가 없는 쪽을 먼저 보인다: 프로젝트 노트면 지식 라이브러리가 맨 위라 옮길 수 있음을 바로 안다
  const studies = { name: STUDY(), rows: places && !canon ? studyRows(places, find).map(row) : [] }
  const groups = [{ name: t('프로젝트', 'Projects'), rows: projects.map(row) }, { name: LIBRARY(), rows: library.map(row) }]
  const topics = { name: t('이 프로젝트의 주제', 'Topics in this project'), rows: projects.filter((r) => r.to.rid === rid && r.to.group !== null).map((r) => row({ ...r, depth: 0 })) }
  const canReview = canBe(to)
  return (
    <MoveFrame title={t('노트 옮기기', 'Move note')} ui="노트 옮기기" onClose={onClose} loading={!places} error={error}
      buttons={<>
        <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
        {(canon || canReview) && <Button primary={canon} data-ui="옮기고 확인함" disabled={!ready || !canReview} onClick={() => void moveReviewed()}>{busy && canon ? t('옮기는 중…', 'Moving…') : inPlace ? t('확인함으로 표시', 'Mark as reviewed') : MOVE_REVIEWED()}</Button>}
        {!canon && <Button primary data-ui="노트 옮기기 확인" disabled={ops !== undefined ? busy || !opsPlan || !!opsPlan.refuse : !ready || inPlace} onClick={() => void (ops !== undefined ? moveToOps(ops) : move())}>{busy ? t('옮기는 중…', 'Moving…') : ops !== undefined ? t('운영 문서로 옮기기', 'Move to operating documents') : onto ? t('반영하고 확인함', 'Apply and mark reviewed') : promotes ? MOVE_REVIEWED() : !to || to.rid === rid ? t('옮기기', 'Move') : to.rid === LIBRARY_RID ? t('지식 라이브러리로 옮기기', 'Move to the library') : t('이 프로젝트로 옮기기', 'Move to this project')}</Button>}
      </>}
      route={<MoveRoute places={places} to={to} title={note.title} canon={canon} ops={ops} />}
      find={find} onFind={setFind} placeholder={canon ? t('주제 찾기', 'Find a topic') : t('작업 · 프로젝트 · 주제 · 분류 찾기', 'Find a task, project, topic or subject')}
      groups={canon ? [topics] : [{ name: t('원래 개념노트', 'Original concept note'), rows: places ? originalRows(places, find).map(row) : [] }, { name: t('이 프로젝트의 작업', 'Tasks in this project'), rows: tasks.rows.map(row), ...(tasks.more > 0 && { more: t(`나머지 ${tasks.more}개는 이름으로 찾습니다`, `Search by name for ${tasks.more} more`) }) }, { name: OPERATIONS(), rows: opsList.map(opsRow) },
        // 공부 노트는 지식의 분류가 먼저다. 개념노트를 돌릴 공부는 맨 위에 (명세 175)
        ...(places?.here.study ? [...[...groups].reverse(), studies] : rid === LIBRARY_RID ? [studies, ...groups] : [...groups].reverse())]}>
      {places && ops !== undefined ? <OpsPlanView places={places} plan={opsPlan} /> : places && to ? inPlace ? <p className="mv-wait">{t('자리는 그대로이고 확인함만 적습니다', 'The note stays here and is only marked as reviewed')}</p> : <><MovePlanView places={places} to={to} plan={plan} />{onto && plan && <MoveText doc={doc} plan={plan} onSeen={() => setRound((n) => n + 1)} onError={setError} />}</>
        : !error && <p className="muted mv-wait">{t('옮길 곳을 고르면 바뀌는 링크와 함께 옮기는 것을 보입니다', 'Pick a place to see which links change and what moves with the note')}</p>}
      {(canon || canReview) && <p className="muted mv-wait" data-ui="정본 설명">{CANON_HINT()}</p>}
    </MoveFrame>
  )
}
