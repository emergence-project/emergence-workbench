// 앱 문서 화면의 읽기 (명세 133 PR 2a, appDocs.ts)와, 화면의 사용자가 고치고 승인하는 길 (PR 5, appDocsWrite.ts · appDocsCheck.ts)
import path from 'node:path'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { splitFront } from '@rw/core'
import * as C from '@rw/core/contract/appDocs'
import { DevStatusQuery, DevStatusReply, DocSearch, DocSearchQuery, FileWorksQuery, FileWorksReply } from '@rw/core/contract/devStatus'
import { outsideApp } from '../adminApp.js'
import { appDocsReader, type PendingDocs } from '../appDocs.js'
import { appDocsChecker } from '../appDocsCheck.js'
import { guardDocs, docsRound, prCommenter } from '../appDocsJob.js'
import { appDocsWriter } from '../appDocsWrite.js'
import { sha256 } from '../approvedText.mjs'
import type { AppWork } from '../appWorktree.js'
import { appFile } from '../agentPaths.js'
import { parseBody, replies } from '../contract.js'
import { devStatus, fileWorksOf, searchDocs, statusChats } from '../devStatus.js'
import { machineName } from '../backup.js'
import { git } from '../git.js'
import { guideDocs } from '../agentEnvironments.js'
import { t } from '../i18n.js'
import { oneComputer } from '../oneComputer.js'
import { withRepoLock } from '../repoLock.js'
import { openWithSystem } from '../materials.js'
import { realGh, type RepoGh } from '../repoStatus.js'
import { repeat } from '../scheduler.js'
import { specTalks } from '../specTalks.js'
import { WorkbenchError } from '../workbench.js'
import { readProtectedList } from '../protectedList.js'
import { fromScreen } from './claudeAccounts.js'
import type { RouteContext } from './context.js'

/**
 * work = 이 앱의 작업 폴더와 PR (없으면 읽기만 한다). 승인을 취소한 명세의 PR을 막은 work를 돌려준다: 합치는 다른 길도 그것을 써야 한다.
 * gh는 실사용 앱(appRepo)만 부른다: 예제 모드와 시험은 GitHub에 묻지 않는다. turns = 에이전트 차례인 피드백 수 (app.ts가 준다. 피드백 기능이 없으면 없다)
 */
