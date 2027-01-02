/**
 * 앱 밖 에이전트의 요청을 회사의 권한으로 거르고 이력을 적는다 (명세 195 PR 2).
 * 도구마다가 아니라 요청의 주소로 본다: 어느 도구가 불러도 같은 답이다. 표(needOf)에 없는 주소는 거절한다.
 * 앱 밖 입구에 도구를 더하면 그 주소를 이 표에 적는다 (outsideGuard.test.ts가 빠진 것을 알린다)
 */
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { LIBRARY_RID } from '@rw/core'
import { COMPANY_OF, type OutsideArea, type OutsideCompany, type OutsideKey, type OutsidePerms } from '@rw/core/contract/outside'
import { noteAgentCall, outsideSeen } from './agentSeen.js'
import { t } from './i18n.js'
import { keepFirst, OUTSIDE_CHECK, OUTSIDE_HEADER, outsideKeyOf, permsOf, shownName, TOOL_HEADER } from './outsideAccess.js'
import { noteOutside } from './outsideLog.js'
import { WorkbenchError } from './workbench.js'

/**
 * 요청 하나에 필요한 권한. across = 여러 프로젝트를 한꺼번에 보는 주소: 고른 프로젝트만 읽는 회사에는 filter면 걸러서, refuse면 주지 않는다.
 * say = 중앙에 말하기: 쓰기가 아니라 그 스위치를 본다
 * body = 대상이 요청 몸에 있어 몸을 읽은 뒤에 정한다
 */
export interface Need { area: OutsideArea; write?: boolean; project?: string; what?: string; across?: 'filter' | 'refuse'; body?: true; say?: true }

const APP = ['/api/rules/common', '/api/about/guide', '/api/app/version', '/api/app/server', '/api/agent-central/feedback', '/api/feedback/item', '/api/agent-feedback/take', '/api/agent-feedback/answer', '/api/agent-feedback/release', '/api/proposals/reports', OUTSIDE_CHECK]
const Fields = z.record(z.string(), z.unknown()).catch({})
const field = (v: unknown, k: string): string | undefined => { const x = Fields.parse(v)[k]; return typeof x === 'string' && x ? x.slice(0, 200) : undefined }

/** route = 맞은 라우트의 이름 (/api/researches/:rid/…) */
export function needOf(method: string, route: string, params: unknown, query: unknown): Need | null {
  const under = (p: string) => route === p || route.startsWith(`${p}/`)
  const write = method !== 'GET' && method !== 'HEAD' && { write: true }
  if (APP.includes(route)) return { area: 'app', ...write }
  if (method === 'POST' && route === '/api/outside/say') return { area: 'chats', say: true }
  if (under('/api/outside/chats')) return { area: 'chats', ...write }
  if (route === '/api/agent-edits/write') return { area: 'projects', write: true, body: true }
  if (route === '/api/agent-edits/new-concept' || ['/api/concepts', '/api/library', '/api/papers'].some(under) || route === '/api/search/catalog') {
    const what = field(params, 'id') ?? field(params, 'key')
    return { area: 'library', ...write, ...(what && { what }) }
  }
  if (route.startsWith('/api/researches/:rid/')) {
    const project = field(params, 'rid'), what = field(params, 'target') ?? field(params, 'id') ?? field(query, 'file')
    // 바뀐 것을 읽었다고 적는 것은 읽기다 (changes_since)
    const w = route.endsWith('/changes/read') ? false : write
    return project === LIBRARY_RID ? { area: 'library', ...w, ...(what && { what }) } : { area: 'projects', ...w, ...(project && { project }), ...(what && { what }) }
  }
  if (method === 'GET' && (route === '/api/researches' || route === '/api/search/text')) return { area: 'projects', across: 'filter' }
  if (method === 'GET' && route === '/api/agent-edits') {
    const project = field(query, 'scope')
    return project === 'library' ? { area: 'library' } : { area: 'projects', ...(project ? { project } : { across: 'refuse' }) }
  }
  if ((method === 'GET' && (route === '/api/agent-overview' || route === '/api/verification/all')) || under('/api/memos')) return { area: 'projects', across: 'refuse', ...write }
  return null
}

