import fs from 'node:fs'
import path from 'node:path'
import { LIBRARY_RID, parseCardFigureRef, topicKey } from '@rw/core'
import type { DocMovePlaces, DocMoveTo, TopicMovePlan, TopicMoved } from '@rw/core/contract/docs'
import type { Topic, TopicPreview } from '@rw/core/contract/research'
import { applyChanges, bytesOf, changedMeanwhile, changesOf, keepUndo, type FileChange } from './fileChanges.js'
import { figureEntry, figureFile, FIGURES_META } from './figures.js'
import { t } from './i18n.js'
import { folderFiles, landing, placesFrom, planNotes, refuse, whyNotMovable, type MoveCtx, type Moving } from './noteMove.js'
import { COMMENTS_DIR } from './commentsRead.js'
import { dropTopicsFromNotes, headTopicIds, listNotes } from './noteList.js'
import { hasEntries, hasRecords, moveTopicRecords, recordTargetOf, topicTarget, type ChangeSet } from './noteMoveFiles.js'
import { metaText } from './noteMovePictures.js'
import { readWorld, sameNote, type WorldNote } from './noteWorld.js'
import { scanTasks } from './tasks.js'
import { assertNewTopic, copyTopicYaml, deleteTopic, readTopics, saveTopics, topicFiguresDir, topicIdOf, topicImageFile, topicsHash } from './topics.js'
import { TOPIC_YAML, WorkbenchError, type Workbench } from './workbench.js'
import { collectWrites } from './writeLog.js'

/**
 * 주제 옮기기 (2026-12-29 사용자 결정, 안 가): 주제와 그 노트를 통째로 다른 프로젝트로 옮긴다. 노트마다의 규칙은 노트 옮기기(noteMove.ts)와 같다.
 * - 함께 가는 것: 이 주제가 주 주제인 노트, 그 그림과 기록, 주제의 이름 · 설명 · 카드 · 주제에 단 기록. 있는 주제에 합치면 이름 · 설명 · 카드는 받는 주제의 것을 쓴다.
 * - 남는 것: 이 주제의 작업(계산 코드가 그 저장소에 있다), 주 주제가 다른 노트(이 주제에서만 빠진다).
 * - 노트 하나라도 옮길 수 없으면(잠김 · 검토하지 않은 고침 …) 아무것도 옮기지 않는다. 옮기다 실패해도 처음으로 되돌린다.
 */
const TOPICS_MAX = 100
/** 쓴 파일의 기록(writeLog.ts)이 내용을 담는 크기: 넘으면 되돌릴 수 없다 */
const FILE_MAX = 100 * 1024 * 1024

const topicOf = (wb: Workbench, tid: string): Topic => {
  const topic = readTopics(wb).find((x) => x.id === tid)
  if (!topic) throw new WorkbenchError(404, t(`없는 주제: ${tid}`, `No such topic: ${tid}`))
  return topic
}

/** 고를 수 있는 곳: 다른 프로젝트와 그 주제 (라이브러리에는 주제가 없다) */
export function topicMovePlaces(ctx: MoveCtx, rid: string, tid: string): DocMovePlaces {
  topicOf(ctx.place.wbOf(rid), tid)
  return { ...placesFrom(ctx, { rid, group: tid }), library: null }
}

interface PlannedTopic {
  plan: TopicMovePlan
  from: Workbench; dest: Workbench; topic: Topic
  /** 받는 주제의 id. made = 새로 만드는 주제 */
  tid: string; made: Topic | null
  set: ChangeSet; folders: string[]
  moving: Moving[]
}

