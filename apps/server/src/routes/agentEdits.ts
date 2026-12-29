// 에이전트 고침 검토 (2026-10-08): 에이전트 쓰기(MCP concept_edit · note_edit)와 사용자 검토(문단 단위 승인 · 되돌리기 · 직접 고치기)
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentEdits'
import * as H from '@rw/core/contract/history'
import { parseBody, replies } from '../contract.js'
import fs from 'node:fs'
import path from 'node:path'
import { conceptFileNameOf, conceptFileOf, conceptIdOfFile, LIBRARY_RID, parseNoteFixes } from '@rw/core'
import { changedFields, isInfo, parseInfo, plainInfo, readPlainInfo } from '@rw/core/contract/conceptInfo'
import { agentWrite, AgentEditStore, decide, decideBundle, keepCreatedConcept, listEdits, readTarget, recordOf, reviewOf, targetFile, targetKey, type EditTarget, type Hunk, type RecordPlace, type TargetIo } from '../agentEdits.js'
import { commitAgentWrite, commitFixRevert, commitTakenSuggestion, repoTopOf } from '../agentCommit.js'
import { reviewFixes, revertSmall, writeSmall, type SmallFix } from '../agentSmallFix.js'
import { fileVersions, noteHistory } from '../fileHistory.js'
import { git } from '../git.js'
import { repoRelative } from '../repoFiles.js'
import { collectWrites, type FileWrite } from '../writeLog.js'
import { addTalk, CLAIM_MIN, dropTalk, decideSuggestion, humanBlocks, listSuggestions, reviseSuggestion, revisedAfter, type Suggestion } from '../agentSuggest.js'
import { lastSaid, OPINION_QUIET_MS, opinionChat, opinionMemo, opinionMessage, turnOver } from '../agentSuggestChat.js'
import { landedOf, onLanded } from '../agentSuggestLanded.js'
import { ReviseState, type Revising } from '../agentSuggestRevise.js'
import { lineKeyOf } from '../agentChatsWithdraw.js'
import { answeredBy, appendAnswer, askPrompt, claudeRunner, questionRunner } from '../ask.js'
import { addComment, commentSourceFile, deleteComment, readComments } from '../comments.js'
import { answerTo, deliver, saidBefore } from '../noteComments.js'
import { alreadyRead, noteMadeBy, registerNoteComments, withdrawnNote } from './noteComments.js'
import { assertConceptTitleFree, createConceptMd, noteFile, readConceptMd } from '../conceptNotes.js'
import { newConceptMdId, slugOf } from '../libraryNotes.js'
import { nameOwner } from '../conceptNames.js'
import { projectRules } from '../agentRules.js'
import { writeStatusFor } from '../agentStatus.js'
import { t } from '../i18n.js'
import { WorkbenchError } from '../workbench.js'
import { startOk } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

function parseTarget(v: unknown): EditTarget {
  const o = (v ?? {}) as Record<string, unknown>
  if (o.kind === 'concept' && typeof o.id === 'string' && o.id) return { kind: 'concept', id: o.id }
  if (o.kind === 'note' && typeof o.rid === 'string' && o.rid && typeof o.file === 'string' && o.file) return { kind: 'note', rid: o.rid, file: o.file }
  throw new WorkbenchError(400, t('target은 {kind: "concept", id} 또는 {kind: "note", rid, file}', 'target must be {kind: "concept", id} or {kind: "note", rid, file}'))
}

