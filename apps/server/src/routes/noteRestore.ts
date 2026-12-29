// 버전 기록의 「되돌리기」. 사용자만 한다. 작은 고침 하나를 되돌리는 것(명세 136 5)과, 작업 노트를 고른 커밋 때의 글로 되돌리는 것(명세 156 Q17).
// 작업 노트에서 에이전트의 고침은 검토 없이 들어가므로, 잘못 고친 글을 돌릴 길이 여기다. 되돌린 것도 커밋으로 남아 다시 되돌릴 수 있다.
import type { FastifyInstance } from 'fastify'
import path from 'node:path'
import { conceptFileOf, conceptIdOfFile, LIBRARY_RID } from '@rw/core'
import * as H from '@rw/core/contract/history'
import { agentAuthor, commitFixRevert, commitRestore, repoTopOf } from '../agentCommit.js'
import { AgentEditStore, readTarget, syncPending, targetFile, targetKey, writeTarget, type EditTarget, type TargetIo } from '../agentEdits.js'
import { diffBlocks, splitBlocks } from '../agentEditsDiff.js'
import { revertSmall } from '../agentSmallFix.js'
import { humanBlocks } from '../agentSuggest.js'
import { writeStatusFor } from '../agentStatus.js'
import { parseBody, replies } from '../contract.js'
import { fileHistory, fileVersions, lastChange, noteHistory, textAt } from '../fileHistory.js'
import { t } from '../i18n.js'
import { repoRelative } from '../repoFiles.js'
import { WorkbenchError } from '../workbench.js'
import { collectWrites } from '../writeLog.js'
import type { RouteContext } from './context.js'

export function registerNoteRestore(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, wbOf, repoPath, broadcast, opts } = ctx
  const io: TargetIo = { lib: registry.libraryPath, wbOf }
  const noteChanged = async (rid: string): Promise<void> => {
    broadcast({ type: 'research', research: rid })
    try { await writeStatusFor(registry, rid) } catch (e) { app.log.error(e, '되돌린 뒤 STATUS 갱신 실패') }
  }

  /** 버전 기록에서 작은 고침 하나를 되돌린다 (명세 136 5). 사용자만: 에이전트 도구가 붙이는 x-rw-agent면 거절한다 */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/history/revert', replies(H.FixReverted), async (req): Promise<H.FixReverted> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('버전 기록의 되돌리기는 사용자만 합니다', 'Only the user reverts a fix in the version history'))
    const b = parseBody(H.FixRevertBody, req.body), rid = req.params.rid, root = repoPath(rid)
    const file = repoRelative(root, b.path), id = rid === LIBRARY_RID ? conceptIdOfFile(file) : null
    if (rid === LIBRARY_RID && !id) throw new WorkbenchError(400, t('개념노트가 아닙니다', 'Not a concept note'))
    const target: EditTarget = id ? { kind: 'concept', id } : { kind: 'note', rid, file }
    const c = (await noteHistory(root, file)).commits.find((x) => x.hash === b.commit || x.short === b.commit)
    if (!c?.fix) throw new WorkbenchError(404, t('작은 고침의 기록이 아닙니다', 'That commit is not a small fix'))
    // 되돌린 글에 고친 글이 다시 들어 있으면(「끝..」 → 「끝.」) 두 번째 되돌리기가 글을 또 바꾼다
    if (c.fix.reverted) throw new WorkbenchError(409, t('이미 되돌린 고침입니다', 'This fix is already reverted'))
    const v = await fileVersions(root, file, c.hash)
    const base = id ? registry.libraryPath : wbOf(rid).root
    const top = opts.agentCommits === false ? null : await repoTopOf(targetFile(io, target), base)
    const { result: hash, writes } = collectWrites(() => revertSmall(io, target, v.before, v.after))
    if (top) await commitFixRevert(top, writes, c.hash).catch((e: unknown) => app.log.warn(e, '되돌린 작은 고침 커밋 실패'))
    if (id) broadcast({ type: 'library', research: null, part: 'concepts', file: conceptFileOf(id) })
    else await noteChanged(rid)
    return { ok: true, hash }
  })

  /** 작업 노트를 고른 커밋 때의 글로 되돌린다 (명세 156 Q17) */
  app.post<{ Params: { rid: string } }>('/api/researches/:rid/history/restore', replies(H.FixReverted), async (req): Promise<H.FixReverted> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('버전 기록의 되돌리기는 사용자만 합니다', 'Only the user restores an earlier version'))
    const b = parseBody(H.VersionRestoreBody, req.body), { rid } = req.params, root = repoPath(rid)
    const file = repoRelative(root, b.path), target: EditTarget = { kind: 'note', rid, file }
    const { commits } = await fileHistory(root, file), at = commits.findIndex((x) => x.hash === b.commit || x.short === b.commit), c = commits[at]
    if (!c) throw new WorkbenchError(404, t('이 노트의 버전 기록에 없는 커밋입니다', 'That commit is not in the version history of this note'))
    // 커밋하지 않은 고침은 버전 기록에 없어, 덮으면 되찾지 못한다. 글을 먼저 읽고 커밋을 본다: 쓰기 직전의 글이 이 글과 같아야 커밋된 글이다
    const seen = readTarget(io, target).hash
    const unpublished = () => new WorkbenchError(409, t('아직 올리지 않은 고침이 있어 되돌리지 않았습니다. 먼저 올려 주세요', 'Not restored: this note has changes that are not published yet. Publish them first'))
    if ((await lastChange(root, file)).uncommitted) throw unpublished()
    const text = await textAt(root, c.hash, c.path), abs = targetFile(io, target)
    if (!text) throw new WorkbenchError(404, t('그때의 글을 읽지 못해 되돌리지 않았습니다', 'Not restored: could not read the text of that version'))
    const top = opts.agentCommits === false ? null : await repoTopOf(abs, wbOf(rid).root)
    const human = await humanBlocks(abs, undefined, wbOf(rid).root, { rev: c.hash, file: path.join(root, c.path), text })
    const store = new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath))
    // 여기부터 기다림이 없다: 읽은 글과 쓰는 글 사이에 다른 쓰기가 끼지 않는다
    const { result, writes } = collectWrites(() => {
      const now = readTarget(io, target)
      // 위에서 기다리는 사이에 저장된 글
      if (now.hash !== seen) throw unpublished()
      if (!now.task) throw new WorkbenchError(409, t('작업 노트와 운영 문서만 앞의 글로 되돌립니다', 'Only a task note or an operating document is restored to an earlier version'))
      if (now.text === text) throw new WorkbenchError(409, t('지금 글과 같습니다', 'The note already has this text'))
      const hash = writeTarget(io, target, text, now.hash)
      syncPending(store, targetKey(target), text)
      const cur = splitBlocks(text), back = diffBlocks(splitBlocks(now.text), cur).flatMap((h) => cur.slice(h.c0, h.c1)).map((x) => x.trim()).filter(Boolean)
      return { hash, agents: !!human && !back.some((x) => human.has(x)) }
    })
    const agent = result.agents ? commits.slice(at).flatMap((x) => x.authors).find((x) => x.agent) : undefined
    if (top) await commitRestore(top, writes, c.hash, agent ? agentAuthor(agent.name) : null).catch((e: unknown) => app.log.warn(e, '되돌린 노트 커밋 실패'))
    await noteChanged(rid)
    return { ok: true, hash: result.hash }
  })
}
