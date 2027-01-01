// 운영 문서 만들기와 목록, 에이전트가 운영 안에서 옮기기 (명세 158). 사용자가 화면에서 하는 일은 routes/projectDocs.ts다. 읽고 고치는 것은 노트와 같은 길이다 (routes/manuscript.ts, routes/agentEdits.ts)
import fs from 'node:fs'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import type { AgentMoved, AgentMoveBody } from '@rw/core/contract/agentMove'
import * as C from '@rw/core/contract/research'
import { commitAgentWrite, repoTopOf } from '../agentCommit.js'
import { AgentEditStore, reviewOf, targetKey } from '../agentEdits.js'
import { writeStatusFor } from '../agentStatus.js'
import { parseBody, replies } from '../contract.js'
import { changesOf, undoOfWrites } from '../fileChanges.js'
import { lastChange } from '../fileHistory.js'
import { t } from '../i18n.js'
import { createOperatingDoc, deeperDocs, listOperatingDocs, moveOperatingDoc, OPERATIONS_ROOT, readOperatingDoc, type OperatingDoc, type OperatingRow } from '../operatingDocs.js'
import { WorkbenchError } from '../workbench.js'
import { collectWrites, type FileWrite } from '../writeLog.js'
import type { RouteContext } from './context.js'

/** 에이전트의 쓰기를 커밋한 뒤에 답한다: 커밋하기 전에는 제 글도 주인을 모르는 문단으로 보여, 바로 이은 고침이 제안이 된다 */
async function commit(app: FastifyInstance, { opts, wbOf }: RouteContext, rid: string, writes: FileWrite[], agent: string | undefined, what: string): Promise<void> {
  if (opts.agentCommits === false || opts.sandbox) return
  try {
    const top = await repoTopOf(path.join(wbOf(rid).root, 'x'))
    if (top) await commitAgentWrite(top, writes, agent, what)
  } catch (e) { app.log.warn(e, '운영 문서 커밋 실패') }
}

/** 규칙과 운영 문서를 바꾼 뒤: 화면에 알리고 STATUS.md를 다시 쓴다 */
export async function changed(app: FastifyInstance, { registry, broadcast }: RouteContext, rid: string): Promise<void> {
  broadcast({ type: 'research', research: rid })
  try { await writeStatusFor(registry, rid) } catch (e) { app.log.error(e, '운영 문서를 바꾼 뒤 STATUS 갱신 실패') }
}

export function registerOperatingDocs(app: FastifyInstance, ctx: RouteContext): void {
  /** 새 운영 문서: 제목 줄만 있는 글. 자리는 workbench/operations/와 그 한 겹 폴더뿐이다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/operating-docs', replies(C.OperatingDoc), async (req): Promise<C.OperatingDoc> => {
    const { title, folder, file } = parseBody(C.CreateOperatingDocBody, req.body), { rid } = req.params, agent = req.headers['x-rw-agent']
    const { result, writes } = collectWrites(() => createOperatingDoc(ctx.wbOf(rid), { title, folder: folder ?? null, name: file }))
    if (typeof agent === 'string' && agent) await commit(app, ctx, rid, writes, agent, `new operating document ${result.file}`)
    await changed(app, ctx, rid)
    return result
  })

  /** 화면의 목록: 마지막에 고친 이와 때, 기다리는 수정안의 수 */
  app.get<{ Params: { rid: string } }>('/api/researches/:rid/operating-docs', replies(C.OperatingDocList), async (req): Promise<C.OperatingDocList> => {
    const { rid } = req.params, wb = ctx.wbOf(rid)
    const docs = await Promise.all(listOperatingDocs(wb).flatMap((d) => {
      let row: OperatingRow
      try { row = readOperatingDoc(wb, d.file) } catch { return [] }
      return [lastChange(wb.repo, d.file).then((last): C.OperatingDocRow => ({ ...d, last, mtime: fs.statSync(row.abs).mtime.toISOString(), waiting: waitingOn(ctx, rid, d.file), locked: row.locked }))]
    }))
    return { docs, deeper: deeperDocs(wb) }
  })
}

/** 검토를 기다리는 수정안의 수. 제안과, 이미 들어간 에이전트 고침의 검토를 함께 센다 */
function waitingOn({ registry, wbOf }: RouteContext, rid: string, file: string): number {
  const store = new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath)), key = targetKey({ kind: 'note', rid, file })
  const review = store.pending(key) ? reviewOf({ lib: registry.libraryPath, wbOf }, store, key) : null
  return (store.read(true).suggestions ?? []).filter((s) => s.key === key).length + (review?.hunks.length ?? 0)
}
export function refuseWaiting(ctx: RouteContext, rid: string, file: string): void {
  if (waitingOn(ctx, rid, file)) throw new WorkbenchError(409, t('검토하지 않은 에이전트 고침이 있습니다. 먼저 검토해 주세요', 'Nothing was changed: the user has not reviewed the suggestions on this document yet'))
}

const placeName = (title: string, { folder }: Pick<OperatingDoc, 'folder'>) => [title, t('운영', 'Operations'), ...(folder === null ? [] : [folder])].join(' › ')

/** note_move가 받은 글이 운영 문서일 때 (routes/agentMoves.ts): 받는 곳은 운영 안의 폴더뿐이다. 지침으로 옮기는 것은 사용자가 화면에서 한다 */
export async function moveOperatingForAgent(app: FastifyInstance, ctx: RouteContext, { rid, doc, to, agent, chat }: AgentMoveBody): Promise<AgentMoved> {
  const { wbOf, agentChats: chats } = ctx
  if (!chats) throw new WorkbenchError(404, t('대화가 없습니다', 'There is no conversation'))
  if (to.rid !== rid) throw new WorkbenchError(403, t(`운영 문서는 ${OPERATIONS_ROOT}/ 안에서만 옮깁니다`, `An operating document moves only inside ${OPERATIONS_ROOT}/. Leave out to_project`))
  chats.assertMayMove(chat, { project: rid, file: doc, to_project: to.rid, to_group: to.group })
  refuseWaiting(ctx, rid, doc)
  const wb = wbOf(rid), name = wb.readResearch().title
  const { result: moved, writes } = collectWrites(() => moveOperatingDoc(wb, doc, to.group))
  const was = doc.split('/').slice(2, -1)[0] ?? null
  const from = { rid, doc, place: placeName(name, { folder: was }) }, dest = { rid, doc: moved.file, place: placeName(name, moved) }
  chats.noteMoved(chat, { title: moved.title, from, to: dest, links: [], breaks: [], undo: undoOfWrites(changesOf(writes) ?? [], { rid, doc }, moved.title) })
  await commit(app, ctx, rid, writes, agent, `move operating document ${moved.title}`)
  await changed(app, ctx, rid)
  return { title: moved.title, from, to: dest, links: [], pictures: 0, records: 0, breaks: [], unread: [] }
}