export function registerAgentEdits(app: FastifyInstance, ctx: RouteContext): void {
  const { registry, wbOf, broadcast, repoPath, recordsRoot, opts } = ctx
  /** 지금 에이전트가 답을 쓰는 바뀐 곳 묻기 (같은 기록을 두 번 넘기지 않게) */
  const discussing = new Set<string>()
  const store = () => new AgentEditStore(AgentEditStore.fileFor(registry.configDir, registry.libraryPath))
  /**
   * 의견을 받아 에이전트가 다시 쓰는 제안 (id), 마지막 다시 제안이 실패한 까닭 (id → 글). 앱 설정 폴더에 남는다 (#936 남은 일 13, agentSuggestRevise.ts):
   * 앱을 다시 켜면 한 번짜리 실행이 고치던 것은 실패로 바뀌고, 대화에 맡긴 것은 아래 onReady가 그 대화가 끝났는지 다시 본다.
   * chat = 의견을 보낸 대화(그 제안을 만든 대화, 12/1), at = 보낼 때 제안의 시각(그 뒤 바뀌면 새 글이 온 것). chat이 없으면 한 번짜리 실행이 쓰는 중
   */
  const revise = new ReviseState(ReviseState.fileFor(AgentEditStore.fileFor(registry.configDir, registry.libraryPath)), new Set((store().read(true).suggestions ?? []).map((s) => s.id)))
  const { revising, failed: reviseFailed } = revise
  const shown = (s: Suggestion): C.EditSuggestion => {
    const r = revising.get(s.id), f = reviseFailed.get(s.id), chat = r ? r.chat : f?.chat
    return { ...s, ...(r && { revising: true }), ...(f && { reviseError: f.why }), ...(chat && { reviseChat: chat }),
      ...(r?.chat && !r.taken && r.until && { reviseUntil: r.until }), ...(r?.picked && !r.taken && { reviseWaiting: true }), ...(r?.released && { reviseReleased: true }) }
  }
  const io = (): TargetIo => ({ lib: registry.libraryPath, wbOf })
  const targetFileOrNull = (tg: EditTarget): string => { try { return targetFile(io(), tg) } catch { return '' } }
  /** 그 글을 담는 폴더: 그 안에 따로 있는 저장소에서는 git을 돌리지 않는다 (pathsync.ts locateFile) */
  const baseOf = (tg: EditTarget): string | undefined => { try { return tg.kind === 'concept' ? registry.libraryPath : wbOf(tg.rid).root } catch { return undefined } }
  const conceptBody = (id: string): string | undefined => { try { return readConceptMd(registry.libraryPath, id).body } catch { return undefined } }
  /**
   * 에이전트 쓰기. 쓰기 전에 그 파일이 깨끗했으면(사람의 커밋 안 한 고침이 없었으면) 에이전트가 쓴 글만 에이전트 이름으로 커밋해 올린다
   * (11/8 15:16 진행 ①, agentCommit.ts). 올리지 못해도 쓰기는 그대로이고, 다음에 사람이 올릴 때 함께 올라간다
   */
  const writeAsAgent = async (asked: Parameters<typeof agentWrite>[2]) => {
    // 다시 쓰는 사이 승인해 이미 들어간 새 문단이면, 뒤에 온 새 글은 그 문단을 바꾸는 제안으로 (12/28, agentSuggestLanded.ts)
    const landed = new Map([...revise.landed].filter(([, x]) => x.chat === asked.chat && x.key === targetKey(asked.target)))
    const again = landed.size ? onLanded(readTarget(io(), asked.target, true, true).text, asked.edits, landed) : undefined
    const w = again ? { ...asked, edits: again.edits } : asked
    const top = opts.agentCommits === false ? null : await repoTopOf(targetFileOrNull(w.target), baseOf(w.target))
    // 사람이 마지막에 쓴 문단은 제안으로 (11/16 시안 2절 ②). 개념노트도 같다 (12/1 「개념노트 초안 검토」 시안 ③): 본문만 본다(정보 네 칸은 칸마다 따로 가른다, agentEditsInfo.ts planInfo)
    // 주인을 모르면(null: git 밖 · 이력을 읽지 못함) 모든 문단을 사람 것으로 보아 제안으로 올린다 (12/1, agentEdits.ts unknownOwnerBlocks).
    // 예제 모드만 예전처럼 바로 쓴다: 예제 글은 사용자가 쓴 글이 아니고 예제 폴더에는 git이 없다
    const owned = await humanBlocks(targetFileOrNull(w.target), w.target.kind === 'concept' ? conceptBody(w.target.id) : undefined, baseOf(w.target))
    const mine = owned === null && opts.sandbox ? undefined : owned
    // 작은 실수를 먼저 따로 쓰고 커밋한다 (명세 136 5): 버전 기록의 카드 하나가 그 고침과 이유만 담아 그것만 되돌릴 수 있게
    const { result: small, writes: fixed } = collectWrites(() => writeSmall(io(), store(), { ...w, mine }))
    if (small?.fixes.length) commitFixes(w, top, fixed, small.fixes)
    const left = { ...w, ...(small && { baseHash: small.hash, edits: small.rest }), mine: mine && small?.fixes.length ? new Set([...mine, ...small.fixes.filter((x) => mine.has(x.before)).map((x) => x.after)]) : mine,
      revising: [...revising].flatMap(([id, r]) => (w.chat && r.chat?.id === w.chat ? [id] : [])) }
    if (small && !small.rest.length && !w.info) return { ok: true as const, hash: small.hash, changes: store().pending(targetKey(w.target)) ? reviewOf(io(), store(), targetKey(w.target))?.hunks.length ?? 0 : 0, fixed: small.fixes.length }
    const { result: r, writes } = collectWrites(() => agentWrite(io(), store(), left))
    for (const id of again?.used ?? []) revise.landed.set(id, { ...landed.get(id)!, used: true })
    if (top && r.hash !== left.baseHash) {
      void commitAgentWrite(top, writes, w.agent, w.summary).catch((e: unknown) => app.log.warn(e, '에이전트 저장 커밋 실패'))
    }
    return { ...r, ...(small?.fixes.length && { fixed: small.fixes.length }) }
  }
  /** 바로 고친 작은 실수를 이유와 함께 커밋한다. 버전 기록에서 볼 수 없으면(git 밖 · 섞인 고침이라 커밋하지 못함, 버전 기록이 없는 LaTeX 노트) 수정 검토에 올린다 */
  function commitFixes(w: { target: EditTarget; agent?: string }, top: string | null, writes: FileWrite[], fixes: SmallFix[]): void {
    const inHistory = w.target.kind === 'concept' || w.target.file.endsWith('.md')
    const toReview = () => reviewFixes(io(), store(), w.target, fixes, w.agent)
    if (!top) return toReview()
    const reasons = fixes.map((x) => x.reason)
    void commitAgentWrite(top, writes, w.agent, reasons.find(Boolean), reasons).then((r) => !!r.commit, async (e: unknown) => {
      app.log.warn(e, '작은 고침 커밋 실패')
      return !(await git(top, ['status', '--porcelain', '--', targetFileOrNull(w.target)]).catch(() => 'unknown')) // 올리기만 실패했으면 커밋은 남아 있다
    }).then(async (kept) => { if (!kept || !inHistory) toReview(); await notify(w.target) }).catch((e: unknown) => app.log.warn(e, '작은 고침을 수정 검토에 올리지 못함'))
  }
  /** 화면이 다시 읽게: 노트 쪽은 그 프로젝트의 research 알림, 개념노트는 library 알림 */
  const notify = async (tg: EditTarget): Promise<void> => {
    broadcast(tg.kind === 'note' ? { type: 'research', research: tg.rid } : { type: 'library', research: null, part: 'concepts', file: conceptFileOf(tg.id) })
    if (tg.kind === 'note') {
      try { await writeStatusFor(registry, tg.rid) } catch (e) { app.log.error(e, '에이전트 고침 뒤 STATUS 갱신 실패') }
    }
  }

  /** 사용자가 고른 대화로 간 댓글 (12/28, routes/noteComments.ts) */
  const comments = registerNoteComments(app, ctx, { edits: store, io, notify, withdrawOpinion: (id) => withdrawOpinion(id) })

  /** 대화에 맡긴 제안 가운데 새 글이 왔거나(시각이 바뀜) 승인 · 거절로 없어진 것은 다시 쓰는 중에서 뺀다 */
  const settleRevised = (): void => {
    if (![...revising.values(), ...reviseFailed.values()].some((r) => r.chat)) return
    const now = store().read(true).suggestions ?? []
    for (const [id, r] of revising) if (r.chat) { const s = now.find((x) => x.id === id); if (!s || s.at !== r.at) revising.delete(id) }
    // 끝난 줄 알았던 대화가 뒤늦게 새 글을 썼으면 까닭도 거둔다
    for (const [id, f] of reviseFailed) if (f.chat && f.at) { const s = now.find((x) => x.id === id); if (!s || s.at !== f.at) reviseFailed.delete(id) }
  }
  // 의견을 받은 대화의 차례가 끝났는데 제안이 그대로면 그렇다고 카드에 남긴다. 대화 알림은 차례 사이(끝남 → 줄 선 지시로 다시 시작,
  // 일하는 중에 섞여 간 의견을 그 차례가 읽지 못하고 끝나 다음 차례가 읽음)에도 오므로, 그 대화가 잠잠해진 뒤(OPINION_QUIET_MS)에 본다
  const quiet = new Map<string, NodeJS.Timeout>()
  app.addHook('onClose', async () => { for (const x of quiet.values()) clearTimeout(x); quiet.clear() })
  ctx.chatChanged = (c) => {
    comments.changed(c.id)
    clearTimeout(quiet.get(c.id))
    quiet.delete(c.id)
    if (![...revising.values()].some((r) => r.chat?.id === c.id) && ![...revise.landed.values()].some((x) => x.chat === c.id)) return
    noteTaken(c.id)
    quiet.set(c.id, setTimeout(() => {
      quiet.delete(c.id)
      try {
        const chat = ctx.agentChats?.list().some((x) => x.id === c.id) ? ctx.agentChats.get(c.id) : undefined
        if (chat && !turnOver(chat)) return
        for (const [id, x] of revise.landed) if (x.chat === c.id) revise.landed.delete(id)
        settleRevised()
        const left = [...revising].filter(([, r]) => r.chat?.id === c.id)
        if (!left.length) return
        const all = store().read(true).suggestions ?? []
        for (const [id, r] of left) {
          revising.delete(id)
          // 고른 대화의 답은 그 댓글을 읽은 차례의 것이다. 묻기만 한 댓글이면 제안을 바꾸지 않아도 답한 것이라 실패로 적지 않는다 (12/28)
          const s = all.find((x) => x.id === id), said = chat && (r.picked && r.line ? answerTo(chat.items, r.line, id, r.before, chat.state === 'error') : lastSaid(chat))
          if (!r.picked || !said) reviseFailed.set(id, { why: t('대화가 이 제안을 바꾸지 않고 끝났습니다. 까닭은 대화에서 봅니다', 'The conversation ended without changing this suggestion. See the conversation for why'), ...(r.chat && { chat: r.chat }), at: r.at })
          // 바꾸지 않은 까닭을 제안 아래의 답으로도 남긴다 (12/27)
          const by = r.picked ? chat?.agent : s?.by
          if (s && said) addTalk(store(), id, { ...(by && { by }), ...(r.chat && { chat: r.chat.id }), at: new Date().toISOString(), text: said })
          if (s) void notify(s.target)
        }
      } catch (e) { app.log.warn(e, '의견을 받은 대화가 끝났는지 보지 못함') }
    }, OPINION_QUIET_MS).unref())
  }
  // 앱을 다시 켰을 때 대화에 맡겨 둔 다시 제안: 그 대화가 이미 끝났으면(또는 없으면) 위와 같이 「바꾸지 않고 끝남」으로 남긴다
  app.addHook('onReady', async () => {
    // 맡을 시간이 남은 의견은 그 시간에 다시 보고, 이미 지났으면 바로 푼다 (12/8 #928)
    for (const [id, r] of revising) if (r.chat && !r.taken && r.until) armClaim(id, r.until)
    for (const id of new Set([...[...revising.values()].flatMap((r) => (r.chat ? [r.chat.id] : [])), ...[...revise.landed.values()].map((x) => x.chat)])) ctx.chatChanged?.({ id })
  })

  /**
   * 맡을 시간 (12/8 사용자 결정 #928 「중앙 · 다른 컴퓨터 대화가 만든 제안의 의견은 그 제안을 만든 대화가 고친다. 일정 시간 안에 맡지 않으면
   * 맡음이 풀려 다른 대화가 맡을 수 있다」, 12/9 「시간은 늘 30분」). 의견을 보낸 대화의 에이전트가 그 지시를 읽으면 맡은 것이다 (agentChats.messageState).
   * 30분 안에 맡지 않으면 그 대화에서 의견을 거두고(줄을 지우고 거둔 까닭을 한 줄 남긴다) 이 컴퓨터의 한 번짜리 실행이 맡는다.
   * 거두지 못하면(일하는 중에 넘겨 에이전트가 가져갔지만 아직 읽지 않음) 한 번짜리 실행을 시작하지 않고 다시 기다린다: 두 에이전트가 같은 제안을 함께 고치지 않게.
   * 맡은 차례가 읽지 못하고 끝나 의견이 다시 다음 차례를 기다리면 맡음을 거두고 그 시간을 다시 건다.
   * 시간 · 보낸 의견 · 넘긴 글 · 의견 줄의 시각은 앱 설정 폴더(revise-<h>.json)에 남아 앱을 다시 켜도 이어진다
   */
  const claimMs = () => opts.opinionClaimMs ?? CLAIM_MIN * 60_000
  const claimTimers = new Map<string, NodeJS.Timeout>()
  app.addHook('onClose', async () => { for (const x of claimTimers.values()) clearTimeout(x); claimTimers.clear() })
  /** 보낸 의견이 그 대화에서 어떤 상태인가. 넘긴 글이나 줄을 모르면(줄을 적기 전) 맡은 것으로 본다 */
  const stateOf = (r: Revising): 'waiting' | 'taken' | 'removed' | 'missing' =>
    !r.chat || !ctx.agentChats ? 'missing' : !r.prompt || !r.line ? 'taken' : ctx.agentChats.messageState(r.chat.id, r.prompt, r.line)
  const suggestionOf = (id: string) => (store().read(true).suggestions ?? []).find((x) => x.id === id)
  function armClaim(id: string, until: string): void {
    clearTimeout(claimTimers.get(id))
    const wait = Math.max(0, new Date(until).getTime() - Date.now())
    claimTimers.set(id, setTimeout(() => { claimTimers.delete(id); void releaseLate(id).catch((e: unknown) => app.log.warn(e, '맡지 않은 의견을 풀지 못함')) }, Number.isFinite(wait) ? wait : 0).unref())
  }
  const unarm = (id: string) => { clearTimeout(claimTimers.get(id)); claimTimers.delete(id) }
  /** 맡기 전에 사용자가 그 대화에서 의견을 뺐다 (「다음에 보냄」에서 빼기 · 되돌리기): 다시 쓰기를 거두고 다시 보내라고 남긴다 */
  const cancelRemoved = (id: string, r: Revising): void => {
    unarm(id)
    revising.delete(id)
    reviseFailed.set(id, { why: t('의견을 대화에서 뺐습니다. 다시 보내 주세요', 'The comment was removed from the conversation. Send it again'), ...(r.chat && { chat: r.chat }), at: r.at })
  }
  /** 그 대화가 의견을 맡았는지 다시 본다: 읽었으면 맡음으로, 맡았던 의견이 다시 다음 차례를 기다리면 맡음을 거두고 시간을 다시 건다 */
  function noteTaken(chatId: string): void {
    for (const [id, r] of revising) {
      if (r.chat?.id !== chatId || !(r.until || r.picked) || !r.line) continue
      const st = stateOf(r), before = r.picked && st === 'waiting' ? saidBefore(ctx.agentChats?.get(chatId).items ?? [], r.line) : undefined
      if (before !== undefined && before !== (r.before ?? 0)) { revising.set(id, { ...r, before }); continue }
      if (st === 'taken' && !r.taken) { revising.set(id, { ...r, taken: true }); unarm(id) }
      else if (st === 'removed' && !r.taken) cancelRemoved(id, r)
      else if (st === 'waiting' && r.taken) { const { taken: _, ...rest } = r; revising.set(id, rest); if (r.until) armClaim(id, r.until) }
      else continue
      const s = suggestionOf(id)
      if (s) void notify(s.target)
    }
  }
  /** 「새 대화로 바꾸기」 (12/28): 고른 대화가 아직 읽지 않은 의견을 대화 · 제안의 말 · 메모 기록에서 거둔다 */
  async function withdrawOpinion(id: string): Promise<string> {
    const r = revising.get(id), s = suggestionOf(id)
    if (!r?.chat || !r.prompt || !r.line || !r.text || !s) throw new WorkbenchError(404, t('기다리는 댓글이 없습니다. 다시 열어 주세요', 'No waiting comment. Open it again'))
    if (!ctx.agentChats?.withdraw(r.chat.id, r.prompt, r.line, withdrawnNote())) throw new WorkbenchError(409, alreadyRead())
    unarm(id)
    revising.delete(id)
    dropTalk(store(), id, r.text)
    const place = r.memo ? opinionPlace(s) : undefined
    try { if (place && r.memo) { const root = recordsRoot(place.rid); deleteComment(root, place.target, r.memo, readComments(root, place.target).hash) } } catch (e) { app.log.warn(e, '거둔 의견의 메모를 지우지 못함') }
    await notify(s.target)
    return r.text
  }
  /** 맡을 시간이 지나 앱이 거둔 의견 줄 대신 대화에 남기는 한 줄. 사용자가 거둔 것은 withdrawnNote (routes/noteComments.ts) */
  const lateNote = () => t(`정한 시간(${CLAIM_MIN}분) 안에 맡지 않아 이 의견을 거뒀습니다. 이 컴퓨터의 에이전트가 고칩니다`, `Withdrew this comment because it was not taken within the set time (${CLAIM_MIN} minutes). An agent on this computer will revise the suggestion`)
  async function releaseLate(id: string): Promise<void> {
    const r = revising.get(id)
    if (!r?.chat || r.taken) return
    const s = suggestionOf(id)
    if (!s || s.at !== r.at) { revising.delete(id); return } // 그사이 새 글이 왔거나 승인 · 거절했다
    const st = stateOf(r)
    if (st === 'taken') { revising.set(id, { ...r, taken: true }); await notify(s.target); return } // 늦게 맡았다: 카드의 「…까지」를 지운다
    if (st === 'removed') { cancelRemoved(id, r); await notify(s.target); return } // 한 번짜리 실행은 대화 자체가 없어졌을 때만
    // 아직 읽지 않은 의견은 거둔다. 거두지 못하면(에이전트가 가져갔지만 아직 읽지 않음) 한 번짜리 실행을 시작하지 않고 조금 뒤 다시 본다
    if (st === 'waiting' && !(r.prompt && r.line && ctx.agentChats?.withdraw(r.chat.id, r.prompt, r.line, lateNote()))) {
      // 카드의 「HH:MM까지」가 지난 시각으로 남지 않게 다시 볼 시각을 적는다
      const until = new Date(Date.now() + Math.min(60_000, claimMs())).toISOString()
      revising.set(id, { ...r, until })
      armClaim(id, until)
      await notify(s.target)
      return
    }
    revising.delete(id)
    if (!r.text) {
      reviseFailed.set(id, { why: t('제안을 만든 대화가 시간 안에 의견을 맡지 않았습니다. 의견을 다시 보내 주세요', 'The conversation that made this suggestion did not take the comment in time. Send the comment again') })
      await notify(s.target)
      return
    }
    try { oneShot(s, r.text, true) } catch (e) {
      reviseFailed.set(id, { why: e instanceof Error ? e.message : String(e) })
      await notify(s.target)
    }
  }

  /** 목록: 검토를 기다리는 노트(바뀐 곳 수)와 확인된 노트 쓰기 시도. scope = 프로젝트 id 또는 library */
  app.get<{ Querystring: { scope?: string } }>('/api/agent-edits', replies(C.EditList), async (req): Promise<C.EditList> => { const l = listEdits(io(), store(), req.query.scope || undefined, true); return { ...l, suggestions: l.suggestions.map(shown) } })

  /** 검토 하나: 기준판과 지금 글의 바뀐 곳. 바뀐 곳이 없으면 review: null */
  app.get<{ Querystring: { key?: string } }>('/api/agent-edits/review', replies(C.EditReviewOne), async (req): Promise<C.EditReviewOne> => {
    if (!req.query.key) throw new WorkbenchError(400, t('key가 필요함', 'key is required'))
    return { review: comments.withAsked(reviewOf(io(), store(), req.query.key)) }
  })

  /** 바뀐 곳 하나 정하기 (accept 승인 · revert 되돌리기 · edit 직접 고치기) */
  app.post('/api/agent-edits/review', replies(C.EditReviewOne), async (req): Promise<C.EditReviewOne> => {
    const b = parseBody(C.DecideBody, req.body)
    const s = store()
    const target = s.pending(b.key)?.target
    const review = decide(io(), s, b)
    if (target) await notify(target)
    return { review }
  })

  /** 묶음 하나를 한 번에 승인하거나 되돌리기 (12/23) */
  app.post('/api/agent-edits/bundle', replies(C.EditBundleDecided), async (req): Promise<C.EditBundleDecided> => {
    const b = parseBody(C.BundleBody, req.body)
    const s = store()
    const target = s.pending(b.key)?.target
    const done = decideBundle(io(), s, b)
    if (target) await notify(target)
    return done
  })

  /**
   * 바뀐 곳에서 묻기 (10/14 진행): 그 문단에 붙는 노트 기록(질문)을 남기고 바로 돌아온다.
   * 사용자가 받을 대화를 골랐으면(to, 12/28) 그 대화가 다음 차례에 읽어 답하고, 고침은 그 대화가 노트 도구로 한다(수정 검토로 온다).
   * to가 없으면(받을 대화를 고르지 않는 옛 화면) 맥의 Claude를 한 번 불러 답을 쓰고, 수정이면 답의 before/after 고침을 에이전트 고침으로 다시 쓴다(검토 대상으로 남는다). Claude를 부르지 못하면 기록은 대기로 남아
   * 에이전트 차례로 잡힌다(STATUS · MCP record_read). 끝나면 research 알림으로 화면이 다시 읽는다.
   */
  app.post('/api/agent-edits/discuss', replies(C.EditDiscussed), async (req): Promise<C.EditDiscussed> => {
    const b = parseBody(C.DiscussBody, req.body)
    const text = b.text.trim()
    if (!text) throw new WorkbenchError(400, t('물을 글이 필요함', 'Text is required'))
    const s = store()
    const rv = reviewOf(io(), s, b.key)
    if (!rv) throw new WorkbenchError(404, t('검토할 고침이 없음', 'Nothing to review'))
    if (rv.hash !== b.hash) throw new WorkbenchError(409, t('그사이 노트가 바뀌었습니다. 다시 열어 주세요', 'The note changed in the meantime. Open it again'))
    const h = rv.hunks.find((x) => x.id === b.hunk)
    if (!h) throw new WorkbenchError(409, t('그 바뀐 곳이 더는 없습니다. 다시 열어 주세요', 'That change is no longer there. Open it again'))
    if (!rv.record) throw new WorkbenchError(400, t('기록을 붙일 수 없는 노트라 물을 수 없습니다', 'This note cannot hold records, so you cannot ask here'))
    const target = rv.target
    const rec = rv.record
    const root = recordsRoot(rec.rid)
    if (b.to && 'new' in b.to) startOk(req, ctx.agentChats, target.kind === 'note' ? target.rid : LIBRARY_RID, b.to.new)
    const door = b.to && comments.check(req, b.to, target)
    // 개념노트의 정보는 본문에 없는 글이라 인용하지 않는다: 고치기 전 글(editBase)로 그 바뀐 곳에 잇는다
    const info = isInfo(h.current)
    const { entry } = addComment(root, rec.target, {
      kind: '질문', title: rec.title, source: rec.source, text, edit: b.ask,
      ...(h.current && !info && { quote: h.current }), ...(h.base && { editBase: plainInfo(h.base).slice(0, 200) }),
    })
    if (door && b.to) {
      try { comments.send(door.chats, b.to, { rv, h, rec, id: entry.id, text, edits: door.edits, ...(b.n && { n: b.n }) }) } catch (e) {
        // 보내지 못한 댓글은 남기지 않는다: 글은 입력란에 그대로 있다
        deleteComment(root, rec.target, entry.id, readComments(root, rec.target).hash)
        throw e
      }
      await notify(target)
      return { review: comments.withAsked(rv) ?? rv, file: readComments(root, rec.target) }
    }
    await notify(target)
    const job = `${root}/${rec.target}/${entry.id}`
    discussing.add(job)
    void answerDiscussion(target, rec, entry.id, b.ask, h, text).catch((e) => app.log.warn(e, '고침 묻기의 답을 쓰지 못함 (기록은 에이전트 차례로 남음)')).finally(() => { discussing.delete(job); void notify(target) })
    return { review: rv, file: readComments(root, rec.target) }
  })

  async function answerDiscussion(target: EditTarget, rec: RecordPlace, id: string, ask: C.EditAsk, h: Hunk, text: string) {
    const repo = repoPath(rec.rid)
    const root = recordsRoot(rec.rid)
    const f = readComments(root, rec.target)
    const source = commentSourceFile(root, f)
    const file = source ? path.relative(repo, source) : rec.source
    const info = parseInfo(h.current)
    const prompt = [
      askPrompt(f, id, { repo, file, rules: projectRules(repo) }),
      '',
      t('이 질문은 앱의 "수정 검토"에서 에이전트가 고친 문단 하나에 대해 남긴 것입니다.', 'This question was left in the app\'s edit review about one paragraph an agent changed.'),
      t(`고치기 전 글:\n${plainInfo(h.base) || '(없음: 새 문단)'}`, `Text before the change:\n${plainInfo(h.base) || '(none: new paragraph)'}`),
      t(`지금 글:\n${plainInfo(h.current) || '(없음: 지운 문단)'}`, `Current text:\n${plainInfo(h.current) || '(none: deleted paragraph)'}`),
      ...(info ? [t('이 글은 본문이 아니라 개념노트의 정보(머리말의 분류 · 다른 이름 · 관련 개념 · 출처)입니다. 고치면 before와 after 블록에 위와 같은 꼴의 네 줄을 모두 적습니다.',
        'This text is not a paragraph but the info of a concept note (subjects, other names, related concepts and sources in its header). To change it, put all four lines in the same form as above in the before and after blocks.')] : []),
      ask === '수정'
        ? t('연구자가 이 문단에 의견을 남겼습니다. 고쳐 달라는 말이면 무엇을 왜 바꾸는지 한두 줄 적고, 지금 파일의 글을 ```before 블록에 그대로, 바꾼 글을 바로 뒤 ```after 블록에 적습니다(반드시). 앱이 그 고침을 에이전트 고침으로 써서 다시 검토받습니다. 묻기만 한 말이면 블록 없이 답만 합니다.',
          'The researcher left a comment on this paragraph. If it asks for a change, write a line or two on what you change and why, then put the current file text verbatim in a ```before block and the new text right after in an ```after block (required). The app writes it as an agent edit for review again. If it only asks a question, answer it without the blocks.')
        : t('연구자는 왜 이렇게 고쳤는지 묻습니다. 고친 이유와 근거를 답합니다. 고칠 글은 제안하지 않습니다.', 'The researcher asks why it was changed this way. Answer with the reason and grounds. Do not suggest changes.'),
    ].join('\n')
    const answer = await (opts.ask ?? claudeRunner)({ cwd: repo, prompt })
    appendAnswer(root, rec.target, id, 'claude', answer)
    if (ask !== '수정') return
    const fixes = parseNoteFixes(answer)
    if (!fixes.length) { appendAnswer(root, rec.target, id, '앱', '답에 고침(before/after)이 없어 노트를 고치지 않았습니다.'); return }
    try {
      const next = info && readPlainInfo(fixes[0]!.after)
      if (info && !next) throw new WorkbenchError(502, t('답의 정보가 네 줄의 꼴이 아닙니다', 'The info in the answer is not in the four-line form'))
      // 정보는 답이 바꾼 칸만 보낸다: 답을 쓰는 사이 다른 칸이 바뀌었어도 옛 값으로 돌리지 않게
      const change = info && next
        ? { edits: [], info: Object.fromEntries(changedFields(info, next).map((k) => [k, next[k]])), infoReason: text }
        : { edits: fixes.map((x) => ({ old: x.before, new: x.after, reason: text })) }
      const st = readTarget(io(), target)
      await writeAsAgent({ target, baseHash: st.hash, ...change, approved: true, agent: 'claude', summary: t(`수정 요청: ${text}`, `Revision request: ${text}`).slice(0, 200) })
    } catch (e) {
      appendAnswer(root, rec.target, id, '앱', `고침을 노트에 쓰지 못했습니다: ${(e as Error).message}`)
    }
  }

  /** 그 대화의 지금 차례를 연 글의 시각 (검토 묶음). 아직 기다리는 글(queued)과 도는 차례에 끼운 글(mid)은 차례를 열지 않는다. 이 컴퓨터에 없는 대화면 없음 */
  const turnStart = (chat: string): string | undefined => {
    try { return ctx.agentChats?.get(chat).items.filter((i) => i.kind === 'user' && !i.queued && !i.mid).at(-1)?.at } catch { return undefined }
  }

  /** 에이전트 쓰기: 작업 중인 노트는 바로 쓰고 기준판을 남긴다. 확인된 노트 · 잠긴 노트는 파일을 두고 제안으로 */
  app.post('/api/agent-edits/write', replies(C.AgentWritten), async (req): Promise<C.AgentWritten> => {
    const b = parseBody(C.WriteBody, req.body)
    const target = parseTarget(b.target)
    // 다른 이름이 다른 노트의 제목 · 별칭과 겹치면 [[링크]]가 어느 노트인지 갈린다 (제목 바꾸기와 같은 검사)
    if (target.kind === 'concept' && b.info?.aliases) {
      const had = readConceptMd(registry.libraryPath, target.id).meta.aliases
      for (const name of b.info.aliases) if (!had.includes(name.trim())) assertConceptTitleFree(ctx.conceptIndex()?.resolve(name), target.id, name)
    }
    const r = await writeAsAgent({ ...b, target, turn: b.chat ? turnStart(b.chat) : undefined })
    settleRevised()
    await notify(target)
    const movedTo = target.kind === 'note' ? movedNote(target) : undefined
    return { ...r, key: targetKey(target), ...(movedTo && { movedTo }) }
  })
  /** 옛 경로로 부른 노트의 지금 경로 (주제를 바꿔 폴더가 옮겨 감). 부른 자리에 그대로 있으면 없음 */
  const movedNote = (tg: Extract<EditTarget, { kind: 'note' }>): string | undefined => {
    const { repo } = wbOf(tg.rid)
    if (fs.existsSync(path.join(repo, tg.file))) return undefined
    const now = targetFileOrNull(tg)
    return now ? path.relative(repo, now).split(path.sep).join('/') : undefined
  }

  /**
   * 에이전트가 만드는 새 개념노트 (MCP concept_new, 12/25 피드백 「MCP concept_edit」): 제목을 파일 이름으로 쓰는 빈 틀(createConceptMd)을 만들고,
   * 틀을 수정 검토에 올린다(keepCreatedConcept). 같은 제목이나 다른 이름의 노트가 있으면 만들지 않고 그 노트를 알린다(409): 개념 하나에 노트 하나 (라이브러리 규칙 3)
   */
  app.post('/api/agent-edits/new-concept', replies(C.AgentConceptCreated), async (req): Promise<C.AgentConceptCreated> => {
    const b = parseBody(C.NewConceptAgentBody, req.body)
    const lib = registry.libraryPath
    const title = b.title.replace(/\s+/g, ' ').trim()
    if (!title) throw new WorkbenchError(400, t('제목이 필요함', 'A title is required'))
    // 노트가 아닌 파일 이름: `<x>.memo.md`는 다른 노트의 메모, `concepts/README.md`는 노트 목록이 건너뛴다 (conceptFiles.ts)
    const base = conceptFileNameOf(title) || slugOf(title), name = base.normalize('NFKC').toLowerCase()
    if (name.endsWith('.memo') || name === 'readme') throw new WorkbenchError(400, t(`「${title}」은 개념노트 파일 이름으로 쓸 수 없습니다(.memo로 끝나는 이름은 메모 파일, README는 안내 파일). 다른 제목을 쓰세요`,
      `"${title}" cannot be a concept note file name (a name ending in .memo is a memo file, README is a readme). Use another title`))
    const index = ctx.conceptIndex(), hit = index && nameOwner(index, title)
    if (hit) throw new WorkbenchError(409, t(`「${title}」은 이미 개념노트 「${hit.title}」(id ${hit.id})의 이름이라 만들지 않았습니다. 그 노트를 concept_read로 읽고 concept_edit로 고치세요`,
      `Not created: "${title}" is already the name of the concept note "${hit.title}" (id ${hit.id}). Read it with concept_read and change it with concept_edit`))
    // 색인에 없는 파일(대소문자만 다른 이름 · 옛 .tex)과 겹치면 newConceptMdId가 「<제목> 2」를 준다: 에이전트에게는 만들지 않고 알린다
    const want = conceptIdOfFile(`concepts/${base}.md`)
    const id = newConceptMdId(lib ?? undefined, title)
    if (id !== want) throw new WorkbenchError(409, t(`파일 「concepts/${base}」(.md · 옛 .tex, 대소문자만 다른 이름 포함)이 이미 있어 만들지 않았습니다. library_search로 찾아 그 노트를 고치세요`,
      `Not created: the file "concepts/${base}" (.md or old .tex, or a name differing only in case) already exists. Find it with library_search and change that note`))
    const { writes } = collectWrites(() => createConceptMd(lib ?? undefined, id, { title }))
    ctx.conceptIndex()?.invalidate()
    const changes = keepCreatedConcept(io(), store(), id, { agent: b.agent, chat: b.chat, turn: b.chat ? turnStart(b.chat) : undefined })
    const file = noteFile(lib ?? undefined, id)
    const top = opts.agentCommits === false ? null : await repoTopOf(file, lib ?? undefined)
    if (top) void commitAgentWrite(top, writes, b.agent, `new concept ${title}`).catch((e: unknown) => app.log.warn(e, '에이전트 저장 커밋 실패'))
    const target: EditTarget = { kind: 'concept', id }
    if (b.chat) noteMadeBy(registry, target, b.chat)
    await notify(target)
    return { ok: true, id, hash: readConceptMd(lib ?? undefined, id).hash, changes, key: targetKey(target) }
  })

  /** 제안 목록 (11/16 시안 2절 ②). scope = 프로젝트 id · library(개념노트) · 노트 key */
  app.get<{ Querystring: { scope?: string } }>('/api/agent-edits/suggestions', replies(C.EditSuggestions), async (req): Promise<C.EditSuggestions> => ({ suggestions: listSuggestions(store(), req.query.scope || undefined).map(shown) }))

  /** 제안 받기 · 버리기. 받으면 파일에 쓰고, 쓰기 전에 깨끗했으면 내 이름 + 그 에이전트 Co-Authored-By로 커밋해 올린다 */
  app.post('/api/agent-edits/suggestions', replies(C.SuggestionDecided), async (req): Promise<C.SuggestionDecided> => {
    const b = parseBody(C.SuggestionBody, req.body)
    const s = store()
    const found = (s.read(true).suggestions ?? []).find((x) => x.id === b.id)
    const top = b.take && found && opts.agentCommits !== false ? await repoTopOf(targetFileOrNull(found.target), baseOf(found.target)) : null
    const { result: r, writes } = collectWrites(() => decideSuggestion(io(), s, b.id, b.take, b.text === undefined ? undefined : { text: b.text, seen: b.seen }))
    reviseFailed.delete(b.id)
    const writer = revising.get(b.id)?.chat, put = writer && found && b.take ? landedOf(found, r.suggestion, b.text ?? r.suggestion.after, writer.id) : undefined
    if (put) revise.landed.set(b.id, put)
    if (writer) revising.delete(b.id) // 대화에 맡긴 것: 그 대화가 뒤에 다시 써도 없어진 제안은 되살아나지 않는다 (새 제안이 된다)
    if (r.hash && top) void commitTakenSuggestion(top, writes, b.text !== undefined && b.text.trim() !== r.suggestion.after.trim() ? null : r.suggestion.by, r.suggestion.title).catch((e: unknown) => app.log.warn(e, '받은 제안 커밋 실패'))
    await notify(r.suggestion.target)
    return { ok: true, ...(r.hash && { hash: r.hash }) }
  })

  /** 제안에 붙는 기록 자리 (바뀐 곳에서 묻기와 같다) */
  const opinionPlace = (s: Suggestion): RecordPlace | undefined => recordOf(io(), s.target, s.title)

  /**
   * to = 「수정 검토」에서 사용자가 고른 대화 (12/28): 그 대화의 다음 차례에 읽히고, 맡을 시간 없이 기다린다. 아래는 to가 없을 때(대화 안의 제안 카드)다.
   * 제안에 의견 보내기 (12/1 사용자 결정 「의견 보내기 → 그 제안을 만든 에이전트가 고쳐서 새 제안으로」 · 「다시 제안은 그 제안을 만든 에이전트 대화로」).
   * 제안을 만든 대화(s.chat)가 이 컴퓨터에 있고 받을 수 있으면 의견을 그 대화의 새 지시로 보낸다(agentSuggestChat.ts. 일하는 중이면 다음 차례에 읽는다).
   * 그 에이전트가 같은 도구로 그 문단을 다시 쓰면 같은 제안(id)의 글 · 이유 · 시각이 바뀐다. 의견은 그 노트의 기록에도 메모로 남긴다 (12/8 사용자 결정 #928):
   * 질문이 아니라 메모라 답을 기다리지 않고, 다른 에이전트가 또 답하지 않는다. 메모를 남기지 못해도 의견은 대화로 간다. 차례가 끝났는데 제안이 그대로면 reviseError.
   * 대화가 없으면(앱 밖 에이전트 · 예전 제안 · 보관하거나 읽기만 하는 대화) #925의 길: 의견을 그 문단을 인용한 질문 기록으로 남기고,
   * 읽기만 하는 한 번짜리 실행이 같은 문단의 새 글을 답하면 그 제안을 바꾼다. 실패하면 reviseError와 기록의 앱 글로 까닭이 남는다.
   * 어느 길이든 바로 돌아오고, 쓰는 동안 목록의 그 제안에 revising(대화면 reviseChat도)이 붙는다
   */
  app.post('/api/agent-edits/suggestions/opinion', replies(C.SuggestionOpinionSent), async (req): Promise<C.SuggestionOpinionSent> => {
    const b = parseBody(C.SuggestionOpinionBody, req.body)
    const text = b.text.trim()
    if (!text) throw new WorkbenchError(400, t('의견을 적어 주세요', 'Write your comment'))
    const s = (store().read(true).suggestions ?? []).find((x) => x.id === b.id)
    if (!s) throw new WorkbenchError(404, t('그 제안이 없습니다. 다시 열어 주세요', 'That suggestion is gone. Open it again'))
    if (revising.has(s.id)) throw new WorkbenchError(409, t('이 제안은 지금 다시 쓰는 중입니다. 끝난 뒤에 보내 주세요', 'This suggestion is being rewritten. Send again when it is done'))
    if (b.to) {
      if ('new' in b.to) startOk(req, ctx.agentChats, s.target.kind === 'note' ? s.target.rid : LIBRARY_RID, b.to.new)
      const { chats, edits } = comments.check(req, b.to, s.target), mine = 'chat' in b.to && b.to.chat === s.chat
      const m = opinionMessage(s, text, { mine, edits }), key = targetKey(s.target)
      const sent = deliver(chats, comments.store(), b.to, { target: s.target, title: s.title, text: m.shown, prompt: m.prompt, mark: { key, target: s.target, title: s.title, ...(b.n && { n: b.n }), quote: plainInfo(s.after || s.before).slice(0, 2000), suggestion: s.id } })
      const memo = memoOf(s, text, `「${chats.list().find((c) => c.id === sent.chat.id)?.title ?? ''}」 대화`), id = memo?.comments.at(-1)?.id
      const r: Revising = { chat: sent.chat, at: s.at, text, prompt: m.prompt, line: sent.line, picked: true, ...(id && { memo: id }) }
      revising.set(s.id, stateOf(r) === 'taken' ? { ...r, taken: true } : r)
      reviseFailed.delete(s.id)
      const said = heard(s, text)
      await notify(s.target)
      return { ok: true, suggestion: shown(said), ...(memo && { file: memo }) }
    }
    const origin = opinionChat(ctx.agentChats, s)
    if (origin && ctx.agentChats) {
      // 그 대화가 맡을 시간: 늘 30분 (12/9). 보낸 그대로(넘긴 글 · 의견 줄의 시각) 적어 두고 그것으로 찾는다
      const until = new Date(Date.now() + claimMs()).toISOString()
      const m = opinionMessage(s, text)
      revising.set(s.id, { chat: origin, at: s.at, until, text, prompt: m.prompt })
      try {
        const c = ctx.agentChats.send(origin.id, { text: m.shown }, m.prompt)
        const it = [...c.items].reverse().find((x) => x.kind === 'user' && x.text === m.shown)
        const line = it?.kind === 'user' ? lineKeyOf(it) : undefined
        const r: Revising = { chat: origin, at: s.at, until, text, prompt: m.prompt, ...(line && { line }) }
        if (stateOf(r) === 'taken') revising.set(s.id, { ...r, taken: true })
        else { revising.set(s.id, r); armClaim(s.id, until) }
        reviseFailed.delete(s.id)
        const file = memoOf(s, text), said = heard(s, text)
        await notify(s.target)
        return { ok: true, suggestion: shown(said), ...(file && { file }) }
      } catch (e) {
        revising.delete(s.id)
        app.log.warn(e, '의견을 제안을 만든 대화에 보내지 못해 한 번짜리 실행으로 넘김')
      }
    }
    const file = oneShot(s, text), said = heard(s, text)
    await notify(s.target)
    return { ok: true, suggestion: shown(said), file }
  })
  /** 보낸 의견을 제안 아래의 말로 남기고 그 제안을 준다 (12/27) */
  const heard = (s: Suggestion, text: string): Suggestion => { addTalk(store(), s.id, { me: true, at: new Date().toISOString(), text }); return suggestionOf(s.id) ?? s }

  /**
   * 한 번짜리 실행에 맡긴다 (#925의 길): 의견을 그 문단을 인용한 질문 기록으로 남기고, 읽기만 하는 한 번짜리 실행이 같은 문단의 새 글을 답하면 그 제안을 바꾼다.
   * released = 제안을 만든 대화가 맡을 시간 안에 맡지 않아 풀린 것 (12/8 #928). 기록 파일을 준다. 기록을 붙일 수 없는 노트면 던진다
   */
  function oneShot(s: Suggestion, text: string, released = false): C.SuggestionOpinionSent['file'] {
    const place = opinionPlace(s)
    if (!place) throw new WorkbenchError(400, t('기록을 붙일 수 없는 노트라 의견을 보낼 수 없습니다', 'This note cannot hold records, so a comment cannot be sent'))
    const root = recordsRoot(place.rid)
    // 기록 파일에 쓰는 글은 한국어 그대로다 (읽는 코드가 한국어로 찾는다)
    const late = released ? '\n(제안을 만든 대화가 정한 시간 안에 이 의견을 맡지 않아 이 컴퓨터의 에이전트가 고칩니다.)' : ''
    const body = s.after ? `${text}\n\n(이 문단을 다음 글로 바꾸자는 에이전트 제안에 대한 의견입니다.)${late}\n${s.after}` : `${text}\n\n(이 문단을 지우자는 에이전트 제안에 대한 의견입니다.)${late}`
    const { entry } = addComment(root, place.target, { kind: '질문', title: place.title, source: place.source, text: body, ...(s.before && s.before.length <= 20_000 && { quote: s.before }) })
    revising.set(s.id, { at: s.at, ...(released && { released: true as const }) })
    reviseFailed.delete(s.id)
    void reviseFromOpinion(s, { ...place, root }, entry.id, text)
      .catch((e: unknown) => {
        const why = e instanceof Error ? e.message : String(e)
        reviseFailed.set(s.id, { why })
        app.log.warn(e, '의견을 받은 제안을 다시 쓰지 못함 (제안은 그대로)')
        try { appendAnswer(root, place.target, entry.id, '앱', `다시 제안하지 못했습니다: ${why}`) } catch { /* 기록이 그사이 없어졌으면 둔다 */ }
      })
      .finally(() => { revising.delete(s.id); void notify(s.target) })
    if (released) void notify(s.target)
    return readComments(root, place.target)
  }

  /** 대화로 보낸 의견을 그 노트(개념노트)의 기록에 메모로 남기고 그 기록 파일을 준다. 기록을 붙이지 않는 노트거나 쓰지 못하면 없음 */
  function memoOf(s: Suggestion, text: string, to?: string): C.SuggestionOpinionSent['file'] {
    const place = opinionPlace(s)
    if (!place) return undefined
    try {
      const root = recordsRoot(place.rid)
      addComment(root, place.target, { kind: '메모', title: place.title, source: place.source, text: opinionMemo(s, text, to), ...(s.before && s.before.length <= 20_000 && { quote: s.before }) })
      return readComments(root, place.target)
    } catch (e) { app.log.warn(e, '대화로 보낸 의견을 기록에 메모로 남기지 못함'); return undefined }
  }

  async function reviseFromOpinion(s: Suggestion, place: { rid: string; root: string; target: string }, id: string, text: string) {
    const repo = repoPath(place.rid)
    const f = readComments(place.root, place.target)
    const source = commentSourceFile(place.root, f)
    const file = source ? path.relative(repo, source) : s.target.kind === 'note' ? s.target.file : undefined
    const prompt = [
      askPrompt(f, id, { repo, ...(file && { file }), rules: projectRules(repo) }),
      '',
      t('이 글은 앱의 「수정 검토」에서 에이전트 제안 하나에 연구자가 남긴 의견입니다. 연구자가 쓴 문단이라 파일은 아직 그대로이고, 제안은 연구자가 승인해야 파일에 쓰입니다.', 'This is a comment the researcher left in the app\'s edit review on one agent suggestion. The researcher wrote the paragraph, so the file is unchanged; a suggestion is written only when the researcher approves it.'),
      t(`지금 파일의 문단:\n${s.before}`, `Paragraph in the file now:\n${s.before}`),
      t(`제안했던 글:\n${s.after || '(없음: 문단을 지우자는 제안)'}`, `Text suggested before:\n${s.after || '(none: the suggestion was to delete the paragraph)'}`),
      ...(s.reason ? [t(`제안의 이유: ${s.reason}`, `Reason given: ${s.reason}`)] : []),
      t('의견을 반영해 이 제안을 고쳐 다시 제안합니다. 무엇을 왜 바꿨는지 한두 줄 적고, 지금 파일의 그 문단을 ```before 블록에 그대로, 새로 제안하는 글을 바로 뒤 ```after 블록에 적습니다(반드시, 이 문단 하나만). 앱이 제안을 그 글로 바꿉니다. 파일은 고쳐지지 않습니다.',
        'Revise the suggestion to reflect the comment and suggest again. Write a line or two on what you changed and why, then put that paragraph of the current file verbatim in a ```before block and the newly suggested text right after in an ```after block (required, this paragraph only). The app replaces the suggestion with that text. The file is not changed.'),
    ].join('\n')
    const answer = await (opts.ask ?? questionRunner(registry.configDir))({ cwd: repo, ...(source && { file: source }), prompt })
    const by = opts.ask ? 'claude' : answeredBy(registry.configDir)
    // 답을 쓰는 사이 승인 · 거절했다: 제안은 끝났으니 답만 기록에 남긴다 (12/28)
    if (!suggestionOf(s.id)) {
      appendAnswer(place.root, place.target, id, by, answer)
      appendAnswer(place.root, place.target, id, '앱', '그사이 제안을 승인하거나 거절해 새 글로 바꾸지 않았습니다.')
      return
    }
    const next = revisedAfter(s, answer)
    if (!next) {
      appendAnswer(place.root, place.target, id, by, answer)
      throw new WorkbenchError(502, t('답에 이 문단을 바꾼 새 글(before/after)이 없어 제안을 바꾸지 못했습니다', 'The answer had no new text (before/after) for this paragraph, so the suggestion was not replaced'))
    }
    const reason = (next.say || text).replace(/\s+/g, ' ').trim().slice(0, 300)
    reviseSuggestion(store(), s.id, { after: next.after, reason, by })
    appendAnswer(place.root, place.target, id, by, `${next.say ? `${next.say}\n\n` : ''}(제안을 새 글로 바꿨습니다. 수정 검토에서 승인하거나 거절합니다.)`)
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
    const top = opts.agentCommits === false ? null : await repoTopOf(targetFileOrNull(target), baseOf(target))
    const { result: hash, writes } = collectWrites(() => revertSmall(io(), target, v.before, v.after))
    if (top) await commitFixRevert(top, writes, c.hash).catch((e: unknown) => app.log.warn(e, '되돌린 작은 고침 커밋 실패'))
    await notify(target)
    return { ok: true, hash }
  })

  /** 확인된 노트 쓰기 시도를 지운다 (사용자가 보았음) */
  app.delete<{ Querystring: { key?: string } }>('/api/agent-edits/attempts', replies(C.EditOk), async (req): Promise<C.EditOk> => {
    const key = req.query.key
    if (!key) throw new WorkbenchError(400, t('key가 필요함', 'key is required'))
    const s = store()
    const target = s.read().attempts.find((a) => a.key === key)?.target
    s.update((d) => { d.attempts = d.attempts.filter((a) => a.key !== key) })
    if (target) await notify(target)
    return { ok: true }
  })
}
