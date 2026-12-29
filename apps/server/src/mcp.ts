// 에이전트용 입구 (MCP, 읽기 단계 A): Claude Code · Codex가 앱의 서버 API를 거쳐 프로젝트를 읽는다.
// 파일을 직접 읽거나 쓰지 않고 맥에서 도는 앱 서버(127.0.0.1)만 부른다. 그래서 화면과 같은 규칙과 hash를 쓴다.
// 강점 강화 계획(2026-10-08)의 A단계. 쓰기 도구는 노트 · 개념노트 고치기(note_edit · concept_edit, 10/8 에이전트 고침 검토), 질문에 답하기(record_answer, 10/15), 사용자에게 묻는 기록 남기기(record_add, 10/15),
// 맡긴 일 만들기 · 보고(task_add · task_report)와 일지(journal_add, 10/21: 에이전트가 workbench 파일을 직접 고치지 않게). 등록은 docs/guides/agent-mcp.md
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { LIBRARY_RID, conceptBaseName, conceptFileOf, conceptRecordTarget, noteRecordTarget } from '@rw/core'
import { recordRows } from './recordRows.js'
import { fold } from './recordSearch.js'
import { askMadeNote } from './madeNote.js'
import { registerProjectProposals } from './mcpProjectProposals.js'
import { registerTaskTools } from './mcpTasks.js'
import { AppVersionReply } from '@rw/core/contract/app'
import { ACTIVITY_KINDS } from '@rw/core/contract/appHistory'
import { registerChatTools } from './mcpChats.js'
import { registerGuideFor } from './mcpGuide.js'
import { registerWorkFor } from './mcpWork.js'
import { registerMemoTools } from './mcpMemos.js'
import { STUDY_NOTE_STATE } from './mcpLibraryReads.js'
import { registerTextReads, unsummarizedLine } from './mcpTextReads.js'
import { EDIT_SUMMARY, NOTE_EDITS, registerConceptEdit, writtenText, type EditArgs } from './mcpConceptEdit.js'
import { OPERATIONS_PLACE, registerNoteMove } from './mcpNoteMove.js'
import { UnsummarizedCites } from '@rw/core/contract/papers'
import { serverLine } from './mcpCentralRead.js'
import { PluginsView } from '@rw/core/contract/plugins'
import { connOf, groupRoomNow, installedPlugins, SERVER_PLUGINS, type ServerPlugin } from './plugins/index.js'
import { researchSafety, SAFETY, SAFETY_APP, instructionsFor } from './mcpInstructions.js'
import type { McpOptions } from './mcpOptions.js'
import { acceptOldNames, hideForChat } from './mcpResearchWrites.js'
import { registerEnvAsk } from './mcpEnvAsk.js'
import { registerAccountCard } from './mcpAccountCard.js'
import { registerProposeCard } from './mcpProposeCard.js'
import { hideForAsked } from './agentAskedTools.js'
import { KEY_HEADER, serverTarget } from './appKey.js'
import type { Changes } from '@rw/core/contract/changes'
import type { CommentAdded } from '@rw/core/contract/comments'
import type { PaperText as PaperTextShape } from '@rw/core/contract/papers'
import { changesText } from './mcpChanges.js'
import { isOperatingFile, OPERATING_NOTICE } from './operatingDocs.js'
import { movedText, registerTopicTools } from './mcpTopics.js'
import { formsDoc, moreRules, PART_HELP, proofreadDoc, RULE_PARTS, tasksDoc } from './mcpRuleDocs.js'

export { SAFETY, instructionsFor, INSTRUCTIONS } from './mcpInstructions.js'

type Fetch = typeof fetch
export type Text = { content: { type: 'text'; text: string }[]; isError?: true }

const text = (s: string): Text => ({ content: [{ type: 'text', text: s }] })
const fail = (s: string): Text => ({ content: [{ type: 'text', text: s }], isError: true })
const json = (v: unknown): Text => text(JSON.stringify(v, null, 1))
const enc = encodeURIComponent

/** 앱 서버의 GET 하나. 서버가 꺼져 있거나 오류면 에이전트가 읽을 한 줄 오류로 */
async function get(base: string, f: Fetch, url: string): Promise<{ ok: true; body: unknown } | { ok: false; error: Text }> {
  let res: Response
  try {
    res = await f(base + url)
  } catch {
    return { ok: false, error: fail(`Cannot reach the Emergence Workbench app server at ${base}. Tell the user. Without the app you may still edit repository files directly: follow docs/repo-format.md and run \`pnpm --dir <app folder> agent:check <repository>\` afterwards; notes and concept notes the user has reviewed still need permission, and manuscripts are edited only when the user asks.`) }
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : res.statusText
    return { ok: false, error: fail(`${res.status} ${msg} (GET ${url})`) }
  }
  return { ok: true, body }
}

/** 앱 서버의 POST · PATCH 하나 (쓰기 도구). 오류는 get과 같은 한 줄 */
async function post(base: string, f: Fetch, url: string, payload: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<{ ok: true; body: unknown } | { ok: false; error: Text }> {
  let res: Response
  try {
    res = await f(base + url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  } catch {
    return { ok: false, error: fail(`Cannot reach the Emergence Workbench app server at ${base}. Tell the user. Without the app you may still edit repository files directly: follow docs/repo-format.md and run \`pnpm --dir <app folder> agent:check <repository>\` afterwards; notes and concept notes the user has reviewed still need permission, and manuscripts are edited only when the user asks.`) }
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : res.statusText
    return { ok: false, error: fail(`${res.status} ${msg}`) }
  }
  return { ok: true, body }
}

export const pick = <T extends object, K extends keyof T>(o: T, keys: K[]): Pick<T, K> =>
  Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) as Pick<T, K>

interface NoteRow { id: string; type: string; file: string; format: string; title: string; status: string; resume?: string; kind?: string; description?: string; topics?: string[]; mtime?: number }
interface SearchItem { kind: string; id: string; title: string; also?: string; rid?: string; file?: string }
/** 본문 찾기의 맞은 줄: line은 머리말을 뺀 본문(concept_read의 body)의 줄 번호 */
interface Hit { line: number; heading: string; text: string }

/** 연결할 때 클라이언트가 밝힌 이름(clientInfo.name) → 맡긴 일과 같은 에이전트 이름. 스스로 밝힌 값이라 검증하지 않는다 */
/** 기록의 by에 쓰는 이름 (영어 소문자 · 숫자 · -, 20자까지, docs/repo-format.md §6.2) */
export function recordAuthor(clientName: string | undefined): string {
  const n = agentOf(clientName).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 20).replace(/-+$/, '')
  return n || 'agent'
}

