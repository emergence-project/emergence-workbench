/**
 * 에이전트가 환경마다 실제로 받는 것 (명세 133 PR 3, 앱 문서 › 에이전트 지침). 읽기만 한다.
 * 글은 대화를 열 때 쓰는 함수(briefLines · appBriefLines · centralBriefLines · guideParts)를 그대로 불러 만든다: 화면용 사본을 두지 않는다.
 * 대화를 여는 곳(agentChatsRun.ts · agentCentral.ts)과 같은 값을 넘기는지는 agentEnvironments.test.ts가 진짜 대화가 받은 글과 견준다.
 */
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import YAML from 'yaml'
import { convKindOf, estimateTokens, FORMS_DIR, FORMS_INDEX, frontMatter, inAppGuide, LIBRARY_RID, myGuideOf, stripFrontMatter, type AgentSettings, type GuideFile } from '@rw/core'
import { APP_RID, CENTRAL_RID, type ChatScope, type ChatWrite, type NewChatBody } from '@rw/core/contract/agentChats'
import { AGENT_ENVS, type AgentEnv, type AgentEnvironment, type AgentHook, type BriefWhen, type EnvFile, type GuideDoc, type GuideDocs } from '@rw/core/contract/agentEnvironments'
import { readAboutEntries } from './aboutFiles.js'
import { projectTools } from './agentCache.js'
import { repoSkills, skillsIn, userSkills } from './agentExtras.js'
import type { fieldTools } from './agentFieldTools.js'
import { formDocs, formsText } from './agentForms.js'
import { ADMIN_FILES, appGuideText, guideParts } from './agentGuide.js'
import { noteToolsOff } from './agentNoteTools.js'
import { appFile } from './agentPaths.js'
import { appBriefLines, briefLines, withGuide } from './agentPrompts.js'
import { startOf } from './agentStartTrust.js'
import { briefText, type BriefLine } from './briefLines.js'
import { centralBriefLines } from './centralBrief.js'
import { wallBrief, type ChatFolders } from './envFolders.js'
import { t } from './i18n.js'
import { createMcpServer } from './mcp.js'
import type { McpOptions } from './mcpOptions.js'
import { pickGuide } from './myGuides.js'
import { registeredTools } from './mcpResearchWrites.js'

const exec = promisify(execFile)

export interface EnvOpts {
  configDir?: string
  /** 도는 앱의 폴더 (앱 안 대화가 받는 지침) */
  root?: string
  /** 앱 밖 에이전트의 작업 폴더. 앱 저장소가 아니면 root를 본다 */
  work?: string
  devReport?: boolean
  lang?: 'ko' | 'en'
  /** 단체방이 켜져 있나 */
  room?: boolean
  settings?: AgentSettings
  /** 이 컴퓨터가 격리를 띄울 수 있나 (agentIsolation.ts sandboxReady): 중앙 · 프로젝트 대화 */
  boxed: boolean
  /** 앱 고치기 대화를 격리에 넣나 (appBox.ts) */
  appBoxed: boolean
  /** 프로젝트 환경: 무엇을 연 대화인가 */
  project?: { id: string; title: string; repo: string }
  /** 그 프로젝트가 쓰는 특정 유형 도구 (agentFieldTools.ts fieldTools) */
  fieldTools?: ReturnType<typeof fieldTools> & { proposals?: boolean }
  /** 앱 고치기 대화의 브랜치. 대화마다 다르다 */
  branch?: string
  agent?: NewChatBody['agent']
  /** 그 환경의 새 대화가 읽는 폴더 (명세 138, routes/envFolders.ts envFoldersOf). 벽이 서지 않으면 없다 */
  folders?: (c: { rid: string; scope: ChatScope }) => ChatFolders | undefined
}

/** 브랜치 이름은 대화를 열 때 정해진다 */
const SOME_BRANCH = 'claude/app-…'
/** 등록한 프로젝트도 라이브러리도 없는 앱에서 프로젝트의 이름 자리 */
const NONE = '…'

type InApp = Exclude<AgentEnv, 'outside'>
export interface Received { system: string; first?: string; /** 그 대화가 고칠 수 있나 */ write: ChatWrite; lines: BriefLine[]; files: { layer: 'app' | 'user' | 'repo' | 'forms'; file: GuideFile }[]; situations: BriefWhen[] }

const whens = (all: readonly BriefLine[]): BriefWhen[] => [...new Set(all.flatMap((l) => l.when ?? []))]

