// 에이전트가 받는 지침 (12/4 D1, 소개 › 에이전트가 받는 지침): 앱 서버가 대화 종류마다 받을 글을 만든다.
// 앱 안 대화는 대화를 열 때 이 글을 프롬프트에 넣고(agentPrompts.ts), 설정 › 에이전트 › 받는 지침과 프로젝트 정보 › 규칙은 같은 글을 보인다(routes/agentGuide.ts).
// 계산은 core guide.ts(inAppGuide · GUIDE_FILES). 여기서는 파일 읽기만: 앱 지침(앱 안: 고정 사본 app-guide/, 앱 밖 개발: 로컬 AGENTS.md · .agents/, 12/9), 사용자 원칙(개인 저장소 rules/), 그 저장소의 AGENTS.md
import fs from 'node:fs'
import path from 'node:path'
import { APP_GUIDE_DIR, frontMatter, GUIDE_FILES, inAppGuide, skillPath, stripFrontMatter, type GuideBranch, type GuideFile, type GuideSkill } from '@rw/core'
import { AGENT_GUIDE_KINDS, type AgentGuideSkills } from '@rw/core/contract/about'
import { readAboutEntries } from './aboutFiles.js'
import { repoSkills, userSkills } from './agentExtras.js'
import { appFile } from './agentPaths.js'
import { commonRulesPath, projectRules } from './agentRules.js'
/** 받는 지침을 보이는 대화 종류: 앱 밖 개발 · 앱 고치기 · 피드백 · 중앙 · 프로젝트 (목록은 API 계약에 하나) */
export const GUIDE_KINDS = AGENT_GUIDE_KINDS
export type GuideKind = (typeof GUIDE_KINDS)[number]
export const isGuideKind = (v: unknown): v is GuideKind => typeof v === 'string' && (GUIDE_KINDS as readonly string[]).includes(v)

/** 대화 종류 → 갈래 (core guide.ts) */
export const BRANCH_OF: Record<GuideKind, GuideBranch> = { outside: 'outside', app: 'inside', feedback: 'inside', central: 'use', project: 'use' }

/** 종류마다 앱이 늘 더하는 정본 파일 (12/4 D2): 피드백 대화는 피드백 처리 규칙(스킬 rw-feedback)을 받는다 */
export const KIND_FILES: Partial<Record<GuideKind, string[]>> = { feedback: [skillPath('rw-feedback')] }

/**
 * 관리자 앱(adminApp.ts outsideApp가 아닌 앱)의 앱 안 대화만 더 받는 파일 (12/12 사용자 「관리자 에이전트만 따라야」, decisions D1 · D2 · D3). 설정 › 관리자 · 개발자에서 끌 수 있다 (devReportOn).
 * 개발 기간 규칙: 앱 문제와 더 나은 방법을 늘 알린다. 개발 기간이 끝나면 그 파일과 이 줄을 지운다
 */
export const ADMIN_FILES: readonly string[] = [`${APP_GUIDE_DIR}/rules/dev-period.md`]

/** 갈래마다 받는 사용자 원칙 (소개 › 에이전트가 받는 지침): 앱을 개발하는 에이전트는 모든 에이전트, 앱을 쓰는 에이전트는 모든 에이전트 · 연구.
 * 「앱 개발」(app-dev.md)은 12/7에 지웠다: 앱 개발 지침의 정본은 앱 저장소의 .agents/다 */
const USER_RULES: Record<GuideBranch, string[]> = { outside: ['all.md'], inside: ['all.md'], use: ['all.md', 'research.md'] }

/** 사용자 원칙 파일들 (머리말을 뺀 본문). 연구 원칙은 MCP rules와 같은 자리(RW_COMMON_RULES가 앞선다). 없거나 빈 파일은 뺀다 */
export function userRules(configDir: string | undefined, branch: GuideBranch): GuideFile[] {
  return USER_RULES[branch].flatMap((name) => {
    const abs = name === 'research.md' ? commonRulesPath(configDir) : configDir ? path.join(configDir, 'personal', 'rules', name) : ''
    if (!abs) return []
    let text: string
    try { text = stripFrontMatter(fs.readFileSync(abs, 'utf8')) } catch { return [] }
    return text.trim() ? [{ file: `rules/${name}`, text }] : []
  })
}

export interface GuideOpts {
  kind: GuideKind
  /** 설정 폴더 (사용자 원칙: personal/rules/) */
  configDir?: string
  /** 지침 정본을 읽을 앱 저장소 · 앱 폴더 (기본: 이 서버의 앱) */
  root?: string
  /** 프로젝트 대화의 저장소 (그 AGENTS.md가 저장소 규칙 층) */
  repo?: string
  /** 개발 기간 보고 규칙을 받나 (devReportOn): 앱 안 대화가 ADMIN_FILES도 받는다. 앱 밖 개발(outside)은 받지 않는다 */
  devReport?: boolean
}

