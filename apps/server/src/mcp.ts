// 에이전트용 입구 (MCP, 읽기 단계 A): Claude Code · Codex가 앱의 서버 API를 거쳐 프로젝트를 읽는다.
// 파일을 직접 읽거나 쓰지 않고 맥에서 도는 앱 서버(127.0.0.1)만 부른다. 그래서 화면과 같은 규칙과 hash를 쓴다.
// 강점 강화 계획(2026-10-08)의 A단계. 쓰기 도구는 노트 · 개념노트 고치기(edit_note · edit_concept, 10/8 에이전트 고침 검토), 질문에 답하기(answer_record, 10/15), 사용자에게 묻는 기록 남기기(add_record, 10/15),
// 맡긴 일 만들기 · 보고(add_task · report_task)와 일지(add_journal, 10/21: 에이전트가 workbench 파일을 직접 고치지 않게). 등록은 docs/agent-mcp.md
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { LIBRARY_RID, noteRecordTarget } from '@rw/core'
import { recordRows } from './recordRows.js'
import { registerTaskTools } from './mcpTasks.js'
import { AppVersionReply } from '@rw/core/contract/app'
import { FEEDBACK_INSTRUCTION, registerChatTools } from './mcpChats.js'
import { serverLine } from './mcpCentralRead.js'
import { PluginsView } from '@rw/core/contract/plugins'
import { connOf, installedPlugins, SERVER_PLUGINS, type ServerPlugin } from './plugins/index.js'
import { KEY_HEADER, serverTarget } from './appKey.js'
import type { Changes } from '@rw/core/contract/changes'
import { changesText } from './mcpChanges.js'
import { moreRules, PART_HELP, proofreadDoc, PROOFREAD_INSTRUCTION, RULE_PARTS, tasksDoc } from './mcpRuleDocs.js'


/** 모든 도구가 지키는 것. rules 도구가 맡긴 일 규칙과 함께 돌려준다 (도구 이름·설명은 영어, 2026-10-08) */
export const SAFETY = [
  '- Work on workbench files through these tools, not by reading or editing the files: project_status instead of workbench/STATUS.md (a fraction of its size), edit_note / edit_concept for notes and concept notes (the user reviews each changed paragraph in the app), add_record / answer_record for records, problem_* / attempt_* for problems and attempts, add_task / report_task for tasks, add_journal for the journal. What no tool covers goes through the app server API (GET /api gives the main routes and GET /api?all=1 every route; send the hash you read as baseHash, and read again after a 409). Edit repository files directly only for what neither covers (code, data, decisions, rules) or when the app server is unreachable: follow docs/repo-format.md and run pnpm --dir <app folder> agent:check <repository> afterwards.',
  '- A note or concept note the user has reviewed (concept note checked: ok, note status solved) needs the user\'s permission in the conversation. The first attempt is refused and shown to the user; ask, and only after they agree send again with approved: true.',
  '- Edit manuscripts (LaTeX manuscripts) only when the user asks. Never edit concept notes with locked: true. Do not change bytes outside the part you edit.',
  '- The files in each repository are the source of truth. workbench/STATUS.md is a summary the app writes; do not edit it.',
  '- The common research rules (when set up) and each research repository\'s own AGENTS.md / CLAUDE.md come first. A repository may add to the common rules or make them stricter (for example: plan first, or proposal and approval before structural changes).',
  '- Only the user approves physics and mathematics. A session never approves its own result.',
].join('\n')

/**
 * 연결할 때 에이전트에게 주는 안내: 어떤 일에 어떤 도구를 어떤 순서로 (10/15, 도구마다 설명을 따로 찾지 않게).
 * 도구를 더하거나 바꾸면 여기의 순서도 고친다 (mcp.test.ts가 여기 적은 이름이 모두 실제 도구인지 본다).
 * 설치된 플러그인(설정 › 기능)의 안내 줄이 가운데에 들어간다. INSTRUCTIONS는 모든 플러그인이 설치된 때
 */
