import fs from 'node:fs'
import path from 'node:path'
import { appAddressOf, blockEmbeds, conceptFileNameOf, conceptFileOf, frontMatterEnd, LIBRARY_RID, linkName, nameMap, parseNoteBlocks, rewriteNoteLinks, topicKey, wikiLinkInner } from '@rw/core'
import type { DocMoveBreak, DocMovePlaces, DocMovePlan, DocMoveTo, DocMoved } from '@rw/core/contract/docs'
import YAML from 'yaml'
import { targetKey } from './agentEdits.js'
import { diffBlocks, splitBlocks } from './agentEditsDiff.js'
import { AgentEditStore } from './agentEditsStore.js'
import type { ConceptIndex } from './conceptIndex.js'
import { bodyHash, conceptTitleOf, isRecord, MEMO_SUFFIX, readConceptMd, setConceptSubjects, splitFrontmatter } from './conceptNotes.js'
import { assertUnlocked, type DocPlace } from './docs.js'
import { applyChanges, bytesOf, changedMeanwhile, changesOf, keepUndo, undoOfWrites } from './fileChanges.js'
import { newConceptMdId } from './libraryNotes.js'
import { slugOf } from './noteCopy.js'
import { noteBody, topicsOverview, writeNoteHead } from './noteList.js'
import { ChangeSet, dropFromList, dropFromStudy, hasRecords, moveRecords, recordTargetOf } from './noteMoveFiles.js'
import { planPictures, type MovedPictures } from './noteMovePictures.js'
import { allNotes, hrefTarget, linkView, readWorld, sameNote, targetOfNote, type World, type WorldNote } from './noteWorld.js'
import type { Registry } from './registry.js'
import { readSubjects, validateSubjects } from './subjects.js'
import { readTopics } from './topics.js'
import { NOTE_DIRS, NOTE_MD, WorkbenchError } from './workbench.js'
import { collectWrites } from './writeLog.js'
import { t } from './i18n.js'

/**
 * 노트 옮기기 (2026-12-28 사용자 결정, 안 B): 프로젝트의 주제나 지식 라이브러리의 분류로 옮기고, 링크 · 그림 · 기록을 함께 옮기고 고친다.
 * - 먼저 바뀔 파일을 모두 셈해 계획을 세운다(planMove). 화면은 그 계획을 보이고, 옮길 때 다시 세운 계획의 지문이 다르면 아무것도 하지 않는다(409).
 * - 링크의 보이는 글은 그대로 두고 가리키는 곳만 고친다. 푸는 규칙과 적는 규칙은 noteWorld.ts, 그림은 noteMovePictures.ts.
 * - 잠긴 노트의 글은 고치지 않고 끊기는 것(breaks)으로 알린다. 「확인함」 표시는 다시 적지 않는다 (conceptRelink.ts와 같다). 옮기는 노트 자신은 가리키는 곳만 바뀌므로 확인함을 잇는다.
 * - 같은 프로젝트 · 같은 라이브러리 안에서는 주제 · 분류만 바꾼다: 노트를 가리키는 주소와 이름이 그대로라 링크를 고칠 것이 없다.
 */
export interface MoveCtx { registry: Registry; place: DocPlace; index: ConceptIndex | null }

const refuse = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
const firstOf = (v: unknown): string | null => (Array.isArray(v) && typeof v[0] === 'string' ? v[0] : null)

/** 고를 수 있는 곳과 노트의 지금 자리 */
export function movePlaces({ registry, place, index }: MoveCtx, rid: string, doc: string): DocMovePlaces {
  const group = rid === LIBRARY_RID ? firstOf(readConceptMd(place.lib, doc).meta.subjects) : noteBody(place.wbOf(rid), doc).row.topics[0] ?? null
  const projects = registry.list().filter((r) => r.available).flatMap((r) => {
    try {
      const { topics, loose } = topicsOverview(registry.get(r.id)), listed = topics.map((x) => ({ id: x.id, title: x.title, notes: x.notes }))
      return [{ rid: r.id, title: r.title, notes: noteCount(registry, r.id), loose: loose.notes, topics: listed }]
    } catch { return [] }
  })
  const rows = place.lib && index ? index.subjects({}) : []
  const tree = readSubjects(place.lib)
  return {
    here: { rid, group }, projects,
    library: place.lib ? {
      enabled: tree.enabled, notes: index?.count() ?? 0, loose: rows.find((s) => s.subject === '')?.count ?? 0,
      subjects: tree.items.map((s) => ({ id: s.id, title: s.name, ...(s.parent && { parent: s.parent }), notes: rows.find((r) => r.subject === s.id)?.count ?? 0 })),
    } : null,
  }
}
const noteCount = (registry: Registry, rid: string) => registry.get(rid).ownNotes().length

