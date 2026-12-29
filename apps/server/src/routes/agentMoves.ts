// 에이전트가 노트를 옮기고 제목을 바꾸는 길 (12/28, MCP note_move · note_rename): 화면의 「옮기기…」 · 제목 칸(routes/docs.ts)과 같은 코드를 쓴다 (noteMove.ts, docs.ts).
// 대화가 어디까지 고칠 수 있는지는 도구를 부를 때와 여기서 모두 판정한다 (agentNoteMove.ts, agentMoveLine.ts assertMayMove)
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import { LIBRARY_RID, topicKey } from '@rw/core'
import * as C from '@rw/core/contract/agentChats'
import * as M from '@rw/core/contract/agentMove'
import type { DocMovePlaces, DocMoveTo } from '@rw/core/contract/docs'
import { z } from 'zod'
import { commitAgentWrite, repoTopOf } from '../agentCommit.js'
import { scanConceptFiles } from '../conceptFiles.js'
import { parseBody, replies } from '../contract.js'
import { assertUnlocked, renameWithLinks } from '../docs.js'
import { t } from '../i18n.js'
import { listNotes, lockedTitleLinks, noteBody } from '../noteList.js'
import { moveNote, movePlaces, previewMove } from '../noteMove.js'
import { isOperatingFile } from '../operatingDocs.js'
import { assertStudyMoveByUser } from '../studyNotes.js'
import { WorkbenchError } from '../workbench.js'
import { collectWrites } from '../writeLog.js'
import type { RouteContext } from './context.js'
import { moveOperatingForAgent } from './operatingDocs.js'

/** 자리의 이름: 프로젝트 › 주제, 지식 라이브러리 › 분류 */
function placeName(places: DocMovePlaces, { rid, group, task }: DocMoveTo): string {
  if (rid === LIBRARY_RID) {
    const name = t('지식 라이브러리', 'Knowledge library'), lib = places.library
    return lib?.enabled ? `${name} › ${group === null ? t('분류 없음', 'No subject') : lib.subjects.find((s) => s.id === group)?.title ?? group}` : name
  }
  const p = places.projects.find((x) => x.rid === rid)
  if (task) return `${p?.title ?? rid} › ${places.tasks.find((x) => x.id === task)?.title ?? task}`
  return `${p?.title ?? rid} › ${group === null ? t('주제 없음', 'No topic') : p?.topics.find((x) => x.id === group)?.title ?? group}`
}

const MovedUndone = z.object({ chat: C.Chat, skipped: z.array(z.string()) }).strict()