/** 앱 저장소의 정본 파일들 (머리말을 뺀 본문). 없는 파일은 뺀다 */
function appFiles(root: string, files: readonly string[]): GuideFile[] {
  return files.flatMap((file) => {
    try { return [{ file, text: stripFrontMatter(fs.readFileSync(path.join(root, file), 'utf8')) }] } catch { return [] }
  })
}

/** 앱 저장소의 스킬 (<폴더>/skills/<이름>/SKILL.md의 이름 · 설명). 앱 밖 개발은 로컬 .agents/, 앱 안 개발은 고정 사본 app-guide/ (12/9) */
function appSkills(root: string, dir0: string): GuideSkill[] {
  const dir = path.join(root, dir0, 'skills')
  let names: string[]
  try { names = fs.readdirSync(dir).sort() } catch { return [] }
  return names.flatMap((name) => {
    let yaml: string | undefined
    try { yaml = frontMatter(fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8'))?.yaml } catch { return [] }
    const raw = yaml?.match(/^description:[ \t]*(.+)$/m)?.[1]?.trim() ?? ''
    // 따옴표가 틀린 설명 하나가 받는 지침 전체를 막지 않게 (12/7 독립 검토)
    let description = raw
    try { if (raw.startsWith('"')) description = String(JSON.parse(raw)) } catch { /* 그대로 */ }
    return [{ name, description }]
  })
}

/**
 * 그 종류가 받는 지침 글 (inAppGuide): 앱 지침 · 사용자 원칙 · 저장소 규칙(프로젝트 대화만).
 * 앱 밖 개발(outside)은 그 에이전트가 저장소에서 읽는 것(AGENTS.md와 그것이 가리키는 .agents/rules/)을 같은 모양으로 보인다.
 * 앱을 개발하는 갈래만 앱 스킬을 받는다 (12/5: 연구 대화에 rw-feedback이 보였다). 중앙은 저장소가 하나가 아니라 저장소 규칙 층이 없다
 */
/**
 * 앱 안 대화가 개발 기간 보고 규칙(ADMIN_FILES)을 받나: 관리자 앱이고(adminApp.ts outsideApp가 아님) 설정 › 관리자 · 개발자에서 끄지 않았을 때 (12/12, 처음은 켬)
 */
export const devReportOn = (outside: boolean, s: { devReport?: 'off' }): boolean => !outside && s.devReport !== 'off'

export function agentGuide(o: GuideOpts): string {
  const root = o.root ?? appFile('')
  const branch = BRANCH_OF[o.kind]
  const user = userRules(o.configDir, branch)
  const app = appFiles(root, [...GUIDE_FILES[branch], ...(KIND_FILES[o.kind] ?? []), ...(o.devReport && branch !== 'outside' ? ADMIN_FILES : [])])
  const repo = o.kind === 'project' ? (o.repo ? projectRules(o.repo).map((r) => ({ file: r.file, text: r.truncated ? `${r.text}\n\n(잘림)` : r.text })) : []) : undefined
  return inAppGuide({ branch, app, user, ...(repo && { repo }), ...(branch !== 'use' && { skills: appSkills(root, branch === 'outside' ? '.agents' : APP_GUIDE_DIR) }) })
}

/**
 * 그 종류가 받는 스킬 이름 (12/5 할 일 34, 설정 › 에이전트 › 지침 · 스킬 · 훅). 대화에 넣는 목록(agentExtras.ts skillsPluginDir)과 같은 순서:
 * 사용자 스킬이 앞서고, 중앙은 저장소 스킬을 받지 않는다. 앱 저장소의 스킬에는 그것을 보이는 소개 절을 붙인다
 */
export function guideSkills(kind: GuideKind, repo?: string, root = appFile('')): AgentGuideSkills {
  const user = userSkills().map((s) => s.id)
  const dir = kind === 'central' ? undefined : kind === 'project' ? repo : root
  const sections = new Map(kind === 'project' ? [] : readAboutEntries(root).entries.flatMap((e) => (e.md.skill ? [[e.md.skill, e.key] as const] : [])))
  const list = dir ? repoSkills(dir, kind !== 'outside' && dir === root).filter((s) => !user.includes(s.id)) : []
  return { user, repo: list.map((s) => { const section = sections.get(s.id); return { name: s.id, ...(section && { section }) } }) }
}
