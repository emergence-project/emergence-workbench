// 에이전트 대화 (프로젝트 관리 1단계, 2026-10-21): 대화 목록 · 만들기 · 이어서 지시 · 허락 답 · 모드 바꾸기 · 멈추기 · 지우기, 지금 작업 상태
import { listAsk, listPart } from '../agentChatsList.js'
import { zipReply } from '../zipReply.js'
import path from 'node:path'
import type { FastifyInstance } from 'fastify'
import * as C from '@rw/core/contract/agentChats'
import { AppDocRetried, AppDocRetry, SpecAskBody, SpecAsked } from '@rw/core/contract/appDocs'
import { installedPlugins } from '../plugins/index.js'
import { groupRoomOn, LIBRARY_RID, proposalsOn } from '@rw/core'
import { appActivity } from '../appActivity.js'
import { projectContextBrief } from '../projectContext.js'
import { useProjectContext } from '../agentPrompts.js'
import { freshFetch } from '../freshFetch.js'
import fs from 'node:fs'
import { handedAt, MCP_NAME, type AgentRunner, type OneShot } from '../agentChats.js'
import { ProposeCardChats } from '../agentProposeCard.js'
import { ChatUploads, CROP } from '../chatUploads.js'
import { registerAgentRoom } from './agentRoom.js'
import { cloudOk, registerAgentCloud } from './agentCloud.js'
import { CloudLink, cloudPrs, sampleCloud } from '../cloudLink.js'
import { publishPaths } from '../pathsync.js'
import { assertPrivateRemote } from '../personalRepo.js'
import { registerAgentCentral } from './agentCentral.js'
import { registerAgentBoard } from './agentBoard.js'
import { registerAgentCards } from './agentCards.js'
import { registerCanon } from './canon.js'
import { registerAppSpecs } from './appSpecs.js'
import { registerChatOutside } from './agentChatOutside.js'
import { registerChatPrs } from './chatPrs.js'
import { byUser, pickOk, registerClaudeAccounts } from './claudeAccounts.js'
import { keepAccounts } from './appPassword.js'
import { registerNextAccounts } from './nextAccounts.js'
import { registerSettingCard } from './agentSettingCard.js'
import { centralMark } from '../agentSettingCard.js'
import { NextAccounts } from '../nextAccounts.js'
import { ClaudeAccounts, claudeCli } from '../claudeAccounts.js'
import { claudeLogin } from '../agentAccounts.js'
import { setLimitsFile } from '../agentLimits.js'
import { setSpendFile } from '../agentSpend.js'
import { chatExtras, SKILLS_DIR, userSkills } from '../agentExtras.js'
import { scanAdded } from '../envFolders.js'
import { envDeps, envFoldersOf } from './envFolders.js'
import type { AppWork } from '../appWorktree.js'
import { claudeAgentRunner } from '../agentRunner.js'
import { keeperNo, keeperOn } from '../agentKeeper.js'
import { CHAT_TOOL_HEADER } from '../restartHold.js'
import { injectFetch } from '../injectFetch.js'
import type { RunInput } from '../agentRun.js'
import { claudeMcpStore, sampleMcpStore } from '../agentMcp.js'
import { registerAgentMcp } from './agentMcp.js'
import { acpAgentRunner } from '../agentAcp.js'
import { ACP_AGENTS, acpSpecOf, agentsHere, geminiForNew, isAcp, keyForNew } from '../agentKinds.js'
import { customAcp, isCustomId, readCustomAcp } from '../acpCustom.js'
import { registerAcpAgents } from './acpAgents.js'
import { ensureCodexAcp } from '../codexAcp.js'
import { codexAsk } from '../codexCli.js'
import { codexUsageOf } from '../codexUsage.js'
import { gitBoxEnv } from '../gitBox.js'
import { realGh } from '../repoStatus.js'
import { mergeFacts } from '../specMerge.js'
import { shownDocs } from './appVersion.js'
import { fieldTools, keepFor } from '../agentFieldTools.js'
import { registerChatMcp } from '../agentMcpHttp.js'
import { parseBody, replies } from '../contract.js'
import { createMcpServer } from '../mcp.js'
import { madeNote } from '../madeNote.js'
import { commitChecker, mainPrChecker, prChecker, prReader } from '../commitsInApp.js'
import { ghWaitPrs, sampleWaitPrs } from '../feedbackWaits.js'
import { ghClosePrs } from '../prClose.js'
import { errorLog, repeat } from '../scheduler.js'
import { chatCap, chatRoom, MemoryGauge } from '../appMemory.js'
import { threadEnv, withThreadShare } from '../threadShare.js'
import { machineName } from '../backup.js'
import { listAllFeedback, publishFeedback } from '../feedback.js'
import { fromDevice, remoteServer } from '../serverRelay.js'
import { claimedElsewhere, claimFeedback, keepClaims, lastTouched, readClaims, releaseClaims } from '../feedbackClaims.js'
import { keysOf } from '../feedbackGroups.js'
import { otherDevices } from '../devices.js'
import { hubOf } from '../deviceServer.js'
import { agentAnswer } from '../ask.js'
import { writeOrigin, wroteOf } from '../recordOrigin.js'
import { agentLang, t, HERE } from '../i18n.js'
import { isBareLibrary } from '../libraryGuides.js'
import { isBareProject } from '../projectBare.js'
import { WorkbenchError } from '../workbench.js'
import { setLocalChats } from './chatPlace.js'
import { registerAgentChatPast } from './agentChatPast.js'
import { appVersionOf } from './appVersion.js'
import { withVersionHead } from '../agentVersionHead.js'
import { startRoot } from '../workFolder.js'
import type { RouteContext } from './context.js'
import type { SendBody } from '../agentChatsBase.js'
import { refuseCommand, REPORT_FORM } from '../agentPrompts.js'
import { formFields, myFormsText } from '../agentForms.js'
import { agentGuide, devReportOn } from '../agentGuide.js'
import { outsideApp, pushLocked } from '../adminApp.js'
import { chatWorks } from '../feedbackTalking.js'
import { kidTask } from '../taskStart.js'

/** 화면의 입력란에서 사용자가 직접 보낸 말 (다시 시작 기다림에 줄 서지 않는다, agentChatsBase.ts holdsBack) */
const typedBody = (m: C.ChatMessageBody): SendBody => ({ ...m, typed: true })

/** 동시에 도는 대화 수: 예제 · 시험 (맥에서는 남은 메모리와 CPU로, appMemory.ts의 chatRoom, 11/19 · 12/26) */
export const CHAT_LIMIT = 3
/** 이 컴퓨터의 여유를 다시 재고 줄 선 대화를 시작해 보는 간격 */
const MEMORY_EVERY = 15_000

/** 중앙 메모 파일 (시안 §9 ⑤): 개인 저장소가 있으면 agent/central-memo.md로 두고 써지면 올린다, 없으면 이 컴퓨터 설정 폴더 */
const MEMO_PATH = 'agent/central-memo.md'
/** 의도 장부 (agentCentralReview.ts, 11/23): 사용자의 말 그대로라 공개 저장소가 아닌 개인 저장소에, 메모 옆 */
const LEDGER_PATH = 'agent/central-decisions.json'
/** 끝낸 말 목록 (11/30, agentCentralReview.ts endedFile): 장부 파일 모양을 옛 버전 그대로 두려고 따로 둔다. 있을 때만 함께 올린다 */
const LEDGER_ENDED_PATH = 'agent/central-decisions-ended.json'