type Break = DocMovePlan['breaks'][number]
interface Planned { set: ChangeSet; came: WorldNote; folders: string[]; links: WorldNote[]; pictures: MovedPictures['list']; records: number; breaks: Break[]; world: World }

/** 옮기지 못하는 노트인가 (받는 곳과 상관없이) */
function assertMovable({ registry, place }: MoveCtx, note: WorldNote, world: World): void {
  if (!note.md) throw refuse('LaTeX 노트는 옮기지 않습니다', 'LaTeX notes cannot be moved')
  if (note.locked) throw refuse('잠긴 노트입니다. 잠금을 먼저 풀어 주세요', 'This note is locked. Unlock it first')
  const wb = world.projects.get(note.rid)?.wb
  if (wb && fs.existsSync(wb.researchPath) && fs.readFileSync(wb.researchPath, 'utf8').includes(note.doc)) throw refuse('이 프로젝트의 메인 노트입니다. 메인 노트를 바꾼 뒤 옮겨 주세요', 'This is the main note of the project. Change the main note first')
  const key = targetKey(note.rid === LIBRARY_RID ? { kind: 'concept', id: note.id } : { kind: 'note', rid: note.rid, file: note.doc })
  const edits = new AgentEditStore(AgentEditStore.fileFor(registry.configDir, place.lib)).read(true)
  const open = edits.pending.some((p) => p.key === key && (p.after === undefined || diffBlocks(splitBlocks(p.base), splitBlocks(p.after)).length > 0)) || edits.suggestions?.some((s) => s.key === key)
  if (open) throw refuse('검토하지 않은 에이전트 고침이 있습니다. 먼저 검토해 주세요', 'This note has agent edits to review. Review them first')
}

/** 프로젝트에서 쓸 폴더 이름: 노트 폴더 · 남은 기록 · 다른 노트의 이름과 겹치지 않게 */
function freeFolder(ctx: MoveCtx, world: World, rid: string, want: string): string {
  const project = world.projects.get(rid)
  if (!project) throw new WorkbenchError(404, t('받는 프로젝트를 읽지 못했습니다', 'Could not read the destination project'))
  const names = nameMap(project.notes), records = ctx.place.recordsRoot(rid)
  for (let n = 1; ; n++) {
    const slug = n === 1 ? want : `${want}-${n}`
    const target = recordTargetOf({ rid, type: 'note', id: slug, doc: `x/${NOTE_MD}` })
    if (!project.wb.noteFolderTaken(slug) && !names.has(topicKey(slug)) && !(target && hasRecords(records, target))) return slug
  }
}