/** POST /agent-edits/write의 대상 */
function targetOf(body: unknown): Need | null {
  const target = Fields.parse(body).target, project = field(target, 'rid')
  if (field(target, 'kind') === 'concept') return { area: 'library', write: true, what: field(target, 'id') ?? '' }
  return project ? { area: project === LIBRARY_RID ? 'library' : 'projects', write: true, ...(project !== LIBRARY_RID && { project }), what: field(target, 'file') ?? '' } : null
}

const WHERE = (): string => t('설정 › 에이전트 › 에이전트 도구와 연결', 'Settings › Agents › Agent tools and connections')
const stop = (ko: string, en: string): WorkbenchError => new WorkbenchError(403, t(`${ko} 다시 시도하지 말고 사용자에게 알리세요 (${WHERE()})`, `${en} Do not retry; tell the user (${WHERE()})`))
const AREA: Record<Exclude<OutsideArea, 'app'>, () => [string, string]> = { projects: () => ['프로젝트', 'projects'], library: () => ['라이브러리', 'the library'], chats: () => ['대화', 'conversations'] }

/** 권한이 모자라면 그 까닭 */
export function refusal(p: OutsidePerms | null, need: Need | null): WorkbenchError | null {
  if (!p) return stop('사용자가 앱에서 이 에이전트의 접속을 막았습니다.', 'The user blocked this agent from the app.')
  if (!need) return stop('앱 밖 에이전트가 쓸 수 없는 주소입니다.', 'Agents outside the app cannot use this address.')
  if (need.area === 'app') return null
  const [ko, en] = AREA[need.area]()
  if (!p[need.area]) return stop(`사용자가 이 에이전트의 회사에 ${ko} 읽기를 켜지 않았습니다.`, `The user has not let this agent's company read ${en}.`)
  if (need.say && !p.say) return stop('사용자가 이 에이전트의 회사에 중앙에 말하기를 켜지 않았습니다.', 'The user has not let this agent\'s company speak to Central.')
  if (need.say && p.scope) return stop('중앙에 말하기는 모든 프로젝트를 읽는 회사만 씁니다. 답이 적히는 중앙의 대화를 읽을 수 있어야 하기 때문입니다.', 'Only a company that reads all projects can speak to Central, because the answer is written in Central\'s conversation.')
  if (need.write && !p.write) return stop('사용자가 이 에이전트의 회사에 쓰기를 켜지 않았습니다.', 'The user has not let this agent\'s company write.')
  if (p.scope && need.project && !p.scope.includes(need.project)) return stop('사용자가 이 에이전트의 회사에 고르지 않은 프로젝트입니다.', 'The user has not chosen this project for this agent\'s company.')
  if (p.scope && need.across === 'refuse') return new WorkbenchError(403, t('이 에이전트의 회사는 고른 프로젝트만 읽습니다. project_list로 목록을 보고 프로젝트를 하나씩 읽으세요', 'This agent\'s company reads only chosen projects. See them with project_list and read them one at a time (give project)'))
  return null
}

