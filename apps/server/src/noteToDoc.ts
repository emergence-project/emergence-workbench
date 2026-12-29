// 연구노트를 운영 문서로 옮긴다 (명세 158 PR 3). 사용자만 한다 (routes/projectDocs.ts).
// 본문은 제목 줄을 붙여 workbench/operations/에 두고, 노트 폴더(머리말 · 그림)는 휴지통에 둔다. 운영 문서에는 확인(✓)과 「나온 작업」이 없다.
// 다른 노트의 링크는 고치지 않고 먼저 보인다. 옮긴 글의 링크는 자리가 바뀌므로 노트 옮기기와 같이 앱 주소로 고친다.
import fs from 'node:fs'
import path from 'node:path'
import { appAddressOf, frontMatterEnd, LIBRARY_RID, rewriteNoteLinks, topicKey } from '@rw/core'
import type { NoteToDocMoved, NoteToDocPlan } from '@rw/core/contract/research'
import { readComments } from './commentsRead.js'
import { splitFrontmatter } from './conceptNotes.js'
import { createDoc, listSide } from './docFolders.js'
import { changedMeanwhile, changesOf, undoOfWrites } from './fileChanges.js'
import { hashOf } from './fsutil.js'
import { t } from './i18n.js'
import { noteBody } from './noteList.js'
import { folderFiles, refuse, whyNotMovable, type MoveCtx } from './noteMove.js'
import { recordTargetOf } from './noteMoveFiles.js'
import { trashNote } from './noteTrash.js'
import { allNotes, hrefTarget, linkView, readWorld, sameNote, targetOfNote, type World, type WorldNote } from './noteWorld.js'
import { RULE_FILE } from './projectFolders.js'
import { listTasks } from './tasks.js'
import { NOTE_MD, WorkbenchError } from './workbench.js'
import { collectWrites, trackedMove, type FileWrite } from './writeLog.js'

const FOLDER_MAX = 100 * 1024 * 1024

/** 이 노트를 가리키는 노트 */
function linkers(world: World, note: WorldNote): WorldNote[] {
  const view = linkView(world)
  return allNotes(world).filter((n) => {
    if (n === note || !n.md) return false
    let hit = false
    rewriteNoteLinks(n.raw.slice(frontMatterEnd(n.raw)), {
      wiki: ({ name }) => { hit ||= view.wiki(n.rid, name) === note; return null },
      href: (to) => { const at = hrefTarget(world, n, to); hit ||= !!at && 'note' in at && at.note === note; return null },
    })
    return hit
  })
}

function read(ctx: MoveCtx, rid: string, doc: string, folder: string | null, fresh = false) {
  if (rid === LIBRARY_RID) throw new WorkbenchError(400, t('개념노트는 운영 문서로 옮기지 않습니다', 'A concept note does not become an operating document'))
  const world = readWorld(ctx.registry, ctx.index, fresh), note = allNotes(world).find((n) => sameNote(n, { rid, doc }))
  if (!note) throw new WorkbenchError(404, t(`노트가 아님: ${doc}`, `Not a note: ${doc}`))
  const wb = ctx.place.wbOf(rid), { row } = noteBody(wb, doc), dir = path.dirname(note.file)
  const links = linkers(world, note), all = folderFiles(dir)
  const files = all.map((f) => path.relative(dir, f)).filter((f) => f !== NOTE_MD && f !== 'note.yaml')
  const task = row.task && (listTasks(wb).find((x) => x.id === row.task)?.title ?? row.task)
  const plan: NoteToDocPlan = {
    plan: hashOf(JSON.stringify([row.hash, note.raw, folder, row.review, task, files, links.map((n) => n.doc)])), checked: row.review !== undefined, ...(task && { task }),
    links: links.map((n) => ({ rid: n.rid, doc: n.doc, title: n.title })), files, ...(world.unread.length && { unread: world.unread }),
  }
  const target = recordTargetOf(note)
  const open = target ? readComments(ctx.place.recordsRoot(rid), target).comments.filter((c) => c.state !== null && c.state !== '끝냄').length : 0
  const no = whyNotMovable(ctx, note, world)?.error
    ?? (open ? refuse(`닫지 않은 기록이 ${open}개 있습니다. 먼저 끝내 주세요`, `This note has ${open} open record${open > 1 ? 's' : ''}. Close them first`) : undefined)
    ?? (all.reduce((sum, f) => sum + fs.lstatSync(f).size, 0) > FOLDER_MAX ? refuse('노트 폴더가 100MB를 넘어 앱에서 옮기지 않습니다', 'Not moved: the note folder is over 100 MB') : undefined)
  return { wb, world, note, row, plan, no }
}

export function previewNoteToDoc(ctx: MoveCtx, rid: string, doc: string, folder: string | null): NoteToDocPlan {
  const { plan, no } = read(ctx, rid, doc, folder)
  return no ? { ...plan, refuse: no.message } : plan
}

/** 본 계획(plan)과 다르면 아무것도 하지 않는다. writes = 커밋할 것 (휴지통에 둔 것은 뺀다) */
export function moveNoteToDoc(ctx: MoveCtx, rid: string, doc: string, folder: string | null, plan: string): { moved: NoteToDocMoved; writes: FileWrite[] } {
  const { wb, world, note, row, plan: now, no } = read(ctx, rid, doc, folder, true)
  if (no) throw no
  if (now.plan !== plan) throw changedMeanwhile()
  const { ms } = row
  if (!ms) throw refuse('옮길 수 없는 노트입니다', 'This note cannot be moved')
  const text = rewriteNoteLinks(splitFrontmatter(note.raw).body, {
    wiki: () => null,
    href: (to, image) => { const at = image || to.startsWith('#') ? null : hrefTarget(world, note, to); return at && appAddressOf('other' in at ? at.other : targetOfNote(at.note)) },
  }).replace(/^\s*\n/, '').replace(/^#[ \t]+(.+?)[ \t]*\n\s*/, (all, title: string) => (topicKey(title) === topicKey(note.title) ? '' : all))
  // 파일 이름은 노트 폴더의 이름을 잇는다. 이미 쓰는 이름이면 제목으로 짓는다
  const want = `${note.id}.md`, taken = (['rules', 'operations'] as const).some((s) => listSide(wb, s).some((d) => path.posix.basename(d.file).toLowerCase() === want.toLowerCase()))
  const { result, writes } = collectWrites(() => {
    // 새 글을 먼저 쓴다: 중간에 앱이 꺼져도 글이 사라지지 않게. 되돌리기 표도 첫 글을 옮긴 글로 본다
    const made = createDoc(wb, { side: 'operations', title: note.title, folder, body: text, ...(RULE_FILE.test(want) && !taken && { name: want }) })
    try { trashNote(wb, ms, new Date(), (from, to) => trackedMove(from, to, () => fs.renameSync(from, to))) } catch (e) { fs.rmSync(path.join(wb.repo, made.file)); throw e }
    return made
  })
  ctx.index?.invalidate()
  const trash = path.join(wb.root, '.trash') + path.sep
  return { moved: { ...result, undo: undoOfWrites(changesOf(writes) ?? [], { rid, doc }, result.title) }, writes: writes.filter((w) => !w.file.startsWith(trash)) }
}