function planTopic(ctx: MoveCtx, rid: string, tid: string, to: DocMoveTo): PlannedTopic {
  const { registry, place } = ctx
  if (rid === LIBRARY_RID || to.rid === LIBRARY_RID) throw new WorkbenchError(400, t('주제는 프로젝트 사이에서만 옮깁니다', 'A topic moves only between projects'))
  const from = place.wbOf(rid), topic = topicOf(from, tid)
  if (to.rid === rid) throw refuse('이미 이 프로젝트에 있습니다', 'The topic is already in this project')
  if (topic.parts.length || topic.manuscript) throw refuse('원고의 장을 묶은 주제는 옮기지 않습니다', 'A topic that groups manuscript chapters cannot be moved')
  const dest = place.wbOf(to.rid), there = readTopics(dest)
  if (to.group !== null) topicOf(dest, to.group)
  else {
    const same = there.find((x) => topicKey(x.title) === topicKey(topic.title))
    if (same) throw refuse(`같은 이름의 주제가 이미 있습니다. 「${same.title}」에 합치기를 고르세요`, `This project already has a topic with this name. Pick "Merge into ${same.title}"`)
    if (there.length >= TOPICS_MAX) throw refuse(`이 프로젝트의 주제가 이미 ${TOPICS_MAX}개입니다`, `This project already has ${TOPICS_MAX} topics`)
  }
  const newTid = to.group ?? freeTopicId(ctx, dest, to.rid, tid, there)

  const rows = listNotes(from, true), world = readWorld(registry, ctx.index, true)
  const blocked: TopicMovePlan['blocked'] = [], moving: Moving[] = [], taken = new Set<string>()
  const block = (n: WorldNote, why: TopicMovePlan['blocked'][number]['why'], e: unknown) => {
    if (!(e instanceof WorkbenchError)) throw e
    if (!blocked.some((b) => b.doc === n.doc)) blocked.push({ rid, doc: n.doc, title: n.title, why, message: e.message })
  }
  const mine = rows.filter((r) => r.topics[0] === tid), others = rows.filter((r) => r.topics.includes(tid) && r.topics[0] !== tid)
  for (const row of mine) {
    const note = world.projects.get(rid)?.notes.find((n) => sameNote(n, { rid, doc: row.file }))
    if (!note) throw changedMeanwhile()
    const no = whyNotMovable(ctx, note, world)
    if (!note.md) { block(note, 'other', refuse('LaTeX 노트는 옮기지 않습니다. 이 주제에서 빼면 나머지를 옮길 수 있습니다', 'LaTeX notes cannot be moved. Take it out of this topic to move the rest')); continue }
    if (no) block(note, no.why, no.error)
    try {
      const land = landing(ctx, world, note, { rid: to.rid, group: newTid }, { fresh: to.group === null, taken })
      taken.add(topicKey(land.came.id))
      moving.push({ note, land })
    } catch (e) { block(note, 'other', e) }
  }
  const p = planNotes(ctx, world, moving, to.rid, (n, e) => block(n, 'other', e))
  const records = p.records + moveTopicRecords(p.set, { root: place.recordsRoot(rid), tid }, { root: place.recordsRoot(to.rid), tid: newTid })
  const preview = to.group === null ? moveCard(ctx, p.set, { rid, from, topic }, { rid: to.rid, dest, tid: newTid }) : undefined
  const { preview: _p, ...rest } = topic
  const made: Topic | null = to.group === null ? { ...rest, id: newTid, ...(preview && { preview }) } : null
  // 고르기 전에 알린다: 저장할 수 없는 이름 · 설명, 되돌리기 기록에 담지 못하는 큰 파일
  if (made) assertNewTopic(made)
  const big = p.set.list().find((c) => Math.max(c.before?.length ?? 0, c.after?.length ?? 0) > FILE_MAX)
  if (big) throw refuse(`100MB가 넘는 파일이 있어 앱에서 옮기지 않습니다: ${path.basename(big.file)}`, `Not moved: this file is over 100 MB: ${path.basename(big.file)}`)
  // 남는 노트도 주제가 빠지면 폴더를 주 주제 아래로 옮길 수 있다 (dropTopicsFromNotes): 되돌리기 기록에 담지 못하는 파일이 있으면 미리 거절한다
  for (const r of others) {
    const dir = path.dirname(path.join(from.repo, r.file))
    if (!from.usesTopicFolders() || path.dirname(dir) === path.join(from.topicsDir, r.topics[0] ?? '')) continue
    const odd = folderFiles(dir).find((f) => { const st = fs.lstatSync(f); return !st.isFile() || st.size > FILE_MAX })
    if (odd) throw refuse(`「${r.title}」 노트의 폴더에 100MB가 넘는 파일이나 링크가 있어 옮기지 않습니다: ${path.basename(odd)}. 그 노트를 이 주제에서 먼저 빼 주세요`, `Not moved: the folder of the note "${r.title}" has a link or a file over 100 MB: ${path.basename(odd)}. Take that note out of this topic first`)
  }
  const mark = JSON.stringify([to, made ?? newTid, topicsHash(from), topicsHash(dest), others.map((r) => [r.file, r.hash])])
  return {
    from, dest, topic, tid: newTid, made, set: p.set, moving, folders: [...p.folders, path.join(dest.topicsDir, newTid)],
    plan: {
      plan: p.set.digest(mark), links: p.links.map(({ rid: r, doc, title }) => ({ rid: r, doc, title })), pictures: p.pictures, records, breaks: p.breaks,
      ...(world.unread.length && { unread: world.unread }), notes: mine.length, blocked,
      stays: { tasks: scanTasks(from).tasks.filter((x) => x.topic === tid).length, notes: others.map((r) => r.title) },
    },
  }
}