const isTitleLine = (line: string | undefined, title: string) => { const m = /^\s*#[ \t]+(.+?)\s*$/.exec(line ?? ''); return !!m?.[1] && topicKey(m[1]) === topicKey(title) }
const yamlOf = (text: string): Record<string, unknown> => { const v: unknown = YAML.parse(text); return isRecord(v) ? v : {} }

/** 받는 곳의 노트: 자리와 머리말 (본문의 링크는 아직 그대로) */
function landing(ctx: MoveCtx, world: World, note: WorldNote, to: DocMoveTo): { came: WorldNote; body: string; head: Record<string, unknown>; folder: string } {
  const { lib } = ctx.place
  const { fm, body } = splitFrontmatter(note.raw)
  const yamlFile = path.join(path.dirname(note.file), 'note.yaml')
  const { title: _t, name: _n, summary, description, locked: _l, topics: _to, ...kept } = note.rid === LIBRARY_RID ? fm : { ...fm, ...(fs.existsSync(yamlFile) ? yamlOf(fs.readFileSync(yamlFile, 'utf8')) : {}) }
  const about = description ?? summary
  // 첫 줄의 「# 제목」은 개념노트에만 둔다: 프로젝트 노트는 머리에 제목이 따로 있다
  const lines = body.split('\n'), at = lines.findIndex((l) => l.trim()), titled = at >= 0 && isTitleLine(lines[at], note.title)
  if (to.rid === LIBRARY_RID) {
    if (!lib) throw new WorkbenchError(404, t('공유 라이브러리가 설정되지 않았음', 'No shared library is set'))
    const title = conceptTitleOf(note.title)
    const taken = world.index?.resolve(title) ?? world.library.find((n) => topicKey(n.title) === topicKey(title))
    if (taken) throw refuse(`지식 라이브러리에 같은 이름의 노트가 있습니다: ${taken.title}`, `The library already has a note with this name: ${taken.title}`)
    const id = newConceptMdId(lib, title), file = path.join(lib, conceptFileOf(id))
    if (path.basename(file, '.md') !== conceptFileNameOf(title)) throw refuse(`지식 라이브러리에 같은 이름의 파일이 있습니다: ${conceptFileNameOf(title)}`, `The library already has a file with this name: ${conceptFileNameOf(title)}`)
    const subjects = to.group === null ? [] : validateSubjects(lib, [to.group])
    const aliases = Array.isArray(kept.aliases) ? kept.aliases.filter((a): a is string => typeof a === 'string') : []
    const { subjects: _s, ...rest } = kept
    return {
      came: { rid: to.rid, doc: id, id, type: 'concept', title, file, raw: '', md: true, locked: false, aliases },
      body: titled ? body : `# ${title}\n\n${body.replace(/^\s*\n/, '')}`,
      head: { title, ...(about ? { summary: about } : {}), ...(readSubjects(lib).enabled && { subjects }), ...rest }, folder: path.dirname(file),
    }
  }
  const project = world.projects.get(to.rid)
  if (!project) throw new WorkbenchError(404, t('받는 프로젝트를 읽지 못했습니다', 'Could not read the destination project'))
  const { wb } = project
  if (to.group !== null && !readTopics(wb).some((x) => x.id === to.group)) throw new WorkbenchError(400, t(`없는 주제: ${to.group}`, `No such topic: ${to.group}`))
  const same = nameMap(project.notes).get(topicKey(note.title))
  if (same) throw refuse(`받는 프로젝트에 같은 이름의 노트가 있습니다: ${same.title}`, `The destination project already has a note with this name: ${same.title}`)
  const id = freeFolder(ctx, world, to.rid, note.rid === LIBRARY_RID ? slugOf(note.title) : note.id)
  const inTopic = to.group !== null && wb.usesTopicFolders() && fs.existsSync(path.join(wb.topicsDir, to.group))
  const folder = path.join(inTopic && to.group !== null ? path.join(wb.topicsDir, to.group) : path.join(wb.root, NOTE_DIRS.note), id), file = path.join(folder, NOTE_MD)
  return {
    came: { rid: to.rid, doc: path.relative(wb.repo, file).split(path.sep).join('/'), id, type: 'note', title: note.title, file, raw: '', md: true, locked: false, aliases: [] },
    body: note.rid === LIBRARY_RID && titled ? lines.slice(at + 1).join('\n').replace(/^\s*\n/, '') : body,
    head: { name: note.title, ...(to.group !== null && { topics: [to.group] }), ...(note.type === 'calc' && { kind: 'calc' }), ...(about ? { description: about } : {}), ...kept }, folder,
  }
}

/** 노트 폴더에서 본문 · 머리말 · 그림이 아닌 파일. 프로젝트 사이는 함께 옮기고, 라이브러리로는 둘 자리가 없어 거절한다 */
function folderFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name)
    return e.name === '.DS_Store' ? [] : e.isDirectory() ? folderFiles(f) : [f]
  })
}
const FOLDER_MAX = 100 * 1024 * 1024