export function registerAgentChats(app: FastifyInstance, ctx: RouteContext, runner?: AgentRunner, appWork?: AppWork, others?: Record<string, AppWork>): ProposeCardChats {
  const { registry, broadcast, repoPath } = ctx
  // 앱을 연 뒤에 올릴 권한이 없어진 것을 알 수 있다 (appPush.ts appPushAtStart): 앱 고치기는 쓸 때마다 지금 값을 본다 (명세 141)
  const locked = () => pushLocked(ctx.opts)
  const apps = appWork && others && Object.keys(others).length ? others : undefined
  const personal = ctx.opts.personalDir
  const kept = (rel: string, local: string, message: string, also: string[] = []) => personal
    ? { file: path.join(personal, rel), where: 'personal' as const, publish: async () => { await assertPrivateRemote(personal); await publishPaths(personal, [rel, ...also.filter((a) => fs.existsSync(path.join(personal, a)))], { message }) } }
    : { file: path.join(registry.configDir, local), where: 'local' as const }
  const centralMemo = () => ({ ...kept(MEMO_PATH, 'central-memo.md', 'Update central memo'), decisions: kept(LEDGER_PATH, 'central-decisions.json', 'Update intent ledger', [LEDGER_ENDED_PATH]) })
  // 저절로 맡기기는 한 컴퓨터만: 개인 저장소에 맡은 컴퓨터를 적어 올린 뒤 맡는다 (feedbackClaims.ts, 10/22). 개인 저장소가 없으면 이 컴퓨터만 쓰는 것으로 본다
  const fbDir = ctx.opts.feedbackDir
  const pull = ctx.opts.feedbackSync
  const claims = fbDir && ctx.opts.feedbackPublish && pull ? (() => {
    const deps = { dir: fbDir, machine: machineName(), pull, publish: () => publishFeedback(fbDir) }
    const unsent = new Set<string>()
    return {
      taken: (key: string, since: number, machine?: string) => claimedElsewhere(fbDir, key, machine ?? deps.machine, since) !== null,
      // machine을 주지 않으면 이 컴퓨터의 앱 대화가 맡는다. 돕는 맥 · 앱 밖 에이전트의 맡음은 답을 적으면 끝난다 (feedbackClaims.ts)
      claim: (key: string, since: number, machine?: string) => claimFeedback({ ...deps, machine: machine ?? deps.machine }, key, since, !machine),
      keep: (keys: string[]) => keepClaims(deps, keys, unsent),
      pull,
    }
  })() : fbDir ? {
    // 개인 저장소가 없어도 앱 밖 에이전트(MCP feedback_read take · pnpm agent:feedback --me)가 이 폴더의 handoff.yaml에 적은 맡음은 본다 (12/1 검토).
    // 이 컴퓨터의 맡기는 전처럼 적지 않는다 (올릴 곳이 없다)
    local: true as const,
    taken: (key: string, since: number, machine?: string) => claimedElsewhere(fbDir, key, machine ?? machineName(), since) !== null,
    claim: async (key: string, since: number, machine?: string) => claimedElsewhere(fbDir, key, machine ?? machineName(), since) === null,
  } : undefined
  // 에이전트 제안을 검수하는 대화(12/2, plugins/proposals)에는 검수 도구를 더한다
  const screening = (id?: string) => { try { return !!id && !!ctx.agentChats?.get(id).screen } catch { return false } }
  // 아직 첫 줄 제목인 대화에는 제목 짓기 도구를 더한다 (12/2, agentChatTitle.ts). Codex · Gemini의 HTTP 입구는 부를 때마다 다시 만들어 지은 뒤에는 빠진다
  // 받는 지침을 프롬프트에 받은 대화만 rules가 사용자 원칙을 빼고 준다 (12/4 D1). 다른 앱을 고치는 대화 · 모르는 대화는 받지 않았다고 본다
  const guidedChat = (id?: string, central?: boolean) => { try { return id ? !!ctx.agentChats?.guided(id) : !!central } catch { return false } }
  const otherApp = (id?: string) => { try { return !!id && !!ctx.agentChats?.get(id).scope.app } catch { return false } }
  const debating = (id?: string) => { try { return !!id && ctx.agentChats?.get(id).rid === C.DEBATE_RID } catch { return false } }
  /** 연구 대화의 목록에서 뺄 것 (agentNoteTools.ts · agentFieldTools.ts). 토론은 전과 같다 */
  const keptTools = keepFor<ReturnType<typeof fieldTools>>()
  const researchTools = (id: string) => {
    const c = ctx.agentChats?.list().find((x) => x.id === id)
    const rids = c ? [c.rid, ...(c.scope.also ?? [])] : []
    const wbs = () => rids.flatMap((r) => { try { return [ctx.taskWbOf(r)] } catch { return [] } })
    const made = madeNote(registry.ui, rids.map((r) => { try { return { id: r, formats: ctx.taskWbOf(r).readResearch().outputFormats } } catch { return { id: r } } }))
    return { library: c?.rid === LIBRARY_RID, made, proposals: !!c && c.rid !== LIBRARY_RID && proposalsOn(registry.agents, c.rid), ...(ctx.agentChats?.noteToolsOff(id) ?? { notesOff: true }),...(!debating(id) && keptTools(id, () => fieldTools(wbs(), registry.libraryPath))) }
  }
  const mcpFor = (appChat?: string, central?: boolean, chat?: string) => createMcpServer({ baseUrl: 'http://workbench.local', key: ctx.opts.key, fetch: injectFetch(app, { [CHAT_TOOL_HEADER]: '1', ...(central && centralMark()) }), during: async (run) => ctx.agentChats ? ctx.agentChats.duringTool(chat ?? appChat, run) : run(), appChat, otherApp: otherApp(appChat), central, chat, debate: debating(chat), naming: !!chat && !!ctx.agentChats?.naming(chat), main: !!chat && !!ctx.agentChats?.isMain(chat), commits: !!chat && !!ctx.agentChats?.commits(chat), asked: chat ? ctx.agentChats?.askedOf(chat)?.kind : undefined, converts: !!chat && !!ctx.agentChats?.convertsOf(chat), ...(!appChat && !central && chat && researchTools(chat)), screen: screening(appChat), ...(!appChat && (central || chat) && { forms: () => myFormsText(registry.configDir) }), guided: guidedChat(appChat ?? chat, central),
    wroteRecord: (rid, target, entry) => { const id = chat ?? appChat; if (id) ctx.agentChats?.noteWrote(id, wroteOf(rid, target, entry)) } })
  // Codex · Gemini (10/30, ACP): 대화마다 앱 MCP를 HTTP 입구로 연다 (agentMcpHttp.ts)
  const chatMcp = registerChatMcp(app, mcpFor)
  // 중앙 대화의 작업 폴더 (11/16): 앱 저장소가 있으면 그것을 읽기로, 없으면 설정 폴더 안 빈 폴더.
  // 12/1 (이슈 #880): 이 컴퓨터에 작업 폴더를 적었고 쓸 수 있으면 거기서, 아니면 앱 폴더에서 (workFolder.ts. 차례마다 다시 본다)
  const centralDir = () => { const d = startRoot(ctx.opts.appRepo?.root, registry.workFolder) ?? path.join(registry.configDir, 'central'); fs.mkdirSync(d, { recursive: true }); return d }
  // Claude 계정 여럿 (11/16): 대화 종류마다 계정 폴더. 예제 · 시험은 이 컴퓨터의 claude 대신 아무것도 하지 않는 명령을 띄운다
  const fake = runner ? { cli: () => (process.platform === 'win32' ? undefined : '/usr/bin/true') } : {}
  const accounts = new ClaudeAccounts(registry.configDir, runner ? fake : { global: true })
  // Codex 계정 여럿 (11/20 시안 4절) · 계정마다 한도 (agentLimits.ts: Claude는 대화가 보낸 값을 설정 폴더에 적어 둔다)
  const codexAccounts = new ClaudeAccounts(registry.configDir, { ...fake, kind: 'codex' })
  const next = new NextAccounts(path.join(registry.configDir, 'next-accounts.json'), { claude: accounts, codex: codexAccounts }, { sample: !!runner })
  if (!runner) setLimitsFile(path.join(registry.configDir, 'agent-limits.json'))
  // 종류마다 고른 옛 계정을 기본 하나로 (명세 138). 돈이 드는지는 적어 둔 답(agent-limits.json)으로 보므로 그 파일을 정한 뒤에
  accounts.settleKinds(); codexAccounts.settleKinds()
  if (!runner) setSpendFile(path.join(registry.configDir, 'agent-spend.json'))
  // 실제 맥: 남은 메모리와 CPU로 연다. cap은 이 컴퓨터의 안전 상한, picked는 사용자가 고른 동시 실행 수 (예제 · 시험은 고정 CHAT_LIMIT)
  const gauge = runner ? undefined : new MemoryGauge()
  const cap = runner ? CHAT_LIMIT : chatCap()
  const picked = () => { const n = registry.agents.limits?.chats; return n && Math.min(n, cap) }
  const room = (live: number, fresh: number) => chatRoom(live, fresh, gauge?.current, cap, registry.agents.limits?.chats)
  // 앱 고치기 · 중앙 대화의 차례 머리에 도는 앱의 버전 한 줄 (11/29 0½단계, agentVersionHead.ts). 앱 저장소가 있는 컴퓨터에서만.
  // 다른 앱을 고치는 대화는 도는 앱이 그 앱이 아니라 붙이지 않는다
  // 계산 스레드 수의 처음 값도 모든 실행기에 준다 (12/23, threadShare.ts). 예제 · 시험의 가짜 실행기에는 주지 않는다
  const shared = (r: AgentRunner): AgentRunner => runner ? r : withThreadShare(r, () => threadEnv(picked()))
  const headed = (r: AgentRunner): AgentRunner => !ctx.opts.appRepo ? shared(r) : withVersionHead(shared(r), async (input) => {
    if (input.appChat && chats.get(input.appChat).scope.app) return null
    return (await appVersionOf(app, ctx, input.cwd))?.line ?? null
  })
  /** 합친 커밋이 지금 도는 앱에 들어 있나 (피드백의 「반영됨」과 app_merge의 답이 함께 쓴다) */
  const inApp = ctx.opts.appRepo ? ((repo) => commitChecker(repo.root, () => repo.running))(ctx.opts.appRepo) : undefined
  const prInApp = ctx.opts.appRepo ? ((repo) => prChecker(repo.root, () => repo.running))(ctx.opts.appRepo) : undefined
  // 대화가 쓰는 바깥 MCP 서버 (12/2, agentMcp.ts): 서버마다 고른 환경에만 붙인다. 예제 · 시험은 이 컴퓨터의 설정을 보지 않는다
  const mcpStore = runner ? sampleMcpStore() : claudeMcpStore(registry.configDir, MCP_NAME, claudeCli)
  const ridOf = (input: RunInput): string => { const id = input.appChat ?? input.chat; return input.central || !id ? C.CENTRAL_RID : chats.get(id).rid }
  const withMcp = (r: AgentRunner): AgentRunner => Object.assign((input: RunInput) => r({ ...input, connectors: (n: string) => mcpStore.allowed(n, ridOf(input)) }), { ...r })
  // 프로젝트 대화가 처음부터 아는 그 프로젝트의 목록 (명세 87 PR 1). 읽지 못하면 넣지 않는다
  useProjectContext((rid) => { try { return projectContextBrief(registry.get(rid)) } catch { return '' } })
  const customRunners = new Map<string, AgentRunner>() // Antigravity와 더한 ACP 에이전트 (12/14): 그 명령 · 인자마다 실행기 하나
  const working = new Set<string>()
  const uploads = new ChatUploads(path.join(registry.configDir, 'agent-uploads'))
  const keepers = path.join(registry.configDir, 'keepers')
  const noKeeper = keeperNo(keepers, { sample: !!runner, service: !!(ctx.opts.agentKeeper || ctx.opts.appRepo?.steps?.canRestart()) })
  ctx.keeperNo = () => noKeeper
  const keeper = noKeeper ? undefined : { root: keepers, on: () => keeperOn(registry.configDir), quits: () => !!ctx.opts.agentKeeper?.quits }
  const chats: ProposeCardChats = new ProposeCardChats({
    dir: path.join(registry.configDir, 'agent-chats'), uploads,
    ...(keeper && { keeper }),
    runner: withMcp(headed(runner ?? claudeAgentRunner(mcpFor))),
    ...(!runner && { others: { codex: headed(Object.assign(acpAgentRunner(ACP_AGENTS.codex, chatMcp, registry.configDir), { usage: codexUsageOf(registry.configDir) })), gemini: headed(acpAgentRunner(ACP_AGENTS.gemini, chatMcp, registry.configDir)) } }),
    ...(!runner && { geminiForNew: () => geminiForNew(registry.configDir), customIds: () => readCustomAcp(registry.configDir).map((x) => x.id), otherFor: (agent: string) => {
      const spec = acpSpecOf(agent, registry.configDir)
      if (!spec?.custom) return undefined
      const key = JSON.stringify([spec.id, spec.bin, spec.args])
      let r = customRunners.get(key)
      if (!r) { r = headed(acpAgentRunner(spec, chatMcp, registry.configDir)); customRunners.set(key, r) }
      return r
    } }),
    // 여유가 없으면 지금 도는 수: 피드백을 저절로 맡는 일(agentFeedbackTick.ts)이 자리가 없을 때 줄만 늘리지 않게 (12/26)
    get limit(): number { const { live, fresh } = chats.loadNow(), top = picked() ?? cap; return room(live, fresh).ok ? top : Math.min(top, live) },
    room,
    project: (rid) => rid === C.CENTRAL_RID || rid === C.DEBATE_RID ? { repo: centralDir(), title: t('중앙', 'Central'), ...(ctx.opts.appRepo && { appRoot: ctx.opts.appRepo.root }) } : ((r) => ({ repo: repoPath(rid), title: rid === LIBRARY_RID ? t('지식 · 문헌 라이브러리', 'Knowledge · literature library') : r?.title ?? rid, ...(r && { state: r.state }) }))(registry.list().find((r) => r.id === rid)),
    readable: () => [...(registry.libraryPath ? [registry.libraryPath] : []), ...registry.list().map((r) => r.path)],
    lent: () => { const at = registry.list().map((r) => ({ rid: r.id, repo: r.path })); const all = [...at.map((x) => x.repo), ...(registry.libraryPath ? [registry.libraryPath] : [])]; return installedPlugins().flatMap((p) => p.lends?.(registry.configDir, at) ?? []).map((l) => ({ ...l, others: all.filter((r) => r !== l.repo) })) },
    extraDirs: () => (registry.libraryPath ? [registry.libraryPath] : []),
    scanFolders: () => scanAdded(registry.envFolders, ctx.agentChats?.ownFolders()),
    folders: (c, own) => envFoldersOf(ctx, c, [SKILLS_DIR, ...userSkills().map((s) => s.dir)], own),
    env: envDeps(ctx),
    notify: (c) => {
      broadcast({ type: 'agent-chat', research: c.rid, id: c.id }); ctx.chatChanged?.(c)
      // 맡은 대화가 일을 시작하거나 마치면 피드백의 차례가 바뀐다 (feedbackTalking.ts)
      if (chatWorks(c) === working.has(c.id)) return
      if (working.has(c.id)) working.delete(c.id)
      else working.add(c.id)
      broadcast({ type: 'feedback', research: null })
    },
    draft: (c, text) => broadcast({ type: 'agent-draft', research: c.rid, id: c.id, text }),
    get app() { return locked() ? undefined : appWork },
    ...(!runner && ctx.opts.appRepo && { mergeFacts: mergeFacts({ root: ctx.opts.appRepo.root, gh: realGh, docs: () => shownDocs(app, ctx) }) }),
    get apps() { return locked() ? undefined : apps },
    opened: { ...(appWork && { app: appWork }), ...(apps && { apps }) },
    ...(ctx.opts.feedbackDir && { feedback: { dir: ctx.opts.feedbackDir, written: () => ctx.feedbackWritten?.(), ...(claims && { claims }), elsewhere: () => !!remoteServer(ctx.opts), helpers: { free: () => hubOf(ctx).free(), assign: (name, keys) => hubOf(ctx).assign(name, keys), unstarted: () => hubOf(ctx).unstarted() } } }),
    settings: () => registry.agents,
    keyed: (b) => { keyForNew(b, registry.configDir, !!runner) },
    chatStart: (rid) => {
      const own = registry.chatStart(rid)
      // 고른 뒤에 목록에서 뺀 에이전트: 열 수 없으니 권한만 따른다
      return own && isCustomId(own.agent) && !customAcp(registry.configDir, own.agent) ? { ...(own.trust && { trust: own.trust }) } : own
    },
    // 받는 지침 · 말 (12/4 D1): 소개 절은 이 서버의 앱(저장소 또는 내려받은 앱 폴더), 사용자 원칙은 설정 폴더의 개인 저장소 사본
    // 지침을 만들지 못하면 대화를 멈추지 않고 옛 안내(AGENTS.md · rules부터)로 연다 (12/4 D1 독립 검토)
    guide: (o) => { try { return agentGuide({ ...o, configDir: registry.configDir, devReport: devReportOn(outsideApp(ctx.opts), registry.agents) }) } catch (e) { console.warn(`받는 지침을 만들지 못함: ${(e as Error).message}`); return '' } },
    report: () => formFields(REPORT_FORM, undefined, registry.configDir),
    lang: () => agentLang(registry.ui?.language),
    bare: (rid) => { try { return rid === LIBRARY_RID ? isBareLibrary(registry.libraryPath, registry.researchPaths()) : isBareProject(registry.get(rid), registry.tutorial) } catch { return false } },
    // 단체방 · 토론 (12/2): 이 컴퓨터의 config.yaml plugins: group-room. 새 설치는 꺼짐, 옛 설치는 켜짐
    groupRoom: () => groupRoomOn(registry.plugins),
    accounts: { claude: accounts, codex: codexAccounts }, next,
    // 하위 대화의 첫 안내에 싣는 서버 주소 (듣는 포트 그대로, 11/30 피드백 「하위 대화」)
    server: () => { const a = app.server.address(); return a && typeof a === 'object' ? { url: `http://127.0.0.1:${a.port}`, sample: !!ctx.opts.sandbox, locked: !!ctx.opts.key && (ctx.opts.keyMode?.required ?? true) } : undefined },
    // Codex 검토 (11/9): 묻기와 같은 codex exec, 읽기 전용. 예제 · 시험은 실행기의 것
    ...(runner ? runner.review && { review: runner.review } : { review: (o: OneShot) => codexAsk(registry.configDir, o.cwd, o.prompt, undefined, { ...o, env: gitBoxEnv(o.cwd) }) }),
    ...(inApp && { inApp }),
    ...(prInApp && { prInApp }),
    ...(ctx.opts.appRepo && { prOnGithub: prReader(realGh, ctx.opts.appRepo.root), prOnMain: mainPrChecker(ctx.opts.appRepo.root) }),
    // 다시 시작을 기다리는 동안 저절로 여는 새 차례는 줄을 선다 (routes/settings.ts가 기다림을 시작 · 끝낸다). 다시 시작을 건 뒤에는 모두
    // 백그라운드 실행기를 켰으면 새 차례도 다시 켠 뒤 이어지므로 줄 세우지 않는다 (명세 162)
    holding: () => ctx.restartHold?.holding(keeper?.on()) ?? false,
    recordAnswer: (rid, rec, text, edits) => {
      const changed = edits.length ? [t('고친 곳 (아래 「고친 곳 검토」에서 승인. 내가 쓴 문단은 제안으로 남아, 받아야 노트에 씁니다):', 'Changed (approve under "Review changes" below; paragraphs you wrote stay as suggestions until you take them):'), ...edits.map((e) => `- ${e.file} +${e.added} −${e.removed}`)].join('\n') : ''
      agentAnswer(ctx.recordsRoot(rid), rec.target, rec.id, 'claude', [text, changed].filter(Boolean).join('\n\n'))
    },
    originAnswer: (rec, by, seen, a) => writeOrigin(ctx.recordsRoot(rec.rid), rec, by, seen, a),
  }, centralMemo())
  ctx.agentChats = chats
  chats.kidTask = (rid, id) => kidTask(ctx.taskWbOf(rid), rid, id, chats.listAll())
  ctx.chatCap = cap
  ctx.appWorkDir = (id) => chats.appWorkDir(id)
  // 다른 컴퓨터의 대화 (agentShare.ts): 맞추기가 받아 둔 개인 저장소 사본에서 읽는다
  chats.shareDir = ctx.opts.backup?.dir
  // 피드백이 기다리는 PR (명세 145). 예제 모드는 정해 둔 PR
  chats.waitPrs = ctx.opts.sandbox ? sampleWaitPrs : ctx.opts.appRepo && ghWaitPrs(ctx.opts.appRepo.root)
  chats.closePrs = ctx.opts.sandbox || !ctx.opts.appRepo ? undefined : ghClosePrs(ctx.opts.appRepo.root) // pr_close. 예제 모드는 닫지 않는다
  chats.retryDocPr = ctx.docRetry // doc_pr_retry (routes/appDocs.ts)
  chats.specTalks = ctx.specTalks // spec_ask와 올리기 전의 검사 (routes/appDocs.ts)
  // 오래된 대화 정리 (11/16 시안 §6): 끝나고 7일 지난 대화를 보관하고 요약 · 압축한다. 1시간마다 (예제 · 시험은 돌리지 않는다)
  if (!runner) repeat(app, { name: '오래된 대화 정리', first: 5 * 60_000, every: 60 * 60_000, run: () => { chats.followState(); return chats.tidy() } })
  const care = (name: string, first: number, every: number, run: () => Promise<unknown>) => { if (appWork) repeat(app, { name, first, every, run: async () => { if (!locked()) await run() } }) }
  // 피드백 대화 돌보기 (CI 빨강 다시 보내기 · 합치기 · 반영됨 · 저절로 맡기기): 1분마다
  if (ctx.opts.feedbackDir) care('피드백 대화 돌보기', 60_000, 60_000, () => chats.tickFeedback())
  // 올린 PR의 CI 상태 (「이 대화」 기본정보의 CI 줄, 12/23): 도는 동안만 1분마다
  care('CI 상태 보기', 60_000, 60_000, () => chats.tickCi())
  // 멈춘 일(통과했는데 합쳐지지 않은 PR · 맡은 대화가 없는 PR · 사라진 합치기 카드)을 중앙에 한 번 알리기 (12/28): 10분마다
  care('멈춘 일 찾기', 3 * 60_000, 10 * 60_000, () => chats.tickStalled())
  // 끝난 대화(PR을 합쳤거나 보관한 것)의 작업 폴더 치우기 (11/25): 10분마다. 잃을 것이 있는 폴더는 두고, 시안은 남긴다
  care('작업 폴더 치우기', 2 * 60_000, 10 * 60_000, async () => { const n = await chats.tidyWorktrees(); if (n) appActivity()?.did({ what: 'tidy', n }) })
  // 실패는 버려도 된다: 위의 「피드백 대화 돌보기」가 1분 안에 같은 일을 다시 하고, 그때의 실패를 앱 이력에 적는다
  if (appWork && ctx.opts.feedbackDir) ctx.feedbackSaved = () => { if (!locked()) void chats.pickFeedback().catch(() => undefined) }
  // 맡음을 푼 것을 올리지 못하면 다른 컴퓨터는 아직 맡은 것으로 보고 그 피드백을 건너뛴다: 하던 일은 이어 가되 까닭을 앱 이력에 남긴다
  const claimLog = errorLog('피드백 맡음 올리기')
  const shareClaims = (dir: string) => publishFeedback(dir).then(() => claimLog.ok(), (e: unknown) => claimLog.fail(e))
  // 피드백 돕기 (11/23 안 A). 서버: 늦은 돕는 맥이 맡은 항목의 맡음을 풀고 다시 맡긴다 (1분마다)
  if (fbDir) care('늦은 피드백 맡음 풀기', 60_000, 60_000, async () => {
    const lapsed = hubOf(ctx).lapsed()
    let n = 0
    for (const l of lapsed) { n += releaseClaims(fbDir, l.keys, l.name); chats.unpick(l.keys) }
    if (n) await shareClaims(fbDir)
    if (lapsed.length) await chats.pickFeedback()
  })
  // 돕는 맥: 설정 › 기기 관리에서 켜 두었고 서버가 따로 있으면, 1분 알림에 자리를 싣고 서버가 맡긴 피드백을 이 맥에서 시작한다 (routes/devices.ts)
  if (appWork && fbDir) ctx.feedbackHelp = {
    info: () => {
      const slots = registry.agents.helper
      if (locked() || !slots || !remoteServer(ctx.opts)) return undefined
      const live = chats.liveFeedback()
      return { slots, busy: Math.min(live.count, 50), keys: live.keys.slice(0, 50) }
    },
    start: async (keys) => {
      await pull?.().catch(() => undefined)
      try { chats.handOff(keys, undefined, true) } catch (e) {
        // 시작하지 못하면 맡음을 풀어 서버가 다시 맡기게 한다
        if (releaseClaims(fbDir, keys, machineName())) await shareClaims(fbDir)
        throw e
      }
    },
    drop: (keys) => chats.dropFeedback(keys),
  }
  // 메모리와 CPU를 재고, 여유가 돌아왔으면 줄 선 대화를 시작한다 (11/19 · 12/26)
  if (gauge) {
    void gauge.refresh()
    repeat(app, { name: '줄 선 대화 시작하기', first: MEMORY_EVERY, every: MEMORY_EVERY, run: async () => { await gauge.refresh(); chats.drain(); chats.tellQueue() } })
  }
  // 중앙 대화 깨우기 (11/18): 하위 대화의 PR이 합쳐졌는지 · CI가 실패했는지 1분마다
  care('중앙 대화 깨우기', 60_000, 60_000, () => chats.tickCentral())
  // 닫기 시작할 때 바로 (onClose는 도는 요청이 끝난 뒤에 온다: 허락을 기다리는 에이전트의 MCP 요청이 그것을 막는다)
  app.addHook('preClose', async () => chats.stopAll())
  // 「끝나면 보관」으로 고른 대화 (agentArchiveLater.ts)
  repeat(app, { name: '끝난 대화 보관', first: 10_000, every: 10_000, run: async () => chats.tickArchiveLater() })
  // 한도 뒤에 이어 가기 (명세 137, agentNextChats.ts): 때가 된 대화를 잇고, 정한 만큼 쓴 맡긴 일을 다음 계정으로
  repeat(app, { name: '한도 뒤 이어 가기', first: 10_000, every: 30_000, run: async () => chats.tickLimits(Date.now(), () => broadcast({ type: 'agent-accounts', research: null })) })
  // 앱이 다시 켜질 때 돌던 대화를 이어 간다 (서버가 다 뜬 뒤 잠깐 기다렸다가)
  // 꺼진 사이에도 백그라운드 실행기 아래에서 돈 대화에는 먼저 다시 붙는다 (명세 162)
  // 포트를 연 뒤에: 다시 붙은 에이전트가 부를 앱 도구의 주소가 있어야 한다. 그 전에 이어 갈 때가 되면 먼저 붙는다
  let attach = () => { attach = () => undefined; chats.reattach() }
  app.addHook('onListen', async () => attach())
  const resumeTimer = setTimeout(() => { attach(); chats.resumeRestarted() }, 5_000)
  resumeTimer.unref()
  app.addHook('onClose', async () => clearTimeout(resumeTimer))

  // 대화를 서버에서 (chatPlace.ts): 이 컴퓨터의 대화는 서버로 넘기지 않고, 서버 목록에 「이 맥」으로 더한다
  setLocalChats(app, { has: (id) => { try { chats.get(id); return true } catch { return false } }, list: (rid, also) => chats.list(rid, also), find: (q, stopped) => chats.findSaid(q, { here: true, stopped }), kids: () => chats.centralState().kids })
  registerAgentChatPast(app, chats)
  // also=1: 이 프로젝트를 함께 보는 대화도 (에이전트 칸, 명세 59)
  // part: 보관한 대화를 떼어 보낸다 (agentChatsList.ts)
  app.get<{ Querystring: { rid?: string; also?: string; part?: string } }>('/api/agent-chats', { ...replies(C.ChatList), onSend: zipReply }, async (req): Promise<C.ChatList> => ({ ...listPart(chats.listAll(), listAsk(req.query)), limit: picked() ?? cap, app: chats.app, ...(chats.otherApps.length && { apps: chats.otherApps }), handOff: chats.handOffOk, ...(ctx.opts.appPush?.push === false && { locked: ctx.opts.appPush.repo }) }))

  /** 고를 수 있는 모델 (맥의 Claude Code에게 물어 30분 기억, 못 띄우면 빈 목록) */
  // 저장소 스킬은 그 대화가 받는 것과 같은 곳에서 (agentChatsRun.ts skillsRepo): 앱 고치기는 앱 저장소(작업 폴더도 같은 스킬), 중앙 · 토론은 받지 않는다
  app.get<{ Querystring: { rid?: string; agent?: string } }>('/api/agent-chats/extras', replies(C.ChatExtras), async (req): Promise<C.ChatExtras> => {
    const rid = req.query.rid
    const repo = !rid || rid === C.CENTRAL_RID || rid === C.DEBATE_RID ? undefined
      : rid === C.APP_RID ? ctx.opts.appRepo?.root
      : (() => { try { return repoPath(rid) } catch { return undefined } })()
    const x = chatExtras(MCP_NAME, repo, isAcp(req.query.agent))
    return rid ? { ...x, connectors: x.connectors.filter((s) => mcpStore.allowed(s.name, rid)) } : x
  })
  app.get<{ Querystring: { agent?: string } }>('/api/agent-chats/models', replies(C.ChatModels), async (req): Promise<C.ChatModels> => ({ models: await chats.models(isAcp(req.query.agent) ? req.query.agent : undefined) }))
  /** 대화를 맡길 수 있는 에이전트 (Claude · Codex · Gemini): 깔렸는지 · 로그인했는지 · 깔 명령 */
  registerAcpAgents(app, registry.configDir, !!runner)
  chats.agentsHere = () => agentsHere(undefined, registry.configDir) // chat_open의 에이전트 칸
  app.get('/api/agent-chats/agents', replies(C.ChatAgents), async (): Promise<C.ChatAgents> => {
    // codex는 있는데 연결부가 없으면 뒤에서 받는다 (다음에 읽을 때 Codex가 깔린 것으로 보인다)
    if (!process.env.VITEST) void ensureCodexAcp(registry.configDir)
    const agents = agentsHere(undefined, registry.configDir)
    // 예제 모드 · 시험(실행기를 넣은 앱)은 이 컴퓨터의 실제 계정을 보이지 않는다: 그림 · CI 산출물에 남지 않게 예제 계정으로
    // Claude는 이 컴퓨터에 없어도 있는 것으로: 계정 목록의 예제가 로그인한 Claude라, 없다고 하면 한 줄에서 어긋난다 (12/27)
    return { agents: runner ? agents.map(({ email: _e, plan: _p, ...a }) => (a.id === 'claude-code' ? { ...a, installed: true, login: true, email: 'name@example.com', plan: 'Max' } : a)) : agents.map((a) => (a.id === 'claude-code' && a.installed ? { ...a, ...claudeLogin(accounts.state().accounts.map((x) => x.login)) } : a)) }
  })


  const device = fromDevice(ctx.opts)
  ctx.cloudOpened = (chat, session) => chats.cloudOpened(chat, session)
  // 클라우드 (명세 154). 예제 모드는 로그인한 척만 하고, 시험은 GitHub을 쓰지 않는다
  registerAgentCloud(app, chats, {
    link: ctx.opts.sandbox ? sampleCloud(registry.configDir) : new CloudLink({ configDir: registry.configDir, accounts, ...(ctx.opts.appRepo && { root: ctx.opts.appRepo.root }) }),
    pr: runner || !ctx.opts.appRepo ? async () => undefined : cloudPrs(realGh, ctx.opts.appRepo.root),
    names: () => registry.list().flatMap((r) => [r.id, r.title]), device,
  })
  /** 입력란에 올린 파일 하나 (12/26, chatUploads.ts). 보내기 직전에 올리고, 돌려준 ref를 첨부로 보낸다. chat · here는 어느 컴퓨터가 받을지 정한다 (chatPlace.ts) */
  app.put<{ Querystring: { name?: string; chat?: string; here?: string }; Body: Buffer }>('/api/agent-chats/files', { bodyLimit: C.CHAT_FILE_MAX, ...replies(C.ChatFileUp) }, async (req): Promise<C.ChatFileUp> => uploads.add(req.query.name ?? '', Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)))
  /** 보내지 못해 다시 보낼 때: 전에 올린 파일(ref)을 다시 쓸 수 있는가. 올릴 때와 같은 컴퓨터가 답한다 */
  app.get<{ Querystring: { ref?: string; chat?: string; here?: string } }>('/api/agent-chats/files', replies(C.ChatFileHave), async (req): Promise<C.ChatFileHave> => ({ have: uploads.has(req.query.ref ?? '', req.query.chat) }))
  /** 댓글로 고른 영역의 그림 (12/28, 웹의 attachCrop.ts): 올리기와 대화에서 보기. 앞 버전의 서버에는 이 길이 없어 404이고, 화면은 그림 없이 보낸다 */
  app.put<{ Querystring: { chat?: string; here?: string }; Body: Buffer }>('/api/agent-chats/files/crop', { bodyLimit: 5 * 1024 * 1024, ...replies(C.ChatFileUp) }, async (req): Promise<C.ChatFileUp> => uploads.add(CROP, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)))
  app.get<{ Querystring: { ref?: string; chat?: string } }>('/api/agent-chats/files/crop', async (req, reply) => {
    const file = uploads.crop(req.query.ref ?? '', req.query.chat)
    if (!file) throw new WorkbenchError(404, t('영역 그림이 없습니다', 'No picture of the area'))
    // 번호마다 한 번만 쓰는 파일이라 다시 받지 않는다
    return reply.type('image/jpeg').header('cache-control', 'private, max-age=86400, immutable').send(fs.createReadStream(file))
  })
  uploads.sweep()
  app.post('/api/agent-chats', { bodyLimit: C.CHAT_BODY_MAX, ...replies(C.ChatOne) }, async (req): Promise<C.ChatOne> => {
    const b = parseBody(C.NewChatBody, req.body)
    chats.startable(b)
    pickOk(req, chats.costlyPick({ rid: b.rid, agent: b.agent }, b.account), device)
    cloudOk(req, b.cloud, device)
    // 화면의 누름이 아니면(스크립트 · 다른 도구) 누가 열었는지 적지 않는다
    return { chat: chats.create(b, { typed: true, openedBy: byUser(req, { device }) ? { kind: 'user' } : null }) }
  })

  app.get<{ Params: { id: string } }>('/api/agent-chats/:id', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.getAny(req.params.id) }))
  /** 다른 컴퓨터의 대화를 이 컴퓨터에서 이어 하기 (agentShare.ts) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/continue-here', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.continueHere(req.params.id) }))

  /** 곁 질문: 하던 일을 멈추지 않고 작은 모델이 이 대화의 요약만 보고 답한다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/side', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.side(req.params.id, parseBody(C.SideBody, req.body).text) }))
  /** 검토 (11/9 Codex, 11/23 여럿 동시): 고른 에이전트마다 읽기만 하며 고친 곳을 따로 보고 카드를 하나씩 붙인다 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/review', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.review(req.params.id, false, parseBody(C.ReviewBody, req.body ?? {}).by) }))

  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/messages', { bodyLimit: C.CHAT_BODY_MAX, ...replies(C.ChatOne) }, async (req): Promise<C.ChatOne> => {
    const m = parseBody(C.ChatMessageBody, req.body)
    // 입력란의 /compact · /context: Codex · Gemini 대화에는 보내지 않고 입력란에 까닭을 (12/2 피드백 19:24)
    refuseCommand(chats.get(req.params.id).agent, m.text)
    return { chat: chats.send(req.params.id, typedBody(m)) }
  })

  /** 모드 · 모델 · 생각 깊이 (다음 차례부터) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/settings', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const b = parseBody(C.ChatSettings, req.body)
    pickOk(req, chats.costlyPick(req.params.id, b.account), device)
    return { chat: chats.settings(req.params.id, b) }
  })

  /** 늘 허락한 것 하나 빼기 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/forget', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.forget(req.params.id, parseBody(C.ForgetBody, req.body).label) }))

  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/answer', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const b = parseBody(C.AskAnswerBody, req.body)
    // 화면에서 누른 답 (다시 켠 뒤 남은 카드의 이어 가는 차례가 업데이트 기다림에 줄 서지 않는다, agentChats.ts answer). MCP가 붙이는 x-rw-agent가 있으면 화면이 아니다
    const pressed = !req.headers['x-rw-agent']
    return { chat: chats.answer(req.params.id, b.ask, b.answer, { note: b.note, mode: b.mode, choice: b.choice, typed: b.typed, ...(b.answers && { answers: b.answers }), ...(pressed && { pressed: true as const }) }) }
  })
  // 시안 카드 (mockup_ask, 11/30 「시안 승인은 사용자만」): 앱 고치기 대화가 열고, 에이전트의 도구가 답을 짧게 거듭 묻는다 (agentMockupAsk.ts)
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/mockup', replies(C.MockupAsked), async (req): Promise<C.MockupAsked> => chats.mockupAsk(req.params.id, parseBody(C.MockupAskBody, req.body)))
  app.get<{ Params: { id: string; ask: string }; Querystring: { wait?: string } }>('/api/agent-chats/:id/mockup/:ask', replies(C.MockupState), async (req): Promise<C.MockupState> => chats.mockupWait(req.params.id, req.params.ask, Number(req.query.wait) || 0))

  /** 도는 동안 보내 기다리는 지시 하나 빼기 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/unqueue', replies(C.Unqueued), async (req): Promise<C.Unqueued> => { const { index, at } = parseBody(C.UnqueueBody, req.body); return chats.unqueue(req.params.id, index, at) })

  /** 되돌리기: 내 지시 하나와 그 뒤를 지우고 그 앞 맥락으로 (앱 고치기 대화는 파일도) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/rewind', replies(C.Rewound), async (req): Promise<C.Rewound> => chats.rewind(req.params.id, parseBody(C.RewindBody, req.body).point))

  /** 오류 · 멈춤 · 앱 재시작 뒤 이어 하기 */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/resume', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.resume(req.params.id, true) }))

  /** 제목 바꾸기 */
  // 에이전트(MCP 입구의 x-rw-agent, 도구 chat_title)는 첫 줄 제목을 한 번만 짓고 사용자가 바꾼 제목은 덮지 않는다 (12/2, agentChatTitle.ts)
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/title', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const title = parseBody(C.TitleBody, req.body).title
    return { chat: req.headers['x-rw-agent'] !== undefined ? chats.nameByAgent(req.params.id, title) : chats.rename(req.params.id, title) }
  })

  /** 기록으로 남기기: 대화에서 기록 초안 (화면이 적기 칸에 띄우고 사용자가 고쳐 저장한다) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/record-draft', replies(C.RecordDraft), async (req): Promise<C.RecordDraft> => chats.recordDraft(req.params.id, parseBody(C.RecordDraftBody, req.body).place))

  /** 보관함에 넣기 · 꺼내기 */
  /** 프로젝트를 처음 열 때 화면이 부른다: 주 대화가 없으면 만든다 (사용자만) */
  app.post('/api/agent-chats/main', replies(C.MainEnsured), async (req): Promise<C.MainEnsured> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('주 대화는 앱이 만듭니다', 'The app makes the main conversation'))
    const b = parseBody(C.MainEnsureBody, req.body), c = b.interview ? chats.interviewMain(b.rid, b.context) : chats.ensureMain(b.rid)
    return c ? { chat: c } : {}
  })
  /** 아직 열어 보지 않은 주 대화를 처음 열 때 기본 점검을 시작한다 (화면이 부른다. 에이전트는 못 부른다) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/open-main', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('주 대화는 사용자가 열 때 시작합니다', 'The main conversation starts when the user opens it'))
    return { chat: chats.openMain(req.params.id) }
  })
  /** 주 대화 새로 시작 (중앙과 같은 창): GET = 넘길 요약 초안, POST = 고친 요약으로 새 주 대화를 열고 이 주 대화는 보관 (화면의 길만) */
  app.get<{ Params: { id: string } }>('/api/agent-chats/:id/main-fresh', replies(C.CentralFreshDraft), async (req): Promise<C.CentralFreshDraft> => chats.freshMainDraft(req.params.id))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/main-fresh', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    if (req.headers['x-rw-agent'] !== undefined) throw new WorkbenchError(403, t('주 대화 새로 시작은 사용자가 합니다', 'Only the user starts the main conversation fresh'))
    return { chat: chats.freshMain(req.params.id, parseBody(C.MainFreshBody, req.body).text) }
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/main', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    // 하위 대화를 주 대화로 올리지 않는다 (명세 111 C1): 주 대화는 앱이 만들고(ensureMain · 새로 시작), 풀기만 받는다
    const { main } = parseBody(C.MainBody, req.body)
    if (main && !chats.isMain(req.params.id)) throw new WorkbenchError(409, t('하위 대화는 주 대화가 되지 않습니다. 주 대화는 앱이 만듭니다', 'A sub-conversation cannot become the main conversation. The app makes the main one'))
    return { chat: chats.setMain(req.params.id, main) }
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/archive', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const { archived, whenDone } = parseBody(C.ArchiveBody, req.body)
    return { chat: whenDone ? chats.archiveWhenDone(req.params.id, archived) : chats.archive(req.params.id, archived) }
  })

  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/stop', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: chats.stop(req.params.id, req.headers['x-rw-agent'] === undefined ? 'user' : undefined) }))
  /** 백그라운드 일 하나만 멈추기 (작업 현황 「백그라운드」 줄의 ×) */
  app.post<{ Params: { id: string; job: string } }>('/api/agent-chats/:id/jobs/:job/stop', replies(C.ChatOne), async (req): Promise<C.ChatOne> => ({ chat: await chats.stopJob(req.params.id, req.params.job) }))

  app.delete<{ Params: { id: string } }>('/api/agent-chats/:id', replies(C.ChatDeleted), async (req): Promise<C.ChatDeleted> => {
    chats.remove(req.params.id)
    return { ok: true }
  })

  /** 격리된 Codex 대화의 커밋 (MCP file_commit, 명세 138) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/commit', replies(C.FilesCommitted), async (req): Promise<C.FilesCommitted> => chats.commitFiles(req.params.id, parseBody(C.CommitFilesBody, req.body)))

  /** 앱 고치기 대화: 커밋해 PR 열기 · CI 결과 (에이전트가 앱 MCP app_submit · app_checks로 부른다) */
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/app/submit', replies(C.AppSubmitted), async (req): Promise<C.AppSubmitted> => chats.appSubmit(req.params.id, parseBody(C.AppSubmitBody, req.body)))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/app/sync', replies(C.AppSynced), async (req): Promise<C.AppSynced> => chats.appSync(req.params.id))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/pr-close', replies(C.PrClosed), async (req): Promise<C.PrClosed> => chats.prClose(req.params.id, parseBody(C.PrCloseBody, req.body)))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/doc-pr-retry', replies(AppDocRetried), async (req): Promise<AppDocRetried> => chats.docRetry(req.params.id, parseBody(AppDocRetry, req.body).number))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/spec-ask', replies(SpecAsked), async (req): Promise<SpecAsked> => chats.specAsk(req.params.id, parseBody(SpecAskBody, req.body)))
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/app/merge',replies(C.AppMerged), async (req): Promise<C.AppMerged> => {
    const m = await chats.appMerge(req.params.id)
    // 이 앱을 고친 대화면: 합친 커밋이 도는 앱에 들어 있는지와 도는 앱의 버전 한 줄을 함께 답한다 (11/29: 합쳤어도 다시 시작하기 전에는 옛 버전이 돈다).
    // 막 합친 커밋은 이 컴퓨터가 아직 받지 않아 모르는 커밋이다: 들어 있지 않은 것으로 본다
    if (!inApp || chats.get(req.params.id).scope.app) return m
    const running = (await appVersionOf(app, ctx).catch(() => null))?.line
    return { ...m, inApp: (await inApp(m.sha)) === true, ...(running && { running }) }
  })
  app.get<{ Params: { id: string }; Querystring: { wait?: string } }>('/api/agent-chats/:id/app/checks', replies(C.AppChecks), async (req): Promise<C.AppChecks> => chats.appChecks(req.params.id, Number(req.query.wait) || 0))
  // 피드백 맡기기 (2단계 나): 피드백 화면의 「에이전트에게 맡기기」와, 맡은 대화가 처리 기록을 앱을 거쳐 적는 feedback_answer
  app.post('/api/feedback/hand-off', replies(C.ChatOne), async (req): Promise<C.ChatOne> => {
    const b = parseBody(C.HandOffBody, req.body)
    const keys = b.keys ?? [b.key!]
    // 이번 차례에 다른 이름(다른 컴퓨터 · 앱 밖 에이전트)이 맡은 항목은 맡기지 않는다 (12/1 검토). 화면의 맡음 ×로 푼 뒤에 다시 맡긴다
    const held = chats.heldElsewhere(keys, machineName())
    if (held) throw new WorkbenchError(409, t(`${held.by}이(가) 이 피드백(${held.key})을 맡았습니다. 맡음을 푼 뒤에 맡기세요`, `${held.by} has taken this feedback (${held.key}). Release it before handing it off`))
    const chat = chats.handOff(keys)
    // 손으로 맡긴 것도 적어 올려 다른 컴퓨터의 저절로 맡기기가 같은 항목을 맡지 않게 한다 (기다리지 않는다)
    for (const key of keys) void claims?.claim(key, 0).catch(() => undefined)
    return { chat }
  })
  app.post<{ Params: { id: string } }>('/api/agent-chats/:id/feedback/answer', replies(C.FeedbackAnswered), async (req): Promise<C.FeedbackAnswered> => chats.feedbackAnswer(req.params.id, parseBody(C.FeedbackAnswerBody, req.body)))
  // 앱 밖 에이전트(pnpm mcp)의 피드백 맡기 · 처리 기록 (12/1 사용자 결정 「자주 쓰는 피드백 일은 MCP 도구로」): 대화에 묶이지 않고 key와 맡는 이름(me)으로
  app.post('/api/agent-feedback/take', replies(C.AgentFeedbackTaken), async (req): Promise<C.AgentFeedbackTaken> => {
    const b = parseBody(C.AgentFeedbackTakeBody, req.body)
    return chats.takeFeedback(b.key, b.me)
  })
  app.post('/api/agent-feedback/answer', replies(C.FeedbackAnswered), async (req): Promise<C.FeedbackAnswered> => chats.agentFeedbackAnswer(parseBody(C.AgentFeedbackAnswerBody, req.body)))
  // 맡음 풀기 (12/8 #926): pnpm agent:feedback --release와 같다. 이 이름(me)의 맡음만 푼다 (다른 이름 · 앱 대화의 맡음은 그대로). 개인 저장소가 있으면 받은 뒤 풀고 올린다.
  // 12/9: 컴퓨터 이름(이 컴퓨터 · 개인 저장소에 적힌 다른 컴퓨터)은 앱 대화가 맡을 때 쓰는 이름이라 받지 않고, 이 컴퓨터의 대화가 맡은 키는 이름이 같아도 그대로 둔다
  app.post('/api/agent-feedback/release', replies(C.AgentFeedbackReleased), async (req): Promise<C.AgentFeedbackReleased> => {
    const b = parseBody(C.AgentFeedbackReleaseBody, req.body)
    if (!fbDir) throw new WorkbenchError(400, t('피드백 폴더가 없습니다', 'There is no feedback folder'))
    const here = machineName()
    const devices = ctx.opts.backup ? otherDevices(ctx.opts.backup.dir, here).map((d) => d.name) : []
    if (b.me === here || devices.includes(b.me)) throw new WorkbenchError(400, t('컴퓨터 이름의 맡음은 풀 수 없습니다. 앱 밖 에이전트가 맡을 때 쓴 이름을 주세요', 'Claims under a computer name cannot be released here. Give the name the outside agent used when it took the items'))
    const shared = !!(claims && !('local' in claims))
    if (shared) await pull?.().catch(() => undefined)
    // 이번 차례를 이 컴퓨터의 대화가 맡은 키만 둔다 (맡기기의 outsideTurn과 같은 잣대: 그 대화를 맡긴 때가 항목이 마지막으로 바뀐 때 뒤). 예전 차례를 다룬 대화는 막지 않는다
    const items = new Map(listAllFeedback(fbDir).map((e) => [e.key, e]))
    const rows = chats.list()
    const heldHere = (k: string) => { const e = items.get(k); return !!e && rows.some((c) => keysOf(c).includes(k) && handedAt(c) >= lastTouched(e)) }
    const mine = Object.entries(readClaims(fbDir)).filter(([k, c]) => c?.machine === b.me && (!b.key || k === b.key) && !heldHere(k)).map(([k]) => k)
    const released = mine.length ? releaseClaims(fbDir, mine, b.me) : 0
    return { released, shared: released > 0 && shared && await publishFeedback(fbDir).then(() => true, () => false) }
  })

  registerAgentCentral(app, chats, ctx, device)
  registerAgentBoard(app, chats, ctx)
  registerAgentCards(app, chats, ctx)
  registerCanon(app, chats, ctx)
  registerAppSpecs(app, chats, device)
  registerChatOutside(app, chats, { sandbox: ctx.opts.sandbox })
  registerChatPrs(app, chats, ctx.opts)
  registerAgentRoom(app, chats)
  // 계정 목록의 한도: 비었거나 오래된 계정만 뒤에서 채우고, 채우면 화면이 목록을 다시 받는다 (11/30)
  const fitted = (kind: 'claude' | 'codex') => ({ picked: () => chats.pickedAccounts(kind), sync: () => chats.syncAccounts() })
  // 서버를 쓰는 맥은 계정 목록 · 대화 종류별 계정을 서버의 것으로 (12/1)
  const relay = { remote: () => remoteServer(ctx.opts), fetch: ctx.opts.chatPlace?.fetch ?? freshFetch, device }
  const costly = registerClaudeAccounts(app, accounts, !!runner, runner ? undefined : chats.usageReader(), () => broadcast({ type: 'agent-accounts', research: null }), fitted('claude'), relay)
  const codexCostly = registerClaudeAccounts(app, codexAccounts, !!runner, runner ? undefined : codexUsageOf(registry.configDir), () => broadcast({ type: 'agent-accounts', research: null }), fitted('codex'), relay)
  registerNextAccounts(app, next, relay)
  registerSettingCard(app, chats, ctx, relay)
  ctx.password.costly.set('claude', costly).set('codex', codexCostly)
  for (const a of [accounts, codexAccounts]) keepAccounts(ctx.password, a, () => chats.syncAccounts())
  registerAgentMcp(app, mcpStore, (envs) => chats.toolsChanged(envs), relay)
  // 켤 때 한 번: 12/1 전에 만든 대화와 꺼진 사이 바뀐 설정을 계정 규칙에 맞춘다 (시작 권한은 설정을 저장할 때만 좁힌다, agentTrustNarrow.ts)
  chats.syncAccounts()

  /** 지금 도는 대화와 잡은 파일: 화면 · 앱 밖 에이전트가 같은 것을 보고 피한다 */
  app.get('/api/agent-work', replies(C.WorkState), async (): Promise<C.WorkState> => chats.work())

  return chats
}