/** chat = 대화가 정해진 연결 (앱 안 대화 id · 중앙 · 앱 밖 입구): 대화마다 세는 플러그인 도구(에이전트 제안의 보고)의 안내는 그때만 */
/** inApp = 앱 안 대화 (12/4 D1): 받는 지침이 프롬프트 끝에 이미 있어 rules부터 시작하지 않는다 */
export const instructionsFor = (plugins: readonly ServerPlugin[], outside = false, chat = false, inApp = false): string => [
  'Read projects, notes, records (and answer questions), delegated tasks and concept notes of Emergence Workbench through its app server.',
  inApp
    ? 'Start: your standing guidance is already in your instructions. overview (every active project: the user\'s turn and your turn) → project_status for the project you work on (a short summary; fetch one section by name when needed) → changes_since for what changed since you last looked (other sessions, the other Mac, the user). rules gives the safety rules, a longer rule (part) or another project\'s rules (project).'
    : 'Start: rules (pass project to include that repository\'s own rules) → overview (every active project: the user\'s turn and your turn) → project_status for the project you work on (a short summary; fetch one section by name when needed) → changes_since for what changed since you last looked (other sessions, the other Mac, the user).',
  'Before changing a feature of the app, or when unsure how one works: about (with file, tool or section) gives the app\'s own description of it, the decisions behind it and its files.',
  'Use these tools instead of reading or writing files under workbench/: they keep the app\'s format, show your work to the user (records, problems, task tab, edit reviews) and return short outputs. Edit files directly only for what no tool covers.',
  'Outputs are short on purpose: read a longer rule (rules part) or STATUS section (project_status section) only when the work needs it.',
  'Answer the user\'s questions: list_records with unanswered: true → read_note for the context → answer_record (result first, a few lines).',
  'Ask the user to check something (for example a part of a note you wrote): add_record with kind 질문 and the quoted text; when the user has answered, list_records with replied: true shows it → act on it → answer_record closes it.',
  'Change a note: read_note (keep the hash) → edit_note with baseHash. Concept note: rules with part: "concepts" (once) → search_library → read_concept → edit_concept.',
  PROOFREAD_INSTRUCTION,
  'Delegated tasks: rules with part: "tasks" (once) → list_tasks → read_task → report_task with kind proposal when end-condition is empty (then stop), or kind result when the work is done. While working, checkpoint_task at milestones (one line: what happened, where, next). A to-do, handoff or proposal of new work: add_task.',
  'When you finish a piece of work: add_journal with one or two sentences on what you did and the files you touched.',
  ...(outside ? [FEEDBACK_INSTRUCTION] : []), ...plugins.flatMap((p) => (p.mcp && (chat || !p.mcp.perChat) ? [p.mcp.instructions] : [])),
  'Find a note: list_notes (status filter). Agent edits waiting for the user: list_edit_reviews.',
  'The user\'s turn (notes to review, task results to judge, agent edits) is for the user; never act on it for them.',
].join('\n')
export const INSTRUCTIONS = instructionsFor(SERVER_PLUGINS)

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
/** 본문 찾기의 맞은 줄: line은 머리말을 뺀 본문(read_concept의 body)의 줄 번호 */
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