export function planMove(ctx: MoveCtx, rid: string, doc: string, to: DocMoveTo, fresh = false): Planned {
  const world = readWorld(ctx.registry, ctx.index, fresh)
  const note = allNotes(world).find((n) => sameNote(n, { rid, doc }))
  if (!note) throw new WorkbenchError(404, t(`노트가 아님: ${doc}`, `Not a note: ${doc}`))
  assertMovable(ctx, note, world)
  const land = landing(ctx, world, note, to), { came } = land
  const set = new ChangeSet(), folder = path.dirname(note.file)
  const breaks: Break[] = [], links: WorldNote[] = []
  const lost = (n: WorldNote, why: DocMoveBreak) => { if (!breaks.some((b) => b.rid === n.rid && b.doc === n.doc && b.why === why)) breaks.push({ rid: n.rid, doc: n.doc, title: n.title, why }) }

  const pictures = planPictures({ registry: ctx.registry, world, note, body: land.body, to: to.rid, noteDir: land.folder, set })
  const before = linkView(world), after = linkView(world, note, came)
  /** 노트 하나의 링크를 옮긴 뒤에도 같은 노트를 가리키게. sections = 절까지는 가지 못하는 링크가 생겼다 */
  const relink = (n: WorldNote, body: string): { body: string; sections: boolean } => {
    const at = n === note ? came : n
    let sections = false
    const address = (want: WorldNote, section: string) => {
      if (section && want.rid !== LIBRARY_RID) { sections = true; return appAddressOf(targetOfNote(want)) }
      return appAddressOf(targetOfNote(want)) + (section ? `#${encodeURIComponent(decode(section.slice(1)))}` : '')
    }
    const next = rewriteNoteLinks(body, {
      wiki: ({ embed, name, section, alias }) => {
        if (embed && section.startsWith('#^')) return null
        if (embed && n === note && pictures.has(name, true)) { const p = pictures.rename(name, true); return p === null ? null : `![[${p}${alias ? `|${alias}` : ''}]]` }
        if (embed && !section && pictures.figure(n.rid, name)) return null
        const was = before.wiki(n.rid, name)
        if (!was) return null
        const want = was === note ? came : was
        if (after.wiki(at.rid, name) === want) return null
        const shown = alias ?? linkName(name), as = after.name(at.rid, want)
        if (as !== null) return embed ? `![[${as}${section}]]` : `[[${wikiLinkInner(as, shown, section)}]]`
        return `[${shown.replace(/\[/g, '\\[')}](${address(want, section)})`
      },
      href: (src, image) => {
        if (image) return n === note ? pictures.rename(src, false) : null
        const hit = hrefTarget(world, n, src)
        if (!hit) return null
        const app = src.startsWith('#')
        if ('other' in hit) return n === note && !app ? appAddressOf(hit.other) : null
        if (hit.note !== note && (n !== note || app)) return null
        return address(hit.note === note ? came : hit.note, /^#[^#]*(#.*)$|^[^#]+(#.*)$/.exec(src)?.slice(1).find(Boolean) ?? '')
      },
    })
    return { body: next, sections }
  }

  // 다른 노트의 링크
  const wasConcept = note.rid === LIBRARY_RID
  const noteKeys = new Set([note.title, note.id, linkName(note.id), ...note.aliases].map(topicKey))
  for (const n of allNotes(world)) {
    if (n === note || !n.md) continue
    const start = frontMatterEnd(n.raw), old = n.raw.slice(start), out = relink(n, old)
    if (out.body !== old) {
      if (n.locked) lost(n, 'locked')
      else { set.edit(n.file, (raw) => raw.slice(0, frontMatterEnd(raw)) + out.body); links.push(n); if (out.sections) lost(n, 'section') }
    }
    if (!wasConcept || n.locked) continue
    // 개념노트를 id나 이름으로 고른 목록: 라이브러리를 떠나면 가리킬 것이 없어 뺀다
    const listed = n.rid === LIBRARY_RID
      ? set.edit(n.file, (raw) => { const end = frontMatterEnd(raw); return end ? dropRelated(raw, end, noteKeys) : raw })
      : set.edit(path.join(path.dirname(n.file), 'note.yaml'), (raw) => dropFromList(raw, 'concepts', (v) => v === note.id))
    if (listed) lost(n, 'list')
  }
  if (wasConcept) {
    for (const p of world.projects.values()) if (fs.existsSync(p.wb.researchPath) && set.edit(p.wb.researchPath, (raw) => dropFromList(raw, 'concepts', (v) => v === note.id))) breaks.push({ rid: p.rid, doc: 'research.yaml', title: p.title, why: 'list' })
    const study = path.join(ctx.place.lib ?? '', 'study')
    for (const f of ctx.place.lib && fs.existsSync(study) ? fs.readdirSync(study).filter((x) => x.endsWith('.yaml')) : []) {
      if (set.edit(path.join(study, f), (raw) => dropFromStudy(raw, note.id))) breaks.push({ rid: LIBRARY_RID, doc: `study/${f}`, title: t('공부 계획', 'Study plan'), why: 'list' })
    }
  }
  for (const n of brokenBlocks(world, note, to.rid)) lost(n, 'block')

  // 이 노트
  const own = relink(note, land.body)
  if (own.sections) lost(note, 'section')
  const checked = land.head.checked
  const head = isRecord(checked) && checked.hash === bodyHash(splitFrontmatter(note.raw).body) ? { ...land.head, checked: { ...checked, hash: bodyHash(own.body) } } : land.head
  const yaml = YAML.stringify(head, { lineWidth: 0 })
  set.put(came.file, came.rid === LIBRARY_RID ? `---\n${yaml}---\n${own.body}` : own.body)
  if (came.rid !== LIBRARY_RID) set.put(path.join(land.folder, 'note.yaml'), yaml)
  if (wasConcept) {
    if (fs.existsSync(note.file.replace(/\.md$/, MEMO_SUFFIX))) throw refuse('옛 메모 파일이 딸린 노트라 옮기지 않습니다', 'Not moved: this note has an old memo file')
    set.put(note.file, null)
  } else {
    const files = folderFiles(folder), gone = new Set(set.list().filter((c) => c.after === null).map((c) => c.file))
    const rest = files.filter((f) => f !== note.file && f !== path.join(folder, 'note.yaml') && !gone.has(f))
    if (came.rid === LIBRARY_RID && rest.length) throw refuse(`노트 폴더에 다른 파일이 있어 라이브러리로 옮기지 않습니다: ${rest.slice(0, 3).map((f) => path.basename(f)).join(', ')}`, `Not moved to the library: the note folder has other files: ${rest.slice(0, 3).map((f) => path.basename(f)).join(', ')}`)
    if (rest.reduce((sum, f) => sum + fs.lstatSync(f).size, 0) > FOLDER_MAX) throw refuse('노트 폴더가 100MB를 넘어 앱에서 옮기지 않습니다', 'Not moved: the note folder is over 100 MB')
    for (const f of rest) set.put(path.join(land.folder, path.relative(folder, f)), bytesOf(f), fs.lstatSync(f).mode & 0o777)
    for (const f of files) set.put(f, null)
  }
  const records = moveRecords(set, { root: ctx.place.recordsRoot(note.rid), note }, { root: ctx.place.recordsRoot(to.rid), note: came })
  return { set, came, links, pictures: pictures.list, records, breaks, world, folders: [...(wasConcept ? [] : [folder]), ...(came.rid === LIBRARY_RID ? [] : [land.folder])] }
}
const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

/** 머리말 related에서 뺀 파일 글 (end = 머리말의 끝) */
function dropRelated(raw: string, end: number, keys: ReadonlySet<string>): string {
  const { fmText } = splitFrontmatter(raw)
  if (fmText === null) return raw
  const next = dropFromList(fmText, 'related', (v) => keys.has(topicKey(linkName(v.trim().replace(/^\[\[|(?:[|#][^\]]*)?\]\]$/g, '')))))
  return next === fmText ? raw : `---\n${next.replace(/\n*$/, '\n')}---\n${raw.slice(end)}`
}

/** 옮긴 뒤 블록을 찾지 못하는 노트: 블록은 그 프로젝트의 노트와 라이브러리의 노트에서만 찾는다 (noteBlocks.ts) */
function brokenBlocks(world: World, note: WorldNote, to: string): WorldNote[] {
  const read = (n: WorldNote) => { const body = n.raw.slice(frontMatterEnd(n.raw)), blocks = parseNoteBlocks(body); return { labels: blocks.flatMap((b) => b.label ?? []), refs: [...blocks.flatMap((b) => b.refs), ...blockEmbeds(body).map((e) => e.ref)].map((r) => r.slice(-5)) } }
  const mine = read(note), labels = new Set(mine.labels), wants = new Set(mine.refs.filter((r) => !labels.has(r)))
  if (!labels.size && !wants.size) return []
  const sees = (from: string, block: string) => block === LIBRARY_RID || from === block
  const out: WorldNote[] = []
  for (const n of allNotes(world)) {
    if (n === note || !n.md) continue
    const it = read(n)
    if (sees(n.rid, note.rid) && !sees(n.rid, to) && it.refs.some((r) => labels.has(r))) out.push(n)
    if (sees(note.rid, n.rid) && !sees(to, n.rid) && it.labels.some((l) => wants.has(l)) && !out.includes(note)) out.push(note)
  }
  return out
}

/** 같은 곳 안에서 주제 · 분류만 바꾸는 옮기기의 지문 */
function groupPlan({ place }: MoveCtx, rid: string, doc: string, to: DocMoveTo): { plan: string; run(): { doc: string; title: string } } {
  const { group } = to
  if (rid === LIBRARY_RID) {
    const c = readConceptMd(place.lib, doc), old = c.meta.subjects.filter((x): x is string => typeof x === 'string')
    if ((old[0] ?? null) === group) throw refuse('이미 이 자리에 있습니다', 'The note is already here')
    assertUnlocked({ locked: c.meta.locked })
    const next = validateSubjects(place.lib, group === null ? [] : [group, ...old.slice(1).filter((x) => x !== group)])
    return { plan: `${c.hash}:${group ?? ''}`, run: () => { setConceptSubjects(place.lib, doc, next, c.hash); return { doc, title: c.meta.title } } }
  }
  const wb = place.wbOf(rid), { row } = noteBody(wb, doc)
  if ((row.topics[0] ?? null) === group) throw refuse('이미 이 자리에 있습니다', 'The note is already here')
  const topics = group === null ? [] : [group, ...row.topics.slice(1).filter((x) => x !== group)]
  return { plan: `${row.hash}:${group ?? ''}`, run: () => { const next = writeNoteHead(wb, row.file, { topics }, row.hash); return { doc: next.file, title: next.title } } }
}

export function previewMove(ctx: MoveCtx, rid: string, doc: string, to: DocMoveTo): DocMovePlan {
  const none = { links: [], pictures: [], records: 0, breaks: [] }
  try {
    if (to.rid === rid) return { plan: groupPlan(ctx, rid, doc, to).plan, ...none }
    const p = planMove(ctx, rid, doc, to)
    return { plan: planId(p, to), links: p.links.map(({ rid, doc, title }) => ({ rid, doc, title })), pictures: p.pictures, records: p.records, breaks: p.breaks, ...(p.world.unread.length && { unread: p.world.unread }) }
  } catch (e) {
    // 없는 노트(404)는 오류로, 옮기지 못하는 까닭은 창에 보인다
    if (e instanceof WorkbenchError && e.status !== 404) return { plan: '', refuse: e.message, ...none }
    throw e
  }
}
const planId = (p: Planned, to: DocMoveTo) => p.set.digest(`${to.rid}:${to.group ?? ''}`)

export function moveNote(ctx: MoveCtx, rid: string, doc: string, to: DocMoveTo, plan: string): DocMoved {
  if (to.rid === rid) {
    const g = groupPlan(ctx, rid, doc, to)
    if (g.plan !== plan) throw changedMeanwhile()
    const { result, writes } = collectWrites(() => g.run()), changes = changesOf(writes) ?? []
    ctx.index?.invalidate()
    return { rid, ...result, links: 0, undo: undoOfWrites(changes, { rid, doc }, result.title) }
  }
  const p = planMove(ctx, rid, doc, to, true)
  if (planId(p, to) !== plan) throw changedMeanwhile()
  const changes = p.set.list()
  applyChanges(changes, p.folders)
  ctx.index?.invalidate()
  const names = new Map(allNotes(p.world).map((n) => [n.file, n.title]))
  return { rid: p.came.rid, doc: p.came.doc, title: p.came.title, links: p.links.length, undo: keepUndo({ changes, folders: p.folders, main: p.came.file, back: { rid, doc }, names }) }
}