export function registerAgentMoves(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, taskWbOf: wbOf, recordsRoot, opts } = ctx
  /**
   * 에이전트 이름으로 커밋할 저장소: 같은 프로젝트 · 라이브러리 안에서 주제나 분류만 바꾼 때만.
   * 다른 곳으로 옮긴 것은 화면의 「옮기기…」처럼 커밋하지 않고 사용자가 올리게 둔다: 새 저장소에는 견줄 앞 글이 없어 사용자가 커밋하지 않은 글까지
   * 에이전트의 것으로 올라가고, 사용자의 문단이 모두 에이전트 문단으로 보여 다음 고침이 제안을 거치지 않는다 (12/28 독립 검토)
   */
  const commitTop = async (rid: string, to: DocMoveTo): Promise<string | null> => {
    if (opts.agentCommits === false || opts.sandbox || to.rid !== rid) return null
    const root = rid === LIBRARY_RID ? registry.libraryPath : registry.get(rid).root
    return root ? repoTopOf(path.join(root, 'x')) : null
  }

  app.post('/api/agent-moves', replies(M.AgentMoved), async (req): Promise<M.AgentMoved> => {
    const body = parseBody(M.AgentMoveBody, req.body), { rid, doc, to, breaks, agent, chat } = body
    if (to.task) throw new WorkbenchError(403, t('노트를 작업에 딸리게 하는 것은 사용자가 「옮기기…」에서 합니다', 'Only the user puts an existing note into a task, with "Move…"'))
    assertStudyMoveByUser(registry.libraryPath, rid, doc, to)
    if (isOperatingFile(doc)) return moveOperatingForAgent(app, ctx, body)
    const chats = ctx.agentChats
    if (!chats) throw new WorkbenchError(404, t('대화가 없습니다', 'There is no conversation'))
    const mayMove = () => chats.assertMayMove(chat, { project: rid, file: doc, to_project: to.rid, to_group: to.group })
    mayMove()
    const index = ctx.conceptIndex()
    await index?.ready()
    const top = await commitTop(rid, to)
    // 여기부터 옮길 때까지 기다림이 없다: 계획과 옮기기 사이에 다른 요청이 끼지 않는다. 기다리는 사이 좁힌 권한도 지킨다
    mayMove()
    // 옛 경로로는 옮기지 않는다: 대화의 범위와 잡은 파일은 적힌 경로로 보므로, 지금 경로로 다시 부르게 한다
    if (rid === LIBRARY_RID) {
      // 대소문자를 가리지 않는 디스크에서는 다르게 적은 id로도 파일이 열린다
      if (!scanConceptFiles(registry.libraryPath).notes.some((n) => n.id.normalize('NFC') === doc.normalize('NFC'))) throw new WorkbenchError(404, t(`개념노트가 없음: ${doc}`, `No such concept note: ${doc}`))
    } else {
      const at = noteBody(wbOf(rid), doc).row.file
      if (at !== doc) throw new WorkbenchError(409, t(`이 노트의 지금 경로는 ${at}입니다. 그 경로로 다시 부르세요`, `This note is now at ${at}. Call again with that path`))
    }
    const move = { registry, place: { lib: registry.libraryPath, wbOf, recordsRoot }, index }
    const places = movePlaces(move, rid, doc), plan = previewMove(move, rid, doc, to)
    if (plan.refuse) throw new WorkbenchError(409, plan.refuse)
    if (plan.breaks.length && !breaks) {
      throw new WorkbenchError(409, `Not moved: ${plan.breaks.length} link(s) or list entries would break: ${plan.breaks.map((b) => `"${b.title}" (${b.why})`).join(', ')}. Tell the user what breaks. Only after they agree, call again with allow_breaks: true.`)
    }
    const { result: moved, writes } = collectWrites(() => moveNote(move, rid, doc, to, plan.plan))
    const from = { rid, doc, place: placeName(places, places.here) }, dest = { rid: moved.rid, doc: moved.doc, place: placeName(places, to) }
    // 옮긴 파일은 함께 커밋하거나 하지 않는다: 사람이 커밋하지 않은 고침이 섞이면 사람이 올릴 때 함께 올라간다
    if (top) void commitAgentWrite(top, writes.map((w) => ({ ...w, move: moved.undo })), agent, `move note ${moved.title}`).catch((e: unknown) => req.log.warn(e, '옮긴 노트 커밋 실패'))
    chats.noteMoved(chat, { title: moved.title, from, to: dest, links: plan.links, breaks: plan.breaks, undo: moved.undo })
    return { title: moved.title, from, to: dest, links: plan.links, pictures: plan.pictures.length, records: plan.records, breaks: plan.breaks, unread: plan.unread ?? [] }
  })

  /**
   * 프로젝트 노트의 제목 바꾸기 (MCP note_rename): 화면의 제목 칸(PATCH docs/head)과 같은 코드. 화면에서 바꾼 것처럼 커밋하지 않는다:
   * 링크가 바뀐 사용자의 문단이 에이전트의 것으로 올라가면 다음 고침이 제안을 거치지 않는다
   */
  app.post('/api/agent-renames', replies(M.AgentRenamed), async (req): Promise<M.AgentRenamed> => {
    const { rid, doc, title: want, breaks, chat } = parseBody(M.AgentRenameBody, req.body), title = want.replace(/\s+/g, ' ')
    const chats = ctx.agentChats
    if (!chats) throw new WorkbenchError(404, t('대화가 없습니다', 'There is no conversation'))
    chats.assertMayMove(chat, { project: rid, file: doc, title })
    if (rid === LIBRARY_RID) throw new WorkbenchError(400, 'This is a concept note: change its title with concept_edit (title). The old title stays as an alias.')
    const wb = wbOf(rid), { row } = noteBody(wb, doc)
    if (row.file !== doc) throw new WorkbenchError(409, t(`이 노트의 지금 경로는 ${row.file}입니다. 그 경로로 다시 부르세요`, `This note is now at ${row.file}. Call again with that path`))
    assertUnlocked(row)
    if (title === row.title) throw new WorkbenchError(409, t('제목이 이미 그렇습니다', 'The note already has this title'))
    // 다른 노트의 폴더 이름과 같아도 바꾸지 않는다: [[폴더 이름]]으로 그 노트에 가던 링크가 이 노트로 오게 된다 (제목이 폴더 이름보다 먼저다)
    const notes = listNotes(wb, true), twin = notes.find((r) => r.file !== doc && [r.title, r.id].some((x) => topicKey(x) === topicKey(title)))
    if (twin) throw new WorkbenchError(409, t(`같은 제목이나 폴더 이름의 노트가 있습니다: ${twin.file}`, `Another note has this title or folder name: ${twin.file}`))
    const cut = lockedTitleLinks(wb, doc, title).map((f) => ({ rid, doc: f, title: notes.find((r) => r.file === f)?.title ?? f }))
    if (cut.length && !breaks) {
      throw new WorkbenchError(409, `Not renamed: links in ${cut.length} locked note(s) would break: ${cut.map((b) => `"${b.title}"`).join(', ')}. Tell the user what breaks. Only after they agree, call again with allow_breaks: true.`)
    }
    const place = { lib: registry.libraryPath, wbOf, recordsRoot }, places = movePlaces({ registry, place, index: ctx.conceptIndex() }, rid, doc)
    const { saved, relinked } = renameWithLinks(place, rid, doc, { title }, row.hash)
    const links = relinked?.changed ?? [], at = { rid, doc, place: placeName(places, places.here) }
    chats.noteMoved(chat, { title: saved.title, was: row.title, from: at, to: at, links, breaks: cut.map((b) => ({ ...b, why: 'locked' as const })), undo: relinked?.undo ?? '' })
    return { rid, doc, title: saved.title, was: row.title, links, breaks: cut }
  })

  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/moved-undo', replies(MovedUndone), async (req) => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('옮긴 노트는 사용자만 되돌립니다. 에이전트 도구로는 하지 못합니다', 'Only the user undoes a move. An agent tool cannot'))
    const chats = ctx.agentChats
    if (!chats) throw new WorkbenchError(404, t('대화가 없습니다', 'There is no conversation'))
    const out = chats.undoMoved(req.params.id, parseBody(M.MovedUndoBody, req.body).line)
    ctx.conceptIndex()?.invalidate()
    return out
  })
}