interface Caller { company: OutsideCompany; agent: OutsideKey; name: string; need?: Need | null; perms?: OutsidePerms; refused?: true; title?: string }
const NAME: Partial<Record<OutsideKey, string>> = { 'claude-desktop': 'Claude', 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity', grok: 'Grok' }
const callers = new WeakMap<FastifyRequest, Caller>()
/** 앱 밖 에이전트의 요청이면 그 회사의 권한 */
export const outsidePerms = (req: FastifyRequest): OutsidePerms | undefined => callers.get(req)?.perms
/** 앱 밖 에이전트의 요청이면 그 회사와, 화면에 보일 에이전트의 이름 */
export function outsideCaller(req: FastifyRequest): { company: OutsideCompany; name: string } | undefined {
  const c = callers.get(req)
  return c && { company: c.company, name: NAME[c.agent] ?? (c.name.replace(/[\p{C}[\]]+/gu, ' ').trim().slice(0, 60) || t('이름 없는 에이전트', 'Unnamed agent')) }
}
/** 이력에 id 대신 적을 제목 */
export const nameOutside = (req: FastifyRequest, title: string): void => { const c = callers.get(req); if (c) c.title = title.slice(0, 200) }

const Projects = z.object({ researches: z.array(z.looseObject({ id: z.string() })) }).loose()
const Hits = z.object({ items: z.array(z.looseObject({ rid: z.string() })), total: z.number() }).loose()

/** 모든 요청에서: 에이전트가 부른 때를 적고(설정의 「연결」), 앱 밖 에이전트의 요청은 권한으로 거르고 이력에 적는다 */
export function watchAgents(app: FastifyInstance, configDir: string): void {
  const pass = (c: Caller): void => {
    const perms = permsOf(configDir, c.company), why = refusal(perms, c.need?.body ? { area: 'app' } : c.need ?? null)
    if (why) { c.refused = true; throw why }
    if (perms) c.perms = perms
  }
  app.addHook('onRequest', async (req) => {
    const head = req.headers[OUTSIDE_HEADER], agent = req.headers['x-rw-agent']
    const called = typeof agent === 'string' && agent
    if (called || head !== undefined) keepFirst(configDir)
    if (called) noteAgentCall(configDir, agent)
    if (head === undefined) return
    const key = outsideKeyOf(String(head)), c: Caller = { company: COMPANY_OF[key], agent: key, name: shownName(String(head)), need: needOf(req.method, req.routeOptions.url ?? '', req.params, req.query) }
    callers.set(req, c)
    pass(c)
    noteAgentCall(configDir, outsideSeen(key))
  })
  app.addHook('preHandler', async (req) => {
    const c = callers.get(req)
    if (!c?.need?.body) return
    c.need = targetOf(req.body)
    pass(c)
  })
  app.addHook('preSerialization', async (req, _reply, body: unknown) => {
    const c = callers.get(req), scope = c?.perms?.scope
    if (!scope || c.need?.across !== 'filter') return body
    const list = Projects.safeParse(body)
    if (list.success) return { ...list.data, researches: list.data.researches.filter((r) => scope.includes(r.id)) }
    const hits = Hits.safeParse(body)
    if (!hits.success) return { error: t('읽지 못했습니다', 'Could not read') } // 모양을 모르면 거르지 못한다: 주지 않는다
    const items = hits.data.items.filter((r) => scope.includes(r.rid))
    return { ...hits.data, items, total: items.length }
  })
  app.addHook('onResponse', async (req, reply) => {
    const c = callers.get(req)
    if (!c) return
    const [tool, id] = String(req.headers[TOOL_HEADER] ?? '').split(';')
    // 통과한 접속 확인은 한 일이 아니다. 적으면 그 뒤에 실패한 도구가 된 것처럼 합쳐진다
    if (req.routeOptions.url === OUTSIDE_CHECK && (!c.refused || !tool)) return
    const { area, project } = c.need ?? {}, write = c.need?.write ?? c.need?.say, what = c.title ?? c.need?.what
    const result = c.refused || reply.statusCode === 403 ? 'refused' as const : reply.statusCode >= 400 ? 'failed' as const : undefined
    noteOutside(configDir, { ...(id && { id: id.slice(0, 60) }), company: c.company, agent: c.agent, ...(c.agent === 'other' && { name: c.name }), ...(tool && { tool: tool.slice(0, 60) }), ...(area && { area }), ...(write && { write }), ...(project && { project }), ...(what && { what }), ...(result && { result }) })
  })
}