/** 그 환경의 새 대화가 받는 글. 사용자가 권한을 따로 고르지 않은 대화다 (설정 › 대화 기본 설정을 따른다) */
export function received(env: InApp, o: EnvOpts): Received {
  const research = env === 'project' || env === 'library'
  const rid = env === 'app' ? APP_RID : env === 'central' ? CENTRAL_RID : env === 'library' ? LIBRARY_RID : o.project?.id ?? NONE
  const parts = guideParts({ kind: env, configDir: o.configDir, devReport: o.devReport, agent: o.agent, ...(o.root && { root: o.root }), ...(research && o.project && { repo: o.project.repo }) })
  const guided = { guide: inAppGuide(parts), lang: o.lang }
  const start = startOf({ rid, text: '', ...(o.agent && { agent: o.agent }) }, convKindOf({ rid }), o.settings)
  const mode = start.mode === 'plan' && o.agent && o.agent !== 'claude-code' ? 'ask' : start.mode ?? 'edit'
  const files = [...parts.app.map((file) => ({ layer: 'app' as const, file })), ...parts.user.map((file) => ({ layer: 'user' as const, file })), ...(parts.repo ?? []).map((file) => ({ layer: 'repo' as const, file })), ...(parts.forms ? [{ layer: 'forms' as const, file: parts.forms }] : [])]
  const claude = !o.agent || o.agent === 'claude-code', scope: ChatScope = { kind: env === 'app' ? 'app' : env === 'central' ? 'all' : 'project' }
  const f = claude && (env === 'app' ? o.appBoxed : o.boxed) ? o.folders?.({ rid, scope }) : undefined, reads = f && { folders: wallBrief(env === 'app', start.write === 'read', f) }
  if (env === 'app') {
    const base = { ...reads, branch: o.branch ?? SOME_BRANCH, boxed: o.appBoxed && claude, write: start.write ?? 'notes', mode, agent: o.agent, ...guided }
    const all = appBriefLines(base)
    return { system: withGuide(all, guided.guide), write: base.write, lines: all, files, situations: [...whens(appBriefLines({ ...base, feedback: true, parent: true, mode: 'plan' })), 'title'] }
  }
  const base = { ...reads, rid, title: env === 'central' ? t('중앙', 'Central') : o.project?.title ?? NONE, scope, write: start.write ?? 'notes', mode, others: [], agent: o.agent, boxed: o.boxed, ...(research && o.project && projectTools(o.project.repo, '')), ...guided }
  const all = briefLines(base)
  const system = withGuide(all, guided.guide)
  if (research) return { system, write: base.write, lines: all, files, situations: [...whens(briefLines({ ...base, parent: true, mode: 'plan', others: [{ title: '-', claims: ['-'] }] })), 'title'] }
  const first = centralBriefLines(o.boxed, o.room)
  return { system, write: base.write, first: briefText(first), lines: [...all.map((l) => ({ ...l, group: 'common' as const })), ...first], files, situations: ['memo', 'kids'] }
}