/** appChat = 앱 고치기 대화 안에서 열 때 그 대화 id (app_submit · app_merge · app_checks · feedback_answer를 더한다) */
/** central = 중앙 대화 안에서 열 때 (chat_list · chat_open · chat_send · chat_close를 더한다, 11/16) */
/** chat = 중앙이 아닌 앱 안 대화의 id (central_help를 더한다, 11/19), naming = 그 대화가 아직 첫 줄 제목이다 (chat_title을 더한다, 12/2) */
export function createMcpServer(opts: { baseUrl?: string; key?: string; fetch?: Fetch; appChat?: string; central?: boolean; chat?: string; /** 받는 지침을 프롬프트에 받은 대화 (없으면 앱 안 대화면 받았다고 본다) */ guided?: boolean; naming?: boolean; outside?: boolean; screen?: boolean; account?: string; plugins?: readonly ServerPlugin[]; groupRoom?: boolean } = {}): McpServer {
  // 설치된 플러그인만 도구와 안내를 낸다. 앱 서버 안의 대화는 이 컴퓨터의 설정을, 따로 뜬 입구(pnpm mcp)는 서버에 물은 것을 쓴다
  const plugins = opts.plugins ?? installedPlugins()
  const target = opts.baseUrl ? { url: opts.baseUrl, key: opts.key } : serverTarget()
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
    instructions: instructionsFor(plugins, !!opts.outside, !!(opts.appChat || opts.chat || opts.central || opts.outside) && !opts.screen, inApp),
  })
  const ro = { readOnlyHint: true, openWorldHint: false } as const
  const project = z.string().describe('Project id (from list_projects)')
  /** 기록 도구는 지식 라이브러리(개념노트 기록)도 받는다 (10/18) */
  const recordsProject = z.string().describe(`Project id (from list_projects), or ${LIBRARY_RID} for records in the knowledge library: concept notes (targets concept-<concept id>) and papers (targets paper-<bib key>, page numbers from 1)`)

  server.registerTool('rules', {
    title: 'Rules',
    description: 'What to read before starting work: safety rules, the common research rules (one file for every research repository, when set up) and, with project, that research repository\'s own AGENTS.md / CLAUDE.md. The longer rules (delegated tasks, concept notes, proofreading a note) are listed with their size; read one with part: "tasks", "concepts" or "proofread" only when your work touches it.',
    inputSchema: {
      project: z.string().optional().describe('Project id (from list_projects) to include its repository rules'),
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
    const parts = [`# Safety rules\n\n${SAFETY}`]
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
    parts.push(moreRules(await conceptsDoc()))
    return text(parts.join('\n\n'))
  })

  // 앱 소개 (11/27 사용자 결정 "소개를 읽고 일을 시작하게"): 앱의 기능이 어떻게 되어 있는지의 정본
  server.registerTool('about', {
    title: 'About the app',
    description: 'The app\'s About pages: the source of truth for what each feature of Emergence Workbench does, the decisions behind it and which files implement it. Without arguments: one line per section (key · title — summary). With section (a key like project/edits, or a part like project), file (a repository path such as apps/web/src/AgentEditsPage.tsx) or tool (an MCP tool name such as edit_note): the full text of the matching sections. Read the section before changing or relying on a feature. Only sections already moved to the new format are listed.',
    inputSchema: {
      section: z.string().optional().describe('Section key (project/edits), section id or part (project)'),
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

  server.registerTool('list_projects', {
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
    return r.ok ? text((r.body as { markdown: string }).markdown) : r.error
  })

  server.registerTool('changes_since', {
    title: 'Changes since',
    description: 'What changed in a project since you last called this tool (per agent, and per Claude account): new commits (also from the other Mac, once pulled), edits on this Mac not committed yet, and which notes, problems and attempts, delegated tasks, records and other files they touched, one line each with author and time. Calling it moves your baseline to now. Pass since (ISO time) to look from an earlier point instead; the first call looks back 7 days.',
    inputSchema: { project, since: z.string().optional().describe('ISO time, e.g. 2026-10-26T09:00') },
    // 기준 시각만 옮긴다 (프로젝트 파일은 쓰지 않음)
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ project: rid, since }) => {
    const r = await post(base, f, `/api/researches/${enc(rid)}/changes/read`, since ? { since } : {})
    return r.ok ? text(changesText(r.body as Changes)) : r.error
  })

  server.registerTool('list_notes', {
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

  server.registerTool('list_edit_reviews', {
    title: 'List edit reviews',
    description: 'Pending agent edits and permission requests for reviewed notes. Pass project to list only that project, or omit it for all projects and concept notes. Do not reintroduce paragraphs the user reverted; read the project journal for those decisions.',
    inputSchema: { project: project.optional() },
    annotations: ro,
  }, async ({ project: rid }) => call(`/api/agent-edits${rid ? `?scope=${enc(rid)}` : ''}`))

  server.registerTool('read_note', {
    title: 'Read note',
    description: 'Content and hash of a note (or manuscript file). `file` is the repository-relative path from list_notes. Keep the hash as baseHash for later edits.',
    inputSchema: { project, file: z.string().describe('Repository-relative path, e.g. workbench/notes/<name>/note.md or workbench/topics/<topic>/<name>/note.md') },
    annotations: ro,
  }, async ({ project: rid, file }) => {
    // 연구노트·계산 노트·원고 파일은 원고 API가 읽는다
    const r = await get(base, f, `/api/researches/${enc(rid)}/manuscript/part?file=${enc(file)}`)
    if (!r.ok) return r.error
    const { content, hash } = r.body as { content: string; hash: string }
    return text(`file: ${file}\nhash: ${hash}\n\n${content}`)
  })

  server.registerTool('read_records', {
    title: 'Read records',
    description: 'Records left on a note or the project (memos, to-dos, questions with answers, highlights) and their hash. target: project, note-<folder>, calc-<folder>, topic-<id> or manuscript. part/partText = the screen part the user pointed at.',
    inputSchema: { project: recordsProject, target: z.string().describe('project | note-<folder> | calc-<folder> | topic-<id> | manuscript') },
    annotations: ro,
  }, async ({ project: rid, target }) => call(`/api/researches/${enc(rid)}/comments/${enc(target)}`))

  server.registerTool('list_records', {
    title: 'List records',
    description: 'All records of a project in one list (the project and every note and topic; highlights excluded), filtered by kind, state or target. Kinds: 메모 (memo, nobody acts), 할 일 (to-do, the user does it), 질문 (question, an agent answers), 지시 (instruction, an agent does it and then answers). Each row is short: target, id, kind, by (the agent that wrote it; absent = the user), state, where, quote, part, todo (for a question or instruction the user asked about a to-do: that to-do\'s id and text), body (first 300 characters), answerCount and lastAnswer (by 사용자 = the user). Pass full: true, or read one target with read_records, for whole bodies and every answer. unanswered: true = the user\'s questions and instructions waiting for an agent. replied: true = questions an agent asked with add_record that the user has answered: read the answer, act on it, then close the record with answer_record. unsorted: true = records the user left as 자동 and has not sorted yet (memos until sorted; if one reads as a request, ask the user in the conversation instead of acting).',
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

  server.registerTool('answer_record', {
    title: 'Answer a question or instruction record',
    description: 'Write your answer under a question (질문) or instruction (지시) record (from list_records or read_records). The answer is appended with your agent name and the record becomes answered (답함); the user reads it in the app. Lead with the result in the first line and keep it to a few lines; cite files as path:line. On a question you asked yourself (by set) that the user answered (list_records replied: true), act on the answer, then answer_record saying what you did: that closes the record (끝냄). For a question, answer only what was asked. For an instruction, do the small job first (change notes with edit_note so the user reviews them), then answer saying what you did and where; if it needs an end condition and a report, do not start it and answer suggesting a delegated task instead. For a question with edit: 수정 (the user asked to revise a changed paragraph), revise the paragraph with edit_note first, then answer saying what you changed.',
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

  server.registerTool('add_record', {
    title: 'Add a record for the user',
    description: 'Leave a record the user reads in the app, written under your agent name. Use kind 질문 (question) to ask the user to check or decide something, for example a passage of a note you wrote: it shows in orange as the user\'s turn until the user answers in the app and stays in the notification bell of the top bar as something to answer, however old (for project ' + LIBRARY_RID + ' it shows on that concept note and in the bell, not in the project counts) (their answer is appended as `### 답 · 사용자` and the record becomes 답함). A report, a summary of what you did or any remark that needs no answer is a 메모 (memo), never a 질문: a question that asks nothing stays on the user\'s list until they answer it. For a note, pass file (from list_notes) and optionally quote (text copied exactly from the note, it is highlighted there) and line; otherwise pass target (project, topic-<id>, flow-<id>). Do not use it to answer a record (use answer_record) or to change notes (use edit_note).',
    inputSchema: {
      project: recordsProject,
      file: z.string().optional().describe('Note file from list_notes (workbench/notes/<name>/note.md, workbench/topics/<topic>/<name>/note.md)'),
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
      if (!n || !noteTarget) return fail(`No note with records at ${file}. Use a file from list_notes that has a target.`)
      to = noteTarget
      title = `노트 ${n.title}`
      source = n.file
    }
    // 개념노트 기록 (지식 라이브러리, 10/18): target concept-<개념노트 id>, 인용은 그 개념노트 본문에서 찾는다
    if (rid === LIBRARY_RID && to?.startsWith('concept-')) {
      const id = to.slice('concept-'.length)
      title = `개념노트 ${id}`
      source = `concepts/${id}.md`
    }
    // 논문 기록 (11/29): 파일을 처음 만들면 머리 이름만 적는다. 원래 PDF 이름(rw-source)은 앱이 논문 화면에서 적는다
    if (rid === LIBRARY_RID && to?.startsWith('paper-')) title = `논문 ${to.slice('paper-'.length)}`
    if (!to) return fail('Pass file (a note from list_notes) or target (project, topic-<id>, or concept-<id> / paper-<bib key> with project _library).')
    if (!file && /^(note|calc)-/.test(to)) return fail('For a note, pass file (from list_notes) instead of target.')
    const r = await post(base, f, `/api/researches/${enc(rid)}/comments/${enc(to)}`, { kind, title, ...(source && { source }), text: body, ...(quote && { quote }), ...(line && { line }), by: recordAuthor(server.server.getClientVersion()?.name) })
    if (!r.ok) return r.error
    const b = r.body as { entry: { id: string }; hash: string }
    return text(`Added ${kind} ${b.entry.id} on ${to}.${kind === '질문' ? ' It is now the user\'s turn; read their answer later with read_records.' : ''} Records file hash: ${b.hash}.`)
  })

  const writeOnce = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
  registerTaskTools(server, { project, call, write: (url, payload) => post(base, f, url, payload), ro, writeOnce, chat: opts.chat ?? opts.appChat })
  const deps = { project, read: (url: string) => get(base, f, url), write: (url: string, payload: unknown, method?: 'POST' | 'PATCH') => post(base, f, url, payload, method), ro, writeOnce, conn: connOf(opts, () => agentOf(server.server.getClientVersion()?.name)) }
  for (const p of plugins) p.mcp?.register(server, deps)

  server.registerTool('add_journal', {
    title: 'Add a line to today\'s journal',
    description: 'Append a memo line to the project journal for today (workbench/log/<date>.md) through the app: what you did, in a sentence or two, with the files you touched. Use it instead of writing the journal file. To-dos go to add_record or add_task, not the journal.',
    inputSchema: {
      project,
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

  server.registerTool('search_library', {
    title: 'Search library',
    description: 'Find concept notes and papers in the shared library by name, alias, author, year or arXiv id. Concept notes are also found by their text: those come with hits (body line number, the heading it falls under, the line), so you can read just that part of read_concept.',
    inputSchema: {
      query: z.string().min(1).describe('Words to find; every word must match'),
      kind: z.enum(['concept', 'paper']).optional().describe('Only concept notes or only papers'),
    },
    annotations: ro,
  }, async ({ query, kind }) => {
    const r = await get(base, f, '/api/search/catalog')
    if (!r.ok) return r.error
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const items: (Partial<SearchItem> & { hits?: Hit[] })[] = (r.body as { items: SearchItem[] }).items
      .filter((i) => (kind ? i.kind === kind : i.kind === 'concept' || i.kind === 'paper'))
      .filter((i) => { const hay = `${i.id} ${i.title} ${i.also ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)) })
      .map((i) => pick(i, ['kind', 'id', 'title', 'also']))
    // 개념노트는 본문으로도 찾는다. 이름으로 찾은 노트에는 맞은 줄을 붙이고, 본문으로만 찾은 노트는 뒤에 더한다
    if (kind !== 'paper') {
      const body = await get(base, f, `/api/concepts/search?q=${enc(query)}&limit=30`)
      if (body.ok) for (const b of (body.body as { items: { id: string; title: string; hits: Hit[] }[] }).items ?? []) {
        const have = items.find((i) => i.kind === 'concept' && i.id === b.id)
        if (have) { if (b.hits?.length) have.hits = b.hits } else items.push({ kind: 'concept', id: b.id, title: b.title, ...(b.hits?.length ? { hits: b.hits } : {}) })
      }
    }
    return json(items.slice(0, 50))
  })

  server.registerTool('read_concept', {
    title: 'Read concept note',
    description: 'Front matter, body, hash and review state of one concept note (ok = checked by the user, changed = edited after the check, none = not checked). Treat unchecked notes as drafts.',
    inputSchema: { id: z.string().describe('Concept note id from search_library') },
    annotations: ro,
  }, async ({ id }) => {
    const r = await get(base, f, `/api/concepts/${enc(id)}`)
    if (r.ok) return json(r.body)
    // 예전 LaTeX 개념노트(concepts/<id>.tex)는 라이브러리 노트 API가 읽는다 (확인 상태 없음)
    const old = await get(base, f, `/api/library/notes/concept/${enc(id)}`)
    return old.ok ? json(old.body) : r.error
  })

  // 쓰기 도구 (10/8 에이전트 고침 검토): 앱이 기준판을 남기고 사용자가 문단마다 검토한다
  const edits = z.array(z.object({
    old: z.string().min(1).describe('Exact text to replace; must occur exactly once in the current text'),
    new: z.string().describe('Replacement text'),
    reason: z.string().trim().min(1).describe('One line: why this change (shown under the changed paragraph in the review, so the user rarely needs to ask)'),
  })).min(1).describe('Replacements applied in order')
  const approved = z.boolean().optional().describe('Only for a note the user has reviewed: true after the user agreed in the conversation')
  const summary = z.string().optional().describe('One line on why you made this whole batch of edits, shown to the user above the review as "Why the agent made these edits". Write it in the language the user reads, as a plain sentence a reader of the screen understands: no session-internal numbering ("note 1", "item 3"). Leave it out when each edit\'s reason already says it.')
  const w = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const
  const write = async (target: unknown, a: { baseHash: string; edits: unknown; approved?: boolean; summary?: string }): Promise<Text> => {
    const r = await post(base, f, '/api/agent-edits/write', { target, baseHash: a.baseHash, edits: a.edits, approved: a.approved, summary: a.summary, agent: agentOf(server.server.getClientVersion()?.name), chat: opts.chat ?? opts.appChat })
    if (!r.ok) return r.error
    const b = r.body as { hash: string; changes: number; suggested?: number }
    // 사용자가 쓴 문단은 파일을 바꾸지 않고 제안으로 (11/16 시안 2절 ②)
    const held = b.suggested ? ` ${b.suggested} edit(s) touched paragraphs the user wrote: those were NOT written to the file but kept as suggestions the user takes or discards in the app. Do not send them again or work around this.` : ''
    return text(`Written. New hash: ${b.hash}. ${b.changes} changed paragraph(s) now await the user's review in the app (approve, revert or edit).${held} Do not undo or redo the user's decisions.`)
  }

  server.registerTool('edit_note', {
    title: 'Edit note',
    description: 'Change a project note (research or calculation note; not manuscripts) by exact text replacement. Read it first with read_note and pass its hash as baseHash. The app keeps the text before your first edit as a baseline and the user approves, reverts or edits each changed paragraph. A note with status solved is refused on the first attempt (the user is notified); ask the user in the conversation, then send again with approved: true.',
    inputSchema: { project, file: z.string().describe('Repository-relative note path from list_notes'), baseHash: z.string().describe('hash from read_note'), edits, approved, summary },
    annotations: w,
  }, async ({ project: rid, file, ...a }) => write({ kind: 'note', rid, file }, a))

  // 노트 만들기 (11/8 "친구도 에이전트에게 노트 제작을"): 빈 Markdown 노트를 만들고, 내용은 edit_note로 채워 수정 검토를 거친다
  server.registerTool('new_note', {
    title: 'Create note', annotations: w,
    description: 'Create an empty Markdown note (KaTeX math) in a project. Then read_note its path and fill it with edit_note: the user reviews the content. kind calc is a calculation note.',
    inputSchema: { project, name: z.string().trim().min(1).max(120).describe('Note title the user sees'), kind: z.enum(['note', 'calc']).default('note') },
  }, async ({ project: rid, name, kind }) => { const r = await post(base, f, `/api/researches/${enc(rid)}/notes`, { kind, name }); return r.ok ? text(`Created: ${JSON.stringify(r.body)}`) : r.error })

  server.registerTool('edit_concept', {
    title: 'Edit concept note',
    description: 'Change the body of a concept note (front matter stays) by exact text replacement. Read it first with read_concept and pass its hash as baseHash; follow the concept-note rules from the rules tool. The user reviews each changed paragraph in the app. Paragraphs the user wrote are not changed: those edits are kept as suggestions the user approves or rejects in the Edit review pane (the result says how many), so rough drafts the user typed stay theirs until they approve your wording. A note the user has checked (checked: ok) is refused on the first attempt (the user is notified); ask the user in the conversation, then send again with approved: true. Locked notes are never changed.',
    inputSchema: { id: z.string().describe('Concept note id'), baseHash: z.string().describe('hash from read_concept'), edits, approved, summary },
    annotations: w,
  }, async ({ id, ...a }) => write({ kind: 'concept', id }, a))

  registerChatTools(server, { opts: { ...opts, plugins }, post: (url, payload) => post(base, f, url, payload), get: (url) => get(base, f, url), call, ro })

  return server
}

/** scripts/mcp.mjs (pnpm mcp)가 부른다: 표준 입출력으로 MCP를 연다. outside = 앱 밖 입구 (피드백 맡기 · 처리 기록 도구는 여기만, 12/1) */
export async function startStdio(): Promise<void> {
  await createMcpServer({ plugins: await askInstalled(), outside: true }).connect(new StdioServerTransport())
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