export function registerAppDocs(app: FastifyInstance, ctx: RouteContext, turns?: () => number, work?: AppWork, gh: RepoGh | undefined = ctx.opts.appRepo && realGh): AppWork | undefined {
  const { opts, registry } = ctx
  const repo = opts.appRepo ?? opts.aboutRepo
  const root = repo?.root ?? appFile(''), admin = !!repo && !outsideApp(opts), writes = admin && !opts.sandbox && !!work
  const pending: PendingDocs = { text: (p, text, from) => writer?.pending.text(p, text, from) ?? text, saved: (p, from) => writer?.pending.saved(p, from) ?? null, marks: (p) => writer?.pending.marks(p) ?? { pressed: {}, opened: null }, writes: () => writer?.pending.writes() ?? [], checks: () => checker?.rows() ?? [] }
  const talks = writes ? specTalks({ configDir: opts.configDir, personal: opts.personalDir }) : undefined
  const docs = appDocsReader({ root, admin, ...(writes && { pending }), talks, running: () => readProtectedList(), work: () => registry.workFolder, chats: path.join(opts.configDir, 'agent-worktrees'), gh })
  const writer = writes && work ? appDocsWriter({
    docs, work, configDir: opts.configDir, ...(talks && { talks }), chats: () => ctx.agentChats,
    online: () => git(root, ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'], { timeout: 20_000 }).then(() => true, () => false),
    refresh: () => withRepoLock(root, () => git(root, ['fetch', 'origin', 'main'])),
    ...(gh && { commentPr: prCommenter((args) => gh(root, args)) }),
    ...(gh && { stopPr: async (n: number) => { await gh(root, ['pr', 'merge', String(n), '--disable-auto']).catch(() => undefined); await gh(root, ['pr', 'ready', String(n), '--undo']) } }),
  }) : undefined
  // 저절로 여는 확인과 견줌은 한 컴퓨터만. 개인 저장소가 없으면 이 컴퓨터만 쓰는 것으로 본다 (피드백 맡기와 같다, routes/agentChats.ts)
  const { feedbackDir, feedbackSync } = opts
  const claims = feedbackDir && opts.feedbackPublish && feedbackSync ? oneComputer({ dir: feedbackDir, machine: machineName(), pull: feedbackSync }) : undefined
  const checker = writer && appDocsChecker({ docs, writer, configDir: opts.configDir, chats: () => ctx.agentChats, accounts: () => ctx.agentChats?.doneCheck, ...(claims && { claims }) })
  if (writer && checker) repeat(app, { name: '앱 문서', first: 20_000, every: 60_000, run: async () => { void talks?.push(); await docsRound(writer, checker, (m) => console.warn(m)) }, onError: (e) => console.warn(`앱 문서: ${e instanceof Error ? e.message : String(e)}`) })
  // 앱 고치기 대화의 제안 카드 (agentGuideCard.ts): 에이전트는 카드를 열 뿐이고, write는 사용자가 카드에서 「승인」을 누른 뒤에만 불린다
  if (writer) ctx.appDocDoor = {
    read: async (_, p) => {
      const cur = await docs.now(p)
      if (!cur) throw missing()
      return { body: splitFront(cur.text).body, hash: sha256(cur.text), locked: cur.locked }
    },
    check: (_, p, body, seen) => writer.proposed(p, seen, body, 'try'),
    write: async (_, p, body, seen) => { await writer.proposed(p, seen, body, 'approve'); return {} },
  }
  // 에이전트의 「다시 시도」 (doc_pr_retry): 부르는 대화는 대화 쪽이 확인한다 (agentChatsAppPr.ts docRetry). 이 파일의 길은 열지 않는다
  if (checker) ctx.goalCheck = checker.goal
  if (writer) ctx.docRetry = (number) => writer.retryPr(number)
  // 에이전트의 물음 (spec_ask): 원문을 개인 저장소에 적을 뿐이고 공개 명세는 그 대화가 고친다. 부르는 대화는 agentChatsAppPr.ts specAsk가 확인한다
  if (talks) ctx.specAsk = (b) => talks.ask(b)
  /** 쓰는 길은 화면의 사용자만: 에이전트의 요청은 거절한다 */
  const user = (req: FastifyRequest) => {
    if (!fromScreen(req)) throw new WorkbenchError(403, t('앱 문서는 사용자가 화면에서만 고치고 승인합니다', 'Only you can edit and approve the app documents, on the screen'))
    if (!writer || !checker) throw new WorkbenchError(404, t('이 앱은 앱 저장소에 PR을 열지 않습니다', 'This app does not open PRs in the app repository'))
    return { writer, checker }
  }
  const missing = () => new WorkbenchError(404, t('앱 문서에 없는 글입니다', 'Not in the app documents'))

  app.get('/api/app-docs', replies(C.AppDocs), async (): Promise<C.AppDocs> => {
    await checker?.collect()
    return docs.list()
  })
  app.get('/api/app-docs/tree', replies(C.AppDocsTree), async (): Promise<C.AppDocsTree> => {
    const tree = await docs.tree()
    if (!tree) throw missing()
    return tree
  })
  app.get('/api/app-docs/file', replies(C.AppDocFile), async (req): Promise<C.AppDocFile> => {
    const q = parseBody(C.AppDocFileQuery, req.query)
    const file = await docs.file(q.path, q.from)
    if (!file) throw missing()
    return file
  })
  // 개발 현황: 화면과 에이전트(pnpm agent:dev-status · 앱 도구 dev_status)가 이 답 하나를 읽는다
  const feedback = (): number | null => {
    try { return turns?.() ?? null } catch { return null }
  }
  const noStatus = () => new WorkbenchError(404, t('개발 현황은 앱을 개발하는 사람이 설치한 앱에서만 볼 수 있습니다. 이 앱에는 없습니다', 'The development status is only available in the app developer’s installation. This app does not have it'))
  // 파일을 고치기 전에 그 파일을 고치는 다른 일을 본다 (12/27): dev_status의 files, pnpm agent:dev-status <파일>, 중앙의 새 대화 열기
  app.get('/api/app-docs/works', replies(FileWorksReply), async (req): Promise<FileWorksReply> => {
    const q = parseBody(FileWorksQuery, req.query), chats = statusChats(ctx.agentChats?.list() ?? [])
    const r = await fileWorksOf(docs, { files: q.files.split('\n').map((f) => f.trim()).filter(Boolean), chats, at: new Date().toISOString(), not: q.branch ?? chats.find((c) => c.id === q.chat)?.branch, max: q.max })
    if (!r) throw noStatus()
    return r
  })
  app.get('/api/app-docs/status', replies(DevStatusReply), async (req): Promise<DevStatusReply> => {
    const q = parseBody(DevStatusQuery, req.query)
    const r = await devStatus(docs, { chats: statusChats(ctx.agentChats?.list() ?? []), feedback: feedback(), at: new Date().toISOString() }, q.name)
    if (r === undefined) throw noStatus()
    if (!r) throw new WorkbenchError(404, t('개발 현황에 없는 갈래 이름입니다', 'No such section in the dev status'))
    return r
  })
  app.get('/api/app-docs/pr', replies(C.AppDocPrDid), async (req): Promise<C.AppDocPrDid> => {
    const did = await docs.didOf(parseBody(C.AppDocPrQuery, req.query).number)
    if (!did) throw new WorkbenchError(404, t('합친 PR이 아닙니다', 'Not a merged pull request'))
    return { did }
  })
  app.get('/api/app-docs/search', replies(DocSearch), async (req): Promise<DocSearch> => searchDocs(docs, parseBody(DocSearchQuery, req.query).q))
  // 여는 것은 위의 읽기가 주는 파일뿐이다: 받은 경로로 디스크를 열지 않는다
  app.post('/api/app-docs/open', replies(C.AppDocOk), async (req): Promise<C.AppDocOk> => {
    const b = parseBody(C.AppDocOpen, req.body)
    const file = await docs.file(b.path, b.from)
    if (!file) throw missing()
    if (!file.fullPath) throw new WorkbenchError(404, t('이 컴퓨터에 없는 파일입니다', 'This file is not on this computer'))
    await openWithSystem(file.fullPath)
    return { ok: true }
  })

  app.post('/api/app-docs/write', replies(C.AppDocWritten), async (req): Promise<C.AppDocWritten> => {
    const on = user(req), b = parseBody(C.AppDocWriteBody, req.body)
    return b.op === 'words' ? on.checker.approve(b.id) : b.op === 'bundle' ? on.checker.approveBundle(b.path, b.key) : on.writer.do(b)
  })
  app.post('/api/app-docs/write/act', replies(C.AppDocActed), async (req): Promise<C.AppDocActed> => {
    const on = user(req), { chat = null, ...r } = await on.writer.choose(parseBody(C.AppDocWriteAct, req.body))
    return { ...r, chat }
  })
  app.post('/api/app-docs/check', replies(C.AppDocCheck), async (req): Promise<C.AppDocCheck> => {
    const on = user(req)
    return on.checker.start(parseBody(C.AppDocCheckBody, req.body))
  })
  app.get('/api/app-docs/bundle', replies(C.AppDocBundle), async (req): Promise<C.AppDocBundle> => {
    const { checker } = user(req), { path: p } = parseBody(C.AppDocBundleQuery, req.query)
    await checker.collect()
    return checker.bundle(p)
  })
  app.delete('/api/app-docs/check', replies(C.AppDocOk), async (req): Promise<C.AppDocOk> => {
    user(req).checker.drop(parseBody(C.AppDocCheckId, req.query).id)
    return { ok: true }
  })
  app.post('/api/app-docs/todo/take', replies(C.AppDocChat), async (req) => {
    const on = user(req)
    return on.writer.takeTodo(parseBody(C.AppDocTodoTake, req.body).todo)
  })
  /** 잠긴 글을 고치기 전에: 그 글을 받는 에이전트의 환경과 그 글을 적은 파일들 */
  app.get('/api/app-docs/reach', replies(C.AppDocReach), async (req): Promise<C.AppDocReach> => {
    const { path: p } = parseBody(C.AppDocFileQuery, req.query)
    if (!admin) throw missing()
    const g = guideDocs(root), all = [g.agents, ...g.rules, ...g.skills, g.design, ...g.manage, ...g.about].filter((x) => x !== null)
    const files = await docs.mentions(p)
    return { agents: all.find((x) => x.path === p)?.envs.length ?? 0, files: files.length, names: files.slice(0, C.REACH_NAMES) }
  })
  return writer && work ? guardDocs(work, writer.held, writer.keep) : work
}