/** 받는 프로젝트에서 쓸 주제 id: 주제 · 주제 폴더 · 남은 카드 그림 · 남은 기록, 노트와 작업에 남은 옛 주제 id와 겹치지 않게 */
function freeTopicId(ctx: MoveCtx, dest: Workbench, rid: string, want: string, there: readonly Topic[]): string {
  const taken = [...there.map((x) => x.id), ...dest.topicFolders(), ...headTopicIds(dest), ...scanTasks(dest).tasks.flatMap((x) => x.topic ?? [])], root = ctx.place.recordsRoot(rid)
  for (;;) {
    const id = topicIdOf(want, taken)
    if (!hasRecords(root, topicTarget(id)) && !IMAGE_EXT.some((ext) => bytesOf(path.join(topicFiguresDir(dest), id + ext)))) return id
    taken.push(id)
  }
}
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp']

/** 새 주제의 카드. 공용 그림은 그대로 걸고, 프로젝트의 그림은 받는 프로젝트에 복사하고, 카드에만 올린 그림은 옮긴다. 이미 없는 그림은 뺀다 */
function moveCard({ registry }: MoveCtx, set: ChangeSet, was: { rid: string; from: Workbench; topic: Topic }, to: { rid: string; dest: Workbench; tid: string }): TopicPreview | undefined {
  const { preview } = was.topic
  if (!preview?.image) return preview
  const { image, ...rest } = preview, ref = parseCardFigureRef(image)
  const without = Object.keys(rest).length ? rest : undefined
  if (ref && ref.scope !== was.rid) return preview
  let abs: string
  try { abs = ref ? figureFile(registry, ref.id).abs : topicImageFile(was.from, was.topic.id) } catch { return without }
  const bytes = bytesOf(abs)
  if (!bytes) return without
  if (ref) {
    const at = path.join(to.dest.figuresDir, ref.file), now = set.planned(at)?.after ?? bytesOf(at)
    if (now && !now.equals(bytes)) throw refuse(`옮길 곳에 카드 그림과 이름이 같은 다른 그림이 있습니다: ${ref.file}`, `The destination has a different figure with the name of the card picture: ${ref.file}`)
    if (!now) {
      set.put(at, bytes)
      const meta = figureEntry(was.from.figuresDir, ref.file)
      if (meta) set.edit(path.join(to.dest.figuresDir, FIGURES_META), (raw) => metaText(raw, ref.file, meta))
    }
    return { ...rest, image: `figure:${to.rid}/${ref.file}` }
  }
  const at = path.join(topicFiguresDir(to.dest), to.tid + path.extname(abs).toLowerCase()), source = path.resolve(was.from.repo, image)
  set.put(at, bytes)
  const shared = readTopics(was.from).some((x) => x.id !== was.topic.id && x.preview?.image === image)
  if (path.dirname(source) === topicFiguresDir(was.from) && !shared) set.put(source, null)
  return { ...rest, image: path.relative(to.dest.repo, at).split(path.sep).join('/') }
}

export function previewTopicMove(ctx: MoveCtx, rid: string, tid: string, to: DocMoveTo): TopicMovePlan {
  try { return planTopic(ctx, rid, tid, to).plan } catch (e) {
    // 없는 주제(404)는 오류로, 옮기지 못하는 까닭은 창에 보인다
    if (e instanceof WorkbenchError && e.status !== 404) return { plan: '', refuse: e.message, links: [], pictures: [], records: 0, breaks: [], notes: 0, blocked: [], stays: { tasks: 0, notes: [] } }
    throw e
  }
}