export function agentOf(clientName: string | undefined): string {
  const n = (clientName ?? '').trim()
  if (/claude/i.test(n)) return 'claude-code'
  if (/codex/i.test(n)) return 'codex'
  return n.slice(0, 40) || 'mcp'
}

/**
 * 이 맥에 로그인한 Claude 계정 id (변경사항의 기준을 계정마다 두려고, 10/27). Claude Code의 .claude.json oauthAccount.accountUuid.
 * 요금제는 캐시가 늦을 수 있어 쓰지 않는다. 없거나 못 읽으면 undefined (기준이 claude-code 하나)
 */
export function claudeAccount(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string | undefined {
  const dir = env.CLAUDE_CONFIG_DIR || home
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, '.claude.json'), 'utf8')) as { oauthAccount?: { accountUuid?: unknown } }
    const id = j.oauthAccount?.accountUuid
    return typeof id === 'string' && /^[\w-]{1,64}$/.test(id) ? id : undefined
  } catch { return undefined }
}

export function createMcpServer(opts: McpOptions = {}): McpServer {
  // 설치된 플러그인만 도구와 안내를 낸다. 앱 서버 안의 대화는 이 컴퓨터의 설정을, 따로 뜬 입구(pnpm mcp)는 서버에 물은 것을 쓴다
  const plugins = opts.plugins ?? installedPlugins()
  const target = opts.baseUrl ? { url: opts.baseUrl, key: opts.key } : serverTarget()
  /** 노트를 옮기는 도구를 받는 대화: 앱 안의 연구 대화만 (12/28, mcpNoteMove.ts) */
  const moves = opts.appChat || opts.central || opts.debate ? undefined : opts.chat
  // 앱 안 대화 (12/4 D1): 사용자 원칙 · 그 대화 저장소의 규칙은 앱이 프롬프트에 넣었다 (agentGuide.ts)
  const inApp = opts.guided ?? !!(opts.appChat || opts.chat || opts.central)
  const base = target.url.replace(/\/$/, '')
  const f0 = opts.fetch ?? fetch
  // 앱이 에이전트 연결을 알아보게 (계정 › 시작 준비, agentSeen.ts)
  // Claude 계정 id도 붙인다: 변경사항의 기준이 계정마다 (한 맥에 계정이 둘이어도 섞이지 않게, 10/27)
  const account = opts.account !== undefined ? opts.account || undefined : claudeAccount()
  const f: Fetch = (url, init) => {
    const agent = agentOf(server.server.getClientVersion()?.name)
    // 설치판은 켤 때마다 포트 · 열쇠가 바뀐다: Claude 앱처럼 오래 떠 있는 입구도 부를 때마다 server.json을 다시 읽어 지금 서버로 (appKey.ts)
    const now = opts.baseUrl ? target : serverTarget()
    return f0(String(url).replace(base, now.url.replace(/\/$/, '')), { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), 'x-rw-agent': agent, ...(now.key && { [KEY_HEADER]: now.key }), ...(agent === 'claude-code' && account && { 'x-rw-account': account }) } })
  }
  const call = async (url: string, shape: (body: never) => unknown = (b) => b): Promise<Text> => {
    const r = await get(base, f, url)
    return r.ok ? json(shape(r.body as never)) : r.error
  }
  const server = new McpServer({ name: 'emergence-workbench', version: '0.1.0' }, {
    instructions: instructionsFor(plugins, { ...opts, asked: !!opts.asked, chat: !!(opts.appChat || opts.chat || opts.central || opts.outside) && !opts.screen, inApp, confirms: !!opts.chat && !opts.appChat && !opts.central && !opts.asked, taskChat: !!opts.chat, moves: !!moves, appDocs: !!opts.appChat && !opts.otherApp && !opts.screen }),
  })
  const ro = { readOnlyHint: true, openWorldHint: false } as const
  const project = z.string().describe('Project id (from project_list)')
  /** 기록 도구는 지식 라이브러리(개념노트 기록)도 받는다 (10/18) */
  const recordsProject = z.string().describe(`Project id (from project_list), or ${LIBRARY_RID} for records in the knowledge library: concept notes (targets concept-<concept id>) and papers (targets paper-<bib key>, page numbers from 1)`)

  server.registerTool('rules', {
    title: 'Rules',
    description: 'What to read before starting work: safety rules, the common research rules (one file for every research repository, when set up) and, with project, that research repository\'s own AGENTS.md / CLAUDE.md. The longer rules (delegated tasks, concept notes, proofreading a note) are listed with their size; read one with part: "tasks", "concepts" or "proofread" only when your work touches it.',
    inputSchema: {
      project: z.string().optional().describe('Project id (from project_list) to include its repository rules'),
      part: z.enum(RULE_PARTS).optional().describe(PART_HELP),
    },
    annotations: ro,
  }, async ({ project: rid, part }) => {
    // 개념노트 규칙은 앱 서버가 읽는다 (서버가 꺼져 있으면 그렇다고 적는다)
    const conceptsDoc = async () => {
      const concepts = await get(base, f, '/api/concepts/rules')
      const cr = concepts.ok ? (concepts.body as { rules: { file: string; text: string } | null }).rules : null
      return `# Concept note rules (shared library ${cr?.file ?? 'README.md'})\n\n${cr ? cr.text : concepts.ok ? '(no shared library is set up)' : concepts.error.content[0]!.text}`
    }
    if (part === 'tasks') return text(tasksDoc())
    if (part === 'concepts') return text(await conceptsDoc())
    if (part === 'proofread') return text(proofreadDoc())
    if (part === 'forms') return text(formsDoc(opts.forms))
    const parts = [`# Safety rules\n\n${opts.appChat || opts.central || opts.debate ? SAFETY_APP : opts.chat ? researchSafety({ ...opts, asked: !!opts.asked }) : SAFETY}`]
    // 연구 공통 규칙 (R1): 개인 저장소 사본에 있을 때만. 모든 일에 통하므로 늘 싣는다. 앱 안 대화는 프롬프트에 이미 있어 싣지 않는다 (12/4 D1)
    if (inApp) parts.push('# Your principles\n\nThe user\'s principles (including the common research rules) and, in a project conversation, its repository rules are already at the end of your instructions; they are not repeated here.')
    const common = inApp ? undefined : await get(base, f, '/api/rules/common')
    const cm = common?.ok ? (common.body as { rules: { file: string; text: string; truncated?: true } | null }).rules : null
    if (cm) parts.push(`# Common research rules (${cm.file})\n\n${cm.text}${cm.truncated ? '\n\n(truncated)' : ''}`)
    if (rid) {
      const r = await get(base, f, `/api/researches/${enc(rid)}/agent-rules`)
      if (!r.ok) return r.error
      const files = (r.body as { files: { file: string; text: string; truncated?: true }[] }).files
      parts.push(files.length
        ? files.map((x) => `# Project rules (${x.file})\n\n${x.text}${x.truncated ? '\n\n(truncated)' : ''}`).join('\n\n')
        : '# Project rules\n\n(this repository has no AGENTS.md or CLAUDE.md)')
    }
    // 맡긴 일 · 개념노트 · 노트 교정 규칙은 길어서(각 수 KB) 그 일을 할 때만 읽게 이름과 크기만 (10/15, mcpRuleDocs.ts)
    parts.push(moreRules(await conceptsDoc(), opts.forms))
    return text(parts.join('\n\n'))
  })

  // 앱 소개 (11/27 사용자 결정 "소개를 읽고 일을 시작하게"): 앱의 기능이 어떻게 되어 있는지의 정본
  server.registerTool('about', {
    title: 'About the app',
    description: 'The app\'s About pages: the source of truth for what each feature of Emergence Workbench does, the decisions behind it and which files implement it. Without arguments: one line per section (key · title — summary). With section (a key like common/edits, or a part like project), file (a repository path such as apps/web/src/AgentEditsPage.tsx) or tool (an MCP tool name such as note_edit): the full text of the matching sections. Read the section before changing or relying on a feature. Only sections already moved to the new format are listed.',
    inputSchema: {
      section: z.string().optional().describe('Section key (common/edits), section id or part (project)'),
      file: z.string().optional().describe('App repository path; returns the sections whose implementation covers it'),
      tool: z.string().optional().describe('MCP tool name; returns the sections about the feature it serves'),
    },
    annotations: ro,
  }, async ({ section, file, tool }) => {
    const qs = new URLSearchParams(Object.entries({ section, file, tool }).filter((x): x is [string, string] => !!x[1]))
    const r = await get(base, f, `/api/about/guide${qs.size ? `?${qs}` : ''}`)
    if (!r.ok) return r.error
    const b = r.body as { text: string; errors: string[] }
    return text(b.errors.length ? `${b.text}\n\n(could not read: ${b.errors.join('; ')})` : b.text)
  })

  server.registerTool('app_version', {
    title: 'Running app version',
    description: 'The version of Emergence Workbench that is running now: its commit and update number (#PR), how many commits behind main it is, whether a newer build waits for a restart and, inside an app conversation, the commit of your work copy; then when the server started, its process id and port (no need for ps or lsof). The screens and the server API are the running app, which can be older than a work copy or main: a merged pull request is not in it until the app restarts.',
    annotations: ro,
  }, async () => {
    const [r, up] = await Promise.all([get(base, f, `/api/app/version${opts.appChat ? `?chat=${enc(opts.appChat)}` : opts.central ? '?central=1' : ''}`), get(base, f, '/api/app/server')])
    if (!r.ok) return r.error
    const b = AppVersionReply.safeParse(r.body)
    if (!b.success) return text('The app server answered in a shape this entrance does not know (the entrance and the running app are different versions).')
    const server = up.ok ? serverLine(up.body, base) : undefined // 12/1: 서버가 켜진 때 · pid · 포트 (옛 서버면 없음)
    if (!b.data.enabled) return text((b.data.bundled ? `This is an installed build (commit ${b.data.bundled.commit.slice(0, 7)}${b.data.bundled.version ? `, version ${b.data.bundled.version}` : ''}, built ${b.data.bundled.builtAt}). It has no app repository and updates by release, not by itself.` : 'This app runs without an app repository (example or development mode), so it has no running version to compare with main.') + (server ? `\n${server}` : ''))
    return text(server ? `${b.data.version.line}\n${server}` : b.data.version.line)
  })

  // 앱 고치기 대화만 (명세 133): 격리 안에서는 gh와 설정 폴더를 쓰지 못해 `pnpm agent:dev-status` 대신 이 도구로 같은 글을 받는다
  if (opts.appChat) server.registerTool('dev_status', {
    title: 'App development status',
    description: 'Where the development of this app stands, the same text as `pnpm agent:dev-status`: work in progress with its files, what waits for the user, work ready to start, work that waits, and recent merges. Read it before you start app work. Each group shows five lines; pass section (a group name as shown, e.g. "정할 것") for all lines of one group. Before you change files or submit, pass files instead: the answer is only the other work that changes them (open pull requests, work folders without one, pushed branches; your own is left out).',
    inputSchema: { section: z.string().max(40).optional().describe('Name of one group, for all its lines'), files: z.array(z.string().max(300)).min(1).max(20).optional().describe('Repository paths of files or folders: only the other work that changes them (section is not used)') },
    annotations: ro,
  }, async ({ section, files }) => {
    const r = await get(base, f, files ? `/api/app-docs/works?files=${enc(files.join('\n'))}&chat=${enc(opts.appChat!)}` : `/api/app-docs/status${section ? `?name=${enc(section)}` : ''}`)
    return r.ok ? text((r.body as { text: string }).text) : r.error
  })
  // 앱을 고치는 대화와 중앙만 (12/27): 매 차례에 넣지 않고, 오류를 다룰 때 스스로 읽는다
  if (opts.appChat || opts.central) server.registerTool('history_read', {
    title: 'App history',
    description: 'With activity: what changed in this app in the last 90 days, newest first, up to 10 lines (git = pull requests merged into the app, run = conversations the app opened, setting = changed settings, app = restarts and tidying); use it to see what changed around the time a problem began. Without activity: errors this app recorded on this computer: crashed agent conversations and failed turns, server errors, crashed screens and failed automatic jobs, equal ones grouped with their count, last time and whether a pull request already fixed them. Read it when you handle an app bug, before you look for the cause. Without id: up to 10 lines; q narrows by words. With id (e-3fa9c1): that error with its text and conversations.',
    inputSchema: { q: z.string().max(200).optional().describe('Words the error or activity must contain'), id: z.string().max(20).optional().describe('One error, for its details'), activity: z.enum(['all', ...ACTIVITY_KINDS]).optional().describe('Read activity instead of errors: all, or one kind') },
    annotations: ro,
  }, async ({ q, id, activity }) => {
    const r = activity ? await get(base, f, `/api/app-history/activity?${activity === 'all' ? '' : `kind=${activity}&`}${q ? `q=${enc(q)}` : ''}`) : await get(base, f, `/api/app-history/errors?${id ? `id=${enc(id)}` : q ? `q=${enc(q)}` : ''}`)
    return r.ok ? text((r.body as { text: string }).text) : r.error
  })

  server.registerTool('project_list', {
    title: 'List projects',
    description: 'Registered projects (research repositories): id, title, repository path, kind and state. Use the id as `project` in the other tools.',
    annotations: ro,
  }, async () => call('/api/researches', (b: { researches: Record<string, unknown>[] }) =>
    b.researches.map((r) => pick(r, ['id', 'title', 'path', 'kind', 'fields', 'state', 'available', 'problem']))))

  server.registerTool('overview', {
    title: 'Overview',
    description: 'Every active project in one table: the user\'s turn (notes to review, delegated-task results to judge, agent edits; the same count as the app Home "needs review"), your turn (unanswered questions, working tasks, open to-dos), repository sync and last record. Use it to choose where to work, then project_status for details.',
    annotations: ro,
  }, async () => {
    const r = await get(base, f, '/api/agent-overview')
    return r.ok ? text((r.body as { markdown: string }).markdown) : r.error
  })

  server.registerTool('project_status', {
    title: 'Project status',
    description: 'Current state of a project (workbench/STATUS.md). By default a short summary: header rules, goal and what is waiting now (to-dos, delegated tasks, open questions and instructions, items awaiting review); the other sections (notes, topics, recent records …) are listed with their size. Read one with section: "<name>", or everything with full: true only when you really need it.',
    inputSchema: {
      project,
      section: z.string().optional().describe('One section by name, e.g. 노트, 주제, 최근 7일 기록, 공통 규칙, 정본 위치'),
      full: z.boolean().optional().describe('The whole STATUS (11–18KB); avoid unless needed'),
    },
    annotations: ro,
  }, async ({ project: rid, section, full }) => {
    const r = await get(base, f, `/api/researches/${enc(rid)}/agent-status${section ? `?section=${enc(section)}` : full ? '' : '?view=summary'}`)
    if (!r.ok) return r.error
    const md = (r.body as { markdown: string }).markdown
    if (section || full) return text(md)
    // 요약에는 정리하지 않은 인용 수를 한 줄 덧붙인다 (명세 87)
    const c = await get(base, f, `/api/researches/${enc(rid)}/citations/unsummarized`)
    const parsed = c.ok ? UnsummarizedCites.safeParse(c.body) : undefined
    const items = parsed?.success ? parsed.data.items : []
    return text(items.length ? `${md.trimEnd()}\n\n${unsummarizedLine(items)}\n` : md)
  })

  server.registerTool('changes_since', {
    title: 'Changes since',
    description: 'What changed in a project since you last called this tool (per agent, and per Claude account): new commits (also from the other computer, once pulled), edits on this computer not committed yet, and which notes, problems and attempts, delegated tasks, records and other files they touched, one line each with author and time. Calling it moves your baseline to now. Pass since (ISO time) to look from an earlier point instead; the first call looks back 7 days.',
    inputSchema: { project, since: z.string().optional().describe('ISO time, e.g. 2026-10-26T09:00') },
    // 기준 시각만 옮긴다 (프로젝트 파일은 쓰지 않음)
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ project: rid, since }) => {
    const r = await post(base, f, `/api/researches/${enc(rid)}/changes/read`, since ? { since } : {})
    return r.ok ? text(changesText(r.body as Changes)) : r.error
  })

  server.registerTool('note_list', {
    title: 'List notes',
    description: 'Notes of a project (research and calculation notes): file, record target (when available), title, status (in-progress, blocked = paused, stopped = discarded, solved), resume condition, topics. Most recently edited first.',
    inputSchema: { project, status: z.enum(['in-progress', 'blocked', 'stopped', 'solved']).optional().describe('Only notes with this status') },
    annotations: ro,
  }, async ({ project: rid, status }) => call(`/api/researches/${enc(rid)}/notes`, (b: { notes: NoteRow[] }) =>
    b.notes.filter((n) => !status || n.status === status)
      .map((n) => {
        const target = noteRecordTarget(n)
        return { ...pick(n, ['file', 'title', 'type', 'format', 'status', 'resume', 'kind', 'description', 'topics']), ...(target && { target }) }
      })))

  server.registerTool('edit_review_list', {
    title: 'List edit reviews',
    description: 'Pending agent edits, and permission requests for reviewed notes left from an earlier version. Pass project to list only that project, or omit it for all projects and concept notes. Do not reintroduce paragraphs the user reverted; read the project journal for those decisions.',
    inputSchema: { project: project.optional() },
    annotations: ro,
  }, async ({ project: rid }) => call(`/api/agent-edits${rid ? `?scope=${enc(rid)}` : ''}`))

  server.registerTool('note_read', {
    title: 'Read note',
    description: 'Content and hash of a note (or manuscript file). `file` is the repository-relative path from note_list, or of an operating document listed in project_status (운영 문서). Keep the hash as baseHash for later edits.',
    inputSchema: { project, file: z.string().describe('Repository-relative path, e.g. workbench/notes/<name>/note.md or workbench/topics/<topic>/<name>/note.md') },
    annotations: ro,
  }, async ({ project: rid, file }) => {
    // 연구노트·계산 노트·원고 파일은 원고 API가 읽는다
    const r = await get(base, f, `/api/researches/${enc(rid)}/manuscript/part?file=${enc(file)}`)
    if (!r.ok) return r.error
    const { content, hash, movedTo } = r.body as { content: string; hash: string; movedTo?: string }
    return text(`file: ${movedTo ?? file}\nhash: ${hash}\n${movedTo ? `${movedText(movedTo)}\n` : ''}${isOperatingFile(file) ? `${OPERATING_NOTICE}\n` : ''}\n${content}`)
  })

  server.registerTool('record_read', {
    title: 'Read records',
    description: 'Records left on a note or the project (memos, to-dos, questions with answers, highlights) and their hash. target: project, note-<folder>, calc-<folder>, topic-<id> or manuscript. part/partText = the screen part the user pointed at.',
    inputSchema: { project: recordsProject, target: z.string().describe('project | note-<folder> | calc-<folder> | topic-<id> | manuscript') },
    annotations: ro,
  }, async ({ project: rid, target }) => call(`/api/researches/${enc(rid)}/comments/${enc(target)}`))

  server.registerTool('record_list', {
    title: 'List records',
    description: 'All records of a project in one list (the project and every note and topic; highlights excluded), filtered by kind, state or target. Kinds: 메모 (memo, nobody acts), 할 일 (to-do, the user does it), 질문 (question, an agent answers), 지시 (instruction, an agent does it and then answers). Each row is short: target, id, kind, by (the agent that wrote it; absent = the user), state, where, quote, part, todo (for a question or instruction the user asked about a to-do: that to-do\'s id and text), body (first 300 characters), answerCount and lastAnswer (by 사용자 = the user). Pass full: true, or read one target with record_read, for whole bodies and every answer. unanswered: true = the user\'s questions and instructions waiting for an agent. replied: true = questions an agent asked with record_add that the user has answered: read the answer, act on it, then close the record with record_answer. unsorted: true = records the user left as 자동 and has not sorted yet (memos until sorted; if one reads as a request, ask the user in the conversation instead of acting).',
    inputSchema: {
      project: recordsProject,
      kind: z.enum(['메모', '할 일', '질문', '지시']).optional().describe('메모 (memo) | 할 일 (to-do) | 질문 (question) | 지시 (instruction)'),
      state: z.enum(['대기', '답함', '끝냄']).optional().describe('대기 (waiting) | 답함 (answered) | 끝냄 (closed)'),
      target: z.string().optional().describe('Only this target, or a prefix ending in - (note-, topic- …)'),
      unanswered: z.boolean().optional().describe('Only the user\'s questions and instructions still waiting for an agent (kind 질문 or 지시, state 대기, no by)'),
      replied: z.boolean().optional().describe('Only agent questions the user has answered (by set, state 답함, last answer by 사용자): yours to act on and close'),
      unsorted: z.boolean().optional().describe('Only records the user has not sorted into a kind yet'),
      full: z.boolean().optional().describe('Whole bodies and every answer instead of short rows'),
    },
    annotations: ro,
  }, async ({ project: rid, ...filter }) => call(`/api/researches/${enc(rid)}/records`, (b: { files: Parameters<typeof recordRows>[0] }) => ({ records: recordRows(b.files, filter) })))

  server.registerTool('record_answer', {
    title: 'Answer a question or instruction record',
    description: 'Write your answer under a question (질문) or instruction (지시) record (from record_list or record_read). The answer is appended with your agent name and the record becomes answered (답함); the user reads it in the app. Lead with the result in the first line and keep it to a few lines; cite files as path:line. On a question you asked yourself (by set) that the user answered (record_list replied: true), act on the answer, then record_answer saying what you did: that closes the record (끝냄). For a question, answer only what was asked. For an instruction, do the small job first (change notes with note_edit so the user reviews them), then answer saying what you did and where; if it needs a done condition and a report, do not start it and answer suggesting a delegated task instead. For a question with edit: 수정 (the user asked to revise a changed paragraph), revise the paragraph with note_edit first, then answer saying what you changed. A memo (메모) that an agent wrote takes an answer only after the user wrote under it.',
    inputSchema: {
      project: recordsProject,
      target: z.string().describe('The record\'s target (project, note-<folder>, topic-<id> …)'),
      id: z.string().describe('The question or instruction record id'),
      answer: z.string().trim().min(1).describe('Your answer (Markdown)'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ project: rid, target, id, answer }) => {
    const r = await post(base, f, `/api/researches/${enc(rid)}/comments/${enc(target)}/${enc(id)}/answers`, { by: agentOf(server.server.getClientVersion()?.name), body: answer })
    if (!r.ok) return r.error
    const b = r.body as { hash: string; comments?: { id: string; state: string | null }[] }
    const st = b.comments?.find((c) => c.id === id)?.state ?? '답함'
    return text(`Answered. The record is now ${st}. Records file hash: ${b.hash}.`)
  })

  server.registerTool('record_add', {
    title: 'Add a record for the user',
    description: 'Leave a record the user reads in the app, written under your agent name. Use kind 질문 (question) to ask the user to check or decide something, for example a passage of a note you wrote: it shows in orange as the user\'s turn until the user answers in the app and stays in the notification bell of the top bar as something to answer, however old (for project ' + LIBRARY_RID + ' it shows on that concept note and in the bell, not in the project counts) (their answer is appended as `### 답 · 사용자` and the record becomes 답함). A report, a summary of what you did or any remark that needs no answer is a 메모 (memo), never a 질문: a question that asks nothing stays on the user\'s list until they answer it. For a note, pass file (from note_list) and optionally quote (text copied exactly from the note, it is highlighted there) and line; otherwise pass target (project, topic-<id>, flow-<id>). Do not use it to answer a record (use record_answer) or to change notes (use note_edit).',
    inputSchema: {
      project: recordsProject,
      file: z.string().optional().describe('Note file from note_list (workbench/notes/<name>/note.md, workbench/topics/<topic>/<name>/note.md)'),
      target: z.string().optional().describe(`Instead of file: project | topic-<id>; with project ${LIBRARY_RID}: concept-<concept id> | paper-<bib key>`),
      kind: z.enum(['질문', '메모']).describe('질문 (question for the user) | 메모 (memo)'),
      text: z.string().trim().min(1).describe('What you ask or note (Markdown)'),
      quote: z.string().optional().describe('Text copied exactly from the note to anchor the record'),
      line: z.number().int().positive().optional().describe('Line of the quote in the note file (1-based), to pick the right place when the quote occurs more than once'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ project: rid, file, target, kind, text: body, quote, line }) => {
    let to = target
    let title = target ?? ''
    let source: string | undefined
    if (file) {
      const r = await get(base, f, `/api/researches/${enc(rid)}/notes`)
      if (!r.ok) return r.error
      const n = (r.body as { notes: NoteRow[] }).notes.find((x) => x.file === file)
      const noteTarget = n && noteRecordTarget(n)
      if (!n || !noteTarget) return fail(`No note with records at ${file}. Use a file from note_list that has a target.`)
      to = noteTarget
      title = `노트 ${n.title}`
      source = n.file
    }
    // 개념노트 기록 (지식 라이브러리, 10/18): target concept-<개념노트 id>, 인용은 그 개념노트 본문에서 찾는다
    if (rid === LIBRARY_RID && to?.startsWith('concept-')) {
      // concept-<개념노트 id>: 경로 id(하위 폴더 · 한글, 명세 86)는 해시를 붙인 기록 이름으로 바꾼다. 영문 · 숫자 id는 그대로다
      const id = to.slice('concept-'.length)
      to = conceptRecordTarget(id)
      title = `개념노트 ${conceptBaseName(id)}`
      source = conceptFileOf(id)
    }
    // 논문 기록 (11/29): 파일을 처음 만들면 머리 이름만 적는다. 원래 PDF 이름(rw-source)은 앱이 논문 화면에서 적는다
    if (rid === LIBRARY_RID && to?.startsWith('paper-')) title = `논문 ${to.slice('paper-'.length)}`
    if (!to) return fail('Pass file (a note from note_list) or target (project, topic-<id>, or concept-<id> / paper-<bib key> with project _library).')
    if (!file && /^(note|calc)-/.test(to)) return fail('For a note, pass file (from note_list) instead of target.')
    const r = await post(base, f, `/api/researches/${enc(rid)}/comments/${enc(to)}`, { kind, title, ...(source && { source }), text: body, ...(quote && { quote }), ...(line && { line }), by: recordAuthor(server.server.getClientVersion()?.name), ...((opts.chat ?? opts.appChat) && { chat: opts.chat ?? opts.appChat }) })
    if (!r.ok) return r.error
    const b = r.body as CommentAdded
    opts.wroteRecord?.(rid, to, b.entry)
    return text(`Added ${kind} ${b.entry.id} on ${to}.${kind === '질문' ? ' It is now the user\'s turn; read their answer later with record_read.' : ''} Records file hash: ${b.hash}.`)
  })

  const writeOnce = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
  registerTaskTools(server, { project, call, write: (url, payload) => post(base, f, url, payload), ro, writeOnce, chat: opts.chat ?? opts.appChat, made: opts.made, taskChat: opts.chat, asked: opts.asked, converts: opts.converts, read: (url) => get(base, f, url) })
  registerProjectProposals(server, { project, read: (url) => get(base, f, url), write: (url, payload) => post(base, f, url, payload), ro, writeOnce, chat: opts.central || opts.appChat ? undefined : opts.chat, on: !!opts.proposals, screens: opts.asked === 'proposals' })
  const deps = { project, read: (url: string) => get(base, f, url), write: (url: string, payload: unknown, method?: 'POST' | 'PATCH') => post(base, f, url, payload, method), ro, writeOnce, conn: connOf(opts, () => agentOf(server.server.getClientVersion()?.name)) }
  for (const p of plugins) p.mcp?.register(server, deps)

  server.registerTool('journal_add', {
    title: 'Add a line to today\'s journal',
    description: 'Append a memo line to the project journal for today (workbench/log/<date>.md) through the app: what you did, in a sentence or two, with the files you touched. Use it instead of writing the journal file. To-dos go to record_add or task_add, not the journal.',
    inputSchema: {
      project: z.string().describe(`Project id (from project_list), or ${LIBRARY_RID} for work on the knowledge library (leave target out and name the files in text)`),
      text: z.string().trim().min(1).describe('The memo (Markdown, one or two sentences)'),
      target: z.string().optional().describe('Attach to a note: workbench/notes/<name>/note.md, or workbench/topics/<topic>/<name>/note.md (default: the whole project)'),
    },
    annotations: writeOnce,
  }, async ({ project: rid, text: body, target }) => {
    const r = await post(base, f, `/api/researches/${enc(rid)}/journal`, { kind: 'memo', text: body, ...(target && { target }) })
    if (!r.ok) return r.error
    const e = (r.body as { entry: { date: string; time?: string } }).entry
    return text(`Added to the journal of ${e.date}.`)
  })

  server.registerTool('library_search', {
    title: 'Search library',
    description: 'Find concept notes and papers (references.bib and literature notes) in the shared library by name, alias, bib key, author, year, arXiv id or DOI. Concept notes come first. [] means nothing matches; a list that cannot be read is an error. Concept notes are also found by their text: those come with hits (body line number, the heading it falls under, the line), so you can read just that part of concept_read. A note with state "study note, not reviewed" is a draft the user is still polishing while studying: do not cite it as knowledge.',
    inputSchema: {
      query: z.string().min(1).describe('Words to find; every word must match'),
      kind: z.enum(['concept', 'paper']).optional().describe('Only concept notes or only papers'),
    },
    annotations: ro,
  }, async ({ query, kind }) => {
    // 논문은 references.bib에서도 찾는다. 목록 하나라도 읽지 못하면 오류로 답한다: 빈 목록은 「없음」으로 읽힌다 (12/26 피드백)
    const r = await get(base, f, `/api/search/catalog${kind === 'concept' ? '' : '?papers=1'}`)
    if (!r.ok) return r.error
    const words = fold(query).split(/\s+/).filter(Boolean)
    const found = (r.body as { items: SearchItem[] }).items
      .filter((i) => { const hay = fold(`${i.id} ${i.title} ${i.also ?? ''}`); return words.every((w) => hay.includes(w)) })
    const of = (k: string): (Partial<SearchItem> & { state?: string; hits?: Hit[] })[] => (kind && kind !== k ? [] : found.filter((i) => i.kind === k).map((i) => pick(i, ['kind', 'id', 'title', 'also'])))
    const concepts = of('concept')
    // 개념노트는 본문으로도 찾는다. 이름으로 찾은 노트에는 맞은 줄을 붙이고, 본문으로만 찾은 노트는 뒤에 더한다
    if (kind !== 'paper') {
      const body = await get(base, f, `/api/concepts/search?q=${enc(query)}&limit=30`)
      if (!body.ok) return body.error
      for (const b of (body.body as { items: { id: string; title: string; studyNote?: string; hits: Hit[] }[] }).items ?? []) {
        const have = concepts.find((i) => i.id === b.id)
        if (have) { if (b.hits?.length) have.hits = b.hits } else concepts.push({ kind: 'concept', id: b.id, title: b.title, ...(b.studyNote && { state: STUDY_NOTE_STATE }), ...(b.hits?.length ? { hits: b.hits } : {}) })
      }
    }
    const items = [...concepts, ...of('paper')] // 개념노트 먼저: 논문이 많아도 50개에서 밀려나지 않게
    const more = items.length > 50 ? `\n… at least ${items.length - 50} more (add words to query, or pass kind, to narrow)` : ''
    return text(JSON.stringify(items.slice(0, 50), null, 1) + more) // 본문 찾기도 30개까지라 「적어도」다
  })

  server.registerTool('concept_read', {
    title: 'Read concept note',
    description: 'Front matter, body, hash and review state of one concept note (ok = checked by the user, changed = edited after the check, none = not checked). Treat unchecked notes as drafts.',
    inputSchema: { id: z.string().describe('Concept note id from library_search') },
    annotations: ro,
  }, async ({ id }) => {
    const r = await get(base, f, `/api/concepts/${enc(id)}`)
    if (r.ok) return json(r.body)
    // 예전 LaTeX 개념노트(concepts/<id>.tex)는 라이브러리 노트 API가 읽는다 (확인 상태 없음)
    const old = await get(base, f, `/api/library/notes/concept/${enc(id)}`)
    return old.ok ? json(old.body) : r.error
  })
  // 논문 PDF 본문 읽기 · 노트 본문 찾기 (명세 87, mcpTextReads.ts)
  registerTextReads(server, { get: (url) => get(base, f, url), ro })
  registerMemoTools(server, { get: (url) => get(base, f, url), send: (url, payload, method) => post(base, f, url, payload, method), by: () => recordAuthor(server.server.getClientVersion()?.name) })

  // 쓰기 도구 (10/8 에이전트 고침 검토): 앱이 기준판을 남기고 사용자가 문단마다 검토한다
  const w = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
  const write = async (target: unknown, a: EditArgs): Promise<Text> => {
    const r = await post(base, f, '/api/agent-edits/write', { target, baseHash: a.baseHash, edits: a.edits, info: a.info, infoReason: a.infoReason, summary: a.summary, agent: agentOf(server.server.getClientVersion()?.name), chat: opts.chat ?? opts.appChat })
    if (!r.ok) return r.error
    const { movedTo } = r.body as { movedTo?: string }
    return text(`${writtenText(r.body)}${movedTo ? ` ${movedText(movedTo)}` : ''}`)
  }

  server.registerTool('note_edit', {
    title: 'Edit note',
    description: 'Change a project note (research or calculation note; not manuscripts) by exact text replacement. Read it first with note_read and pass its hash as baseHash. The app keeps the text before your first edit as a baseline and the user approves, reverts or edits each changed paragraph. In a task note and in an operating document (workbench/operations/), edits to paragraphs an agent wrote are applied without review and stay in the version history. Mark a small, certain fix with small: true. In a note the user has checked (even if its text changed since), a note with status solved and a locked note nothing is written: every edit is kept as a suggestion the user approves or rejects.',
    inputSchema: { project, file: z.string().describe('Repository-relative note path from note_list'), baseHash: z.string().describe('hash from note_read'), edits: NOTE_EDITS, summary: EDIT_SUMMARY },
    annotations: w,
  }, async ({ project: rid, file, ...a }) => write({ kind: 'note', rid, file }, a))

  const { topics, setNoteHead } = registerTopicTools(server, { project, read: (url) => get(base, f, url), write: (url, payload, method) => post(base, f, url, payload, method), w })
  registerNoteMove(server, { project, w, write: (url, payload) => post(base, f, url, payload), agent: () => agentOf(server.server.getClientVersion()?.name), chat: moves })
  // 노트 만들기 (11/8 "친구도 에이전트에게 노트 제작을"): 빈 Markdown 노트를 만들고, 내용은 note_edit로 채워 수정 검토를 거친다
  server.registerTool('note_new', {
    title: 'Create note', annotations: w,
    description: 'Create an empty Markdown note (KaTeX math) in a project. Then note_read its path and fill it with note_edit: the user reviews the content. kind calc is a calculation note. Made in a conversation that holds a task and without topics, the note is a task note: it belongs to that task, shows under the reading list of the task and in no topic, and edits to paragraphs an agent wrote are applied without review. Write what the user should read about the task there. kind report is a report note: the user reads it first, so write one when a piece of the task is finished (rules part: "tasks" 5.5). Pass topics only for a note that should be in a topic from the start. With operations it creates an operating document instead: a working reference that agents keep up to date (symbols, terms, a file guide), not a result to check and not a rule.',
    inputSchema: { project, name: z.string().trim().min(1).max(120).describe('Note title the user sees'), kind: z.enum(['note', 'calc', 'report']).default('note'), topics, operations: OPERATIONS_PLACE },
  }, async ({ project: rid, name, kind, topics: ids, operations }) => {
    if (operations) {
      const d = await post(base, f, `/api/researches/${enc(rid)}/operating-docs`, { title: name, ...operations })
      return d.ok ? text(`Created: ${JSON.stringify(d.body)}`) : d.error
    }
    const report = kind === 'report'
    const r = await post(base, f, `/api/researches/${enc(rid)}/notes`, { kind: report ? 'note' : kind, name, chat: opts.chat ?? opts.appChat })
    if (!r.ok) return r.error
    const made = r.body as { path: string }
    if (!ids?.length && !report) return text(`Created: ${JSON.stringify(made)}`)
    const put = await setNoteHead(rid, made.path, { ...(ids?.length && { topics: ids }), ...(report && { kind: 'summary' }) })
    // 주제에 넣으면 폴더가 옮겨 가므로 옮긴 뒤의 경로를 준다
    return put.ok ? text(`Created: ${JSON.stringify({ ...made, path: put.file })}${ids?.length ? ` in topics ${ids.join(', ')}` : ''}`) : text(`Created: ${JSON.stringify(made)}, but ${report ? 'its kind (summary) or topics' : 'the topics'} were not set: ${put.error.content[0]?.text ?? ""}`)
  })

  registerConceptEdit(server, { post: (u, p) => post(base, f, u, p), write, w, agentOf, chat: opts.chat ?? opts.appChat })

  registerChatTools(server, { opts: { ...opts, plugins }, post: (url, payload) => post(base, f, url, payload), get: (url) => get(base, f, url), call, ro })
  // 작업 설명 work_note (12/24 명세 127 PR 2) · 폴더 청하기 env_request (명세 138) · 돈이 드는 계정 제안 account_propose (명세 140) · 검토나 토론의 제안 review_propose (명세 168) · 지침 제안 guide_propose (명세 126): 중앙과 앱 안 대화에. wake_later처럼 대화 기록만 고친다
  for (const register of [registerWorkFor, registerEnvAsk, registerAccountCard, registerProposeCard, registerGuideFor]) register(server, (url, payload) => post(base, f, url, payload), { ...opts, groupRoom: opts.groupRoom ?? groupRoomNow() })
  // 대화 종류마다 필요한 도구만 (12/5): 판정이 늘 막는 연구 쓰기 도구는 목록에도 없다
  hideForChat(server, { research: !!(opts.appChat || opts.central), notes: !!opts.notesOff, concepts: !!opts.conceptsOff, study: !!opts.studyOff })
  if (opts.asked) hideForAsked(server, opts.asked)
  acceptOldNames(server)

  return server
}

/** scripts/mcp.mjs (pnpm mcp)가 부른다: 표준 입출력으로 MCP를 연다. outside = 앱 밖 입구 (피드백 맡기 · 처리 기록 도구는 여기만, 12/1) */
export async function startStdio(): Promise<void> {
  await createMcpServer({ plugins: await askInstalled(), made: await askMadeNote(), outside: true }).connect(new StdioServerTransport())
}

/** 따로 뜬 입구: 앱 서버에 설치된 플러그인을 묻는다. 서버에 닿지 않으면 모두 설치된 것으로 본다 (부를 때 서버가 404로 알린다) */
async function askInstalled(): Promise<readonly ServerPlugin[]> {
  const target = serverTarget()
  try {
    const r = await fetch(`${target.url.replace(/\/$/, '')}/api/plugins`, { headers: { ...(target.key && { [KEY_HEADER]: target.key }) } })
    if (!r.ok) return SERVER_PLUGINS
    const body = PluginsView.safeParse(await r.json())
    if (!body.success) return SERVER_PLUGINS
    const off = new Set(body.data.plugins.filter((p) => !p.installed).map((p) => p.id))
    return SERVER_PLUGINS.filter((p) => !off.has(p.manifest.id))
  } catch { return SERVER_PLUGINS }
}