/** 글의 제목: 머리말 title → 첫 제목(#) → 파일 이름. 화면에 글의 이름을 따로 적지 않는다 (명세 133 C20) */
export function docTitle(raw: string, file: string): { ko: string; en: string } {
  const yaml = frontMatter(raw)?.yaml ?? ''
  const both = /^title:[ \t]*\{[ \t]*ko:[ \t]*([^,}]+),[ \t]*en:[ \t]*([^}]+)\}/m.exec(yaml)
  const plain = (s: string) => s.trim().replace(/^(['"])(.*)\1$/, '$2')
  if (both) return { ko: plain(both[1]!), en: plain(both[2]!) }
  const one = /^title:[ \t]*([^\s{].*)$/m.exec(yaml)?.[1] ?? /^#[ \t]+(.+?)[ \t]*$/m.exec(stripFrontMatter(raw))?.[1] ?? path.posix.basename(file)
  return { ko: plain(one), en: plain(one) }
}

/** 짝인 소개 절이 없는 글의 한 줄 설명: 그 글의 머리말 summary: { ko, en } */
function docSummary(raw: string): { ko: string; en: string } | null {
  const m = /^summary:[ \t]*\{[ \t]*ko:[ \t]*(.+?),[ \t]*en:[ \t]*(.+?)[ \t]*\}[ \t]*$/m.exec(frontMatter(raw)?.yaml ?? '')
  return m && { ko: m[1]!, en: m[2]! }
}

const readText = (root: string, file: string): string | undefined => { try { return fs.readFileSync(path.join(root, file), 'utf8') } catch { return undefined } }

/** origin/main의 글과 다른 파일들. git이 없거나 main을 받은 적이 없으면 빈 목록 */
export async function changedOnMain(root: string, files: readonly string[]): Promise<Set<string>> {
  if (!files.length) return new Set()
  let out: string
  try { out = (await exec('git', ['-C', root, 'ls-tree', '-z', 'origin/main', '--', ...files], { timeout: 10_000 })).stdout } catch { return new Set() }
  const main = new Map(out.split('\0').flatMap((l) => { const m = /^\d+ blob ([0-9a-f]+)\t(.+)$/s.exec(l); return m ? [[m[2]!, m[1]!] as const] : [] }))
  // main에서 지운 파일도 바뀐 것이다. 하나도 없으면 이 폴더가 저장소의 맨 위가 아니다
  if (!main.size) return new Set()
  return new Set(files.filter((f) => {
    try {
      const b = fs.readFileSync(path.join(root, f))
      return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex') !== main.get(f)
    } catch { return false }
  }))
}

const HOOKS: Record<InApp, AgentHook[]> = { central: [], project: ['anchor'], library: ['anchor'], app: ['anchor', 'about', 'allowed'] }
/** 그 환경의 대화에 여는 앱 MCP (routes/agentChats.ts mcpFor와 같은 값) */
const MCP: Record<AgentEnv, McpOptions> = { central: { central: true }, project: { chat: 'env' }, library: { chat: 'env' }, app: { appChat: 'env', chat: 'env' }, outside: { outside: true } }
const toolsOf = (env: AgentEnv, room?: boolean, research?: McpOptions): string[] =>
  registeredTools(createMcpServer({ baseUrl: 'http://127.0.0.1:9', account: '', groupRoom: room, ...MCP[env], ...research })).filter((x) => x.on).map((x) => x.name)

/** 앱 밖 에이전트의 글이 있는 폴더 */
const workRoot = (o: EnvOpts): string => (o.work && fs.existsSync(path.join(o.work, '.agents', 'rules')) ? o.work : o.root ?? appFile(''))
const skillFile = (id: string) => `.agents/skills/${id}/SKILL.md`
/** 앱 저장소에서 일하는 에이전트가 받는 저장소 스킬 (agentExtras.ts repoSkills) */
const appRepoSkills = (root: string) => { const s = repoSkills(root); return s.length ? s : skillsIn(path.join(root, '.agents', 'skills')) } // 묶은 앱에는 .claude 링크가 없다
const skillView = ({ name, description }: { name: string; description: string }) => ({ name, description })

/** 환경 하나 */
export async function agentEnvironment(id: AgentEnv, o: EnvOpts): Promise<AgentEnvironment> {
  const root = o.root ?? appFile('')
  if (id === 'outside') {
    const at = workRoot(o)
    const skills = appRepoSkills(at)
    const forms = formsText(at)
    const files = guideParts({ kind: 'outside', root: at }).app.map(({ file }): EnvFile => ({ path: file, title: docTitle(readText(at, file) ?? '', file).ko, layer: 'app', text: null, changed: false }))
    return { id, project: null, files: [...files, ...(!forms ? [] : [{ path: FORMS_DIR, title: docTitle(forms, FORMS_DIR).ko, layer: 'forms' as const, text: null, changed: false }]), ...skills.map((s): EnvFile => ({ path: skillFile(s.id), title: s.id, layer: 'skill', text: null, changed: false }))], lines: [], texts: [], chars: null, tokens: null, situations: [], skills: { user: [], repo: skills.map(skillView) }, hooks: null, tools: toolsOf(id, o.room), boxed: null }
  }
  const got = received(id, o), research = id === 'project' || id === 'library'
  const user = userSkills()
  const mine = new Set(user.map((s) => s.id.toLowerCase()))
  const repo = (id === 'app' ? appRepoSkills(root) : research && o.project ? repoSkills(o.project.repo) : []).filter((s) => !mine.has(s.id.toLowerCase()))
  // 양식은 글 여러 장을 이은 것이다: 늘 받는 장 가운데 하나라도 바뀌면 바뀐 것이다
  const sources = (f: Received['files'][number]) => (f.layer === 'forms' ? alwaysForms(root) : f.layer === 'app' ? [f.file.file] : [])
  const changed = await changedOnMain(root, got.files.flatMap(sources))
  /** 사용자가 바꾼 적이 있는 앱의 글 (명세 157). 앱 개발 대화는 받지 않는다 */
  const mineOf = (f: Received['files'][number]) => {
    const my = id !== 'app' && (f.layer === 'app' || f.layer === 'forms') ? myGuideOf(f.file.file, id === 'library') : undefined
    return my && pickGuide(o.configDir, my, appGuideText(my, root)).state
  }
  const files = got.files.map((f): EnvFile => { const mine = mineOf(f); return {
    path: f.file.file, title: docTitle((f.layer === 'app' ? readText(root, f.file.file) : undefined) ?? f.file.text, f.file.file).ko,
    layer: ADMIN_FILES.includes(f.file.file) ? 'admin' : f.layer, text: f.file.text, changed: mine?.using !== 'mine' && sources(f).some((x) => changed.has(x)), ...(mine && { mine }),
  } })
  const texts = [{ at: 'system' as const, text: got.system }, ...(got.first === undefined ? [] : [{ at: 'first' as const, text: got.first }])]
  const whole = texts.map((x) => x.text).join('')
  return {
    id, project: research && o.project ? { id: o.project.id, title: o.project.title } : null,
    files: [...files, ...(id === 'app' ? repo.map((s): EnvFile => ({ path: skillFile(s.id), title: s.id, layer: 'skill', text: null, changed: false })) : [])],
    lines: got.lines.map(({ group, text }) => ({ group, text })), texts, chars: [...whole].length, tokens: estimateTokens(whole),
    situations: got.situations, skills: { user: user.map(skillView), repo: repo.map(skillView) }, hooks: HOOKS[id],
    tools: toolsOf(id, o.room, research ? { library: id === 'library', ...noteToolsOff({ rid: id === 'library' ? LIBRARY_RID : o.project?.id ?? NONE, write: got.write, scope: { kind: 'project' } }), ...o.fieldTools } : undefined), boxed: id === 'app' ? o.appBoxed : o.boxed,
  }
}

/** 지침을 다루는 법 넷: 앱 소개의 폴더에 있지만 이 탭에 보인다 (명세 133 방법 3) */
export const GUIDE_ABOUT = ['agents/agent-guides', 'agents/central-rules', 'rules/registry', 'rules/review'] as const
const DESIGN = 'apps/web/src/about/principles/design-principles.md'

const mdIn = (root: string, dir: string): string[] => { try { return fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.md')).sort().map((f) => `${dir}/${f}`) } catch { return [] } }

const alwaysForms = (root: string): string[] => formDocs(root).filter((f) => f.always).map((f) => f.path)
const receivedFiles = (p: ReturnType<typeof guideParts>, root: string): string[] => [...p.app.map((f) => f.file), ...(p.forms ? alwaysForms(root) : [])]

/** 양식 묶음의 영어 이름: 차례를 적은 글의 머리말 groups: { 한국어 이름: English } */
function formGroups(root: string): (ko: string) => { ko: string; en: string } {
  let y: unknown
  try { y = YAML.parse(frontMatter(readText(root, FORMS_INDEX) ?? '')?.yaml ?? '') } catch { y = null }
  const groups: unknown = y && typeof y === 'object' ? Reflect.get(y, 'groups') : undefined
  return (ko) => { const en: unknown = groups && typeof groups === 'object' ? Reflect.get(groups, ko) : undefined; return { ko, en: typeof en === 'string' ? en : ko } }
}

/** 첫 화면의 상자들. 제목 · 설명은 글과 그 짝인 소개 절에서 읽는다. devReport = 개발 기간 규칙을 지금 받나 (devReportOn): 「누가 받나」가 스위치를 따른다 */
export function guideDocs(root = appFile(''), devReport = true): GuideDocs {
  const { entries } = readAboutEntries(root)
  const bySkill = new Map(entries.flatMap((e) => (e.md.skill ? [[e.md.skill, e] as const] : [])))
  const bySource = new Map(entries.flatMap((e) => (e.md.source ? [[e.md.source, e] as const] : [])))
  const receivedBy = AGENT_ENVS.map((id) => [id, new Set(receivedFiles(guideParts({ kind: id, root, devReport }), root))] as const)
  const envsOf = (file: string) => receivedBy.flatMap(([id, files]) => (files.has(file) ? [id] : []))
  const doc = (file: string, about?: (typeof entries)[number]): GuideDoc[] => {
    const raw = readText(root, file)
    if (raw === undefined) return []
    return [{ path: file, title: docTitle(raw, file), summary: about?.md.summary ?? docSummary(raw), envs: envsOf(file), about: about?.key ?? null }]
  }
  const groupOf = formGroups(root)
  const byKey = new Map(entries.map((e) => [e.key, e]))
  const aboutDoc = (key: string, file = `docs/about/${key}.md`): GuideDoc[] => { const e = byKey.get(key); return e ? doc(file, e) : [] }
  return {
    agents: doc('AGENTS.md')[0] ?? null,
    forms: formDocs(root).flatMap((f) => doc(f.path).map((d) => ({ ...d, ...(f.group && { group: groupOf(f.group) }) }))),
    rules: mdIn(root, '.agents/rules').flatMap((f) => doc(f, bySource.get(f))),
    skills: appRepoSkills(root).map((s) => {
      const about = bySkill.get(s.id)
      return { path: skillFile(s.id), title: { ko: s.id, en: s.id }, summary: { ko: s.description, en: about?.md.summary?.en ?? s.description }, envs: ['app', 'outside'], about: about?.key ?? null }
    }),
    design: aboutDoc('principles/design-principles', DESIGN)[0] ?? null,
    manage: mdIn(root, '.agents/reference').flatMap((f) => doc(f)),
    about: GUIDE_ABOUT.flatMap((k) => aboutDoc(k)),
  }
}