export function moveTopic(ctx: MoveCtx, rid: string, tid: string, to: DocMoveTo, plan: string): TopicMoved {
  const p = planTopic(ctx, rid, tid, to), { from, dest, made } = p
  if (p.plan.plan !== plan) throw changedMeanwhile()
  if (p.plan.blocked.length) throw refuse(`먼저 풀어야 할 노트가 있어 옮기지 않았습니다: ${p.plan.blocked.map((b) => b.title).join(', ')}`, `Not moved. Clear these notes first: ${p.plan.blocked.map((b) => b.title).join(', ')}`)
  const { result, writes } = collectWrites((): { error: unknown } | null => {
    try {
      if (made) {
        const list = [...readTopics(dest), made]
        copyTopicYaml(from, tid, dest, made.id)
        saveTopics(dest, list)
      }
      applyChanges(p.set.list(), p.folders)
      deleteTopic(from, tid)
      dropTopicsFromNotes(from, [tid])
      return null
    } catch (error) { return { error } }
  })
  const modes = new Map(p.set.list().map((c) => [c.file, c.mode])), changes = changesOf(writes)?.map((c): FileChange => ({ ...c, mode: modes.get(c.file) ?? c.mode }))
  ctx.index?.invalidate()
  // 큰 파일과 링크는 계획에서 거절하므로 오지 않는 길이다. 되돌릴 수 없는 것을 되돌릴 수 있다고 하지 않는다
  if (!changes) throw new WorkbenchError(500, t('옮기는 사이 다른 곳에서 파일을 바꿔 되돌리기 기록을 만들지 못했습니다. 두 프로젝트의 파일을 확인해 주세요', 'Files changed elsewhere during the move, so it cannot be undone. Check the files of both projects'))
  if (result) {
    try { applyChanges(changes.map((c): FileChange => ({ ...c, before: c.after, after: c.before })), p.folders) } catch (e) { console.error('[topic-move] 되돌리지 못함', e) }
    throw result.error
  }
  const docs = new Set(p.moving.map((m) => m.land.came.doc))
  const records = ctx.place.recordsRoot(to.rid), commentDirs = [records, ctx.place.recordsRoot(rid)].map((r) => path.join(r, COMMENTS_DIR) + path.sep)
  const targets = [...p.moving.map((m) => ({ title: m.note.title, target: recordTargetOf(m.land.came) })), ...(made ? [{ title: made.title, target: topicTarget(made.id) }] : [])]
  const bare = targets.filter((x) => x.target && !hasEntries(records, x.target))
  return {
    rid: to.rid, tid: p.tid, title: made?.title ?? topicOf(dest, p.tid).title, docs: [...docs], links: p.plan.links.length,
    undo: keepUndo({
      changes, folders: p.folders, back: { rid, doc: '' }, names: namesOf(p, changes),
      // 옮긴 뒤 새 자리에서 고쳤거나 두 프로젝트의 주제 목록이 바뀌었으면 되돌리지 않는다: 반만 되돌리면 노트가 둘이 되거나 주제를 잃는다
      main: changes.filter((c) => (c.before === null && /\.(?:md|ya?ml)$/.test(c.file)) || path.basename(c.file) === TOPIC_YAML || commentDirs.some((d) => c.file.startsWith(d)) || c.file === from.researchPath || c.file === dest.researchPath).map((c) => c.file),
      check: () => {
        const added = made && listNotes(dest, true).find((r) => r.topics.includes(p.tid) && !docs.has(r.file))
        if (added) throw refuse(`옮긴 뒤 이 주제에 넣은 노트가 있어 되돌리지 않았습니다: ${added.title}`, `Not undone: this note was added to the topic after the move: ${added.title}`)
        if (made && scanTasks(dest).tasks.some((x) => x.topic === p.tid)) throw refuse('옮긴 뒤 이 주제에 만든 작업이 있어 되돌리지 않았습니다', 'Not undone: a task was made in the topic after the move')
        const noted = bare.find((x) => x.target && hasEntries(records, x.target))
        if (noted) throw refuse(`옮긴 뒤 단 기록이 있어 되돌리지 않았습니다: ${noted.title}`, `Not undone: a record was added after the move: ${noted.title}`)
      },
    }),
  }
}

/** 되돌리지 못할 때 보일 이름 */
function namesOf(p: PlannedTopic, changes: readonly FileChange[]): Map<string, string> {
  const notes = p.moving.flatMap(({ note, land }) => [[path.dirname(note.file), note.title], [land.folder, note.title]] as const)
  return new Map(changes.map((c) => {
    const note = notes.find(([dir]) => path.dirname(c.file) === dir)?.[1]
    const list = [p.from, p.dest].find((wb) => c.file === wb.researchPath)
    return [c.file, note ?? (list ? t(`「${list.readResearch().title}」의 주제 목록`, `Topic list of ${list.readResearch().title}`) : path.basename(c.file) === TOPIC_YAML ? p.topic.title : path.basename(c.file))]
  }))
}
