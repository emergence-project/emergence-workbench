// 에이전트가 받는 지침 (12/4 D1, 소개 › 에이전트가 받는 지침): 앱 서버가 대화 종류마다 받을 글을 만든다.
// 앱 안 대화는 대화를 열 때 이 글을 프롬프트에 넣고(agentPrompts.ts), 설정 › 에이전트 › 받는 지침과 프로젝트 정보 › 규칙과 운영은 같은 글을 보인다(routes/agentGuide.ts).
// 계산은 core guide.ts(inAppGuide · GUIDE_FILES). 여기서는 파일 읽기만: 앱 지침(AGENTS.md · .agents/), 사용자 원칙(개인 저장소 rules/), 그 저장소의 AGENTS.md
import fs from 'node:fs'
import path from 'node:path'
import { frontMatter, GUIDE_FILES, inAppGuide, MY_GUIDE_FILES, myGuideOf, RESEARCH_FILES, skillPath, stripFrontMatter, type GuideBranch, type GuideFile, type GuideSkill, type MyGuideId } from '@rw/core'
import { AGENT_GUIDE_KINDS } from '@rw/core/contract/about'
import type { ChatRow } from '@rw/core/contract/agentChats'
import { chatForms, formsText } from './agentForms.js'
import { appFile } from './agentPaths.js'
import { commonRulesPath, projectRules } from './agentRules.js'
import { codexReadsRules } from './codexCli.js'
import { pickGuide } from './myGuides.js'
/** 받는 지침을 보이는 대화 종류: 앱 밖 개발 · 앱 고치기 · 피드백 · 중앙 · 프로젝트 (목록은 API 계약에 하나) */
export const GUIDE_KINDS = AGENT_GUIDE_KINDS
export type GuideKind = (typeof GUIDE_KINDS)[number]

/** 대화 종류 → 갈래 (core guide.ts) */
export const BRANCH_OF: Record<GuideKind, GuideBranch> = { outside: 'outside', app: 'inside', feedback: 'inside', central: 'use', project: 'use', library: 'use' }

/** 종류마다 앱이 늘 더하는 정본 파일 (12/4 D2): 피드백 대화는 피드백 처리 규칙(스킬 rw-feedback)을 받는다 */
export const KIND_FILES: Partial<Record<GuideKind, string[]>> = { feedback: [skillPath('rw-feedback')] }

/**
 * 관리자 앱(adminApp.ts outsideApp가 아닌 앱)의 앱 안 대화만 더 받는 파일 (12/12 사용자 「관리자 에이전트만 따라야」, decisions D1). 설정 › 관리자 · 개발자에서 끌 수 있다 (devReportOn).
 * 개발 기간 규칙: 앱 문제와 더 나은 방법을 늘 알린다. 개발 기간이 끝나면 그 파일과 이 줄을 지운다
 */
export const ADMIN_FILES: readonly string[] = ['.agents/rules/dev-period.md']

/** 사용자 원칙 (머리말을 뺀 본문): 앱을 쓰는 에이전트만 설정 › 공통 규칙의 글(개인 저장소의 rules/research.md)을 받는다. MCP rules와 같은 자리(RW_COMMON_RULES가 앞선다). 없거나 빈 파일은 뺀다.
 * 「모든 에이전트」(all.md)는 읽지 않는다 (명세 133 PR 6b): 그 줄은 모두 AGENTS.md의 「Working principles」에 있다. 「앱 개발」(app-dev.md)은 12/7에 지웠다 */
export function userRules(configDir: string | undefined, branch: GuideBranch): GuideFile[] {
  const abs = branch === 'use' ? commonRulesPath(configDir) : ''
  if (!abs) return []
  let text: string
  try { text = stripFrontMatter(fs.readFileSync(abs, 'utf8')) } catch { return [] }
  return text.trim() ? [{ file: 'rules/research.md', text }] : []
}

/** AGENTS.md의 「Working principles」 절만 (명세 133 PR 6b). 중앙 대화가 받는다: 앱을 개발하는 대화는 AGENTS.md를 통째로 받고, 연구 대화는 연구 지침에 같은 원칙이 있다 (명세 136) */
export function workingPrinciples(root: string): GuideFile[] {
  let text: string
  try { text = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8') } catch { return [] }
  const m = /^## Working principles[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(text)
  return m?.[1]?.trim() ? [{ file: 'AGENTS.md', text: `# Working principles\n\n${m[1].trim()}` }] : []
}

export interface GuideOpts {
  kind: GuideKind
  /** 설정 폴더 (사용자 원칙: personal/rules/research.md) */
  configDir?: string
  /** 지침 정본을 읽을 앱 저장소 · 앱 폴더 (기본: 이 서버의 앱) */
  root?: string
  /** 프로젝트 대화의 저장소 (그 AGENTS.md가 저장소 규칙 층) */
  repo?: string
  /** 개발 기간 보고 규칙을 받나 (devReportOn): 앱 안 대화가 ADMIN_FILES도 받는다. 앱 밖 개발(outside)은 받지 않는다 */
  devReport?: boolean
  /** 그 대화의 에이전트 (없으면 Claude). Codex는 작업 폴더의 AGENTS.md와 .agents/skills를 스스로 읽어, 그 글을 넣지 않는다 (명세 133 C6) */
  agent?: ChatRow['agent']
}

/** 앱 저장소의 정본 파일들 (머리말을 뺀 본문). 없는 파일은 뺀다 */
function appFiles(root: string, files: readonly string[]): GuideFile[] {
  return files.flatMap((file) => {
    try { return [{ file, text: stripFrontMatter(fs.readFileSync(path.join(root, file), 'utf8')) }] } catch { return [] }
  })
}

/** 사용자가 바꿀 수 있는 글의, 앱에 든 원래 글 (명세 157). 대화가 받는 꼴 그대로다. 없으면 빈 글 */
export function appGuideText(id: MyGuideId, root = appFile('')): string {
  if (id === 'forms') return formsText(root)
  return (id === 'working-principles' ? workingPrinciples(root) : appFiles(root, [MY_GUIDE_FILES[id]]))[0]?.text ?? ''
}

/** 앱의 글을 사용자가 바꾼 글로 (앱을 쓰는 대화만). 바꿀 수 없는 글은 그대로 */
const withMine = (configDir: string | undefined, files: GuideFile[], library: boolean): GuideFile[] => files.map((f) => {
  const id = myGuideOf(f.file, library)
  return id ? { ...f, text: pickGuide(configDir, id, f.text).text } : f
})

/** 앱 저장소의 스킬 (.agents/skills/<이름>/SKILL.md의 이름 · 설명) */
function appSkills(root: string): GuideSkill[] {
  const dir = path.join(root, '.agents', 'skills')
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
  return inAppGuide(guideParts(o))
}

/** 위 글의 재료: 층마다의 파일 (앱 문서 › 에이전트 지침의 환경 화면이 같은 재료로 받는 파일을 보인다, agentEnvironments.ts) */
export function guideParts(o: GuideOpts): Parameters<typeof inAppGuide>[0] {
  const root = o.root ?? appFile('')
  const branch = BRANCH_OF[o.kind]
  const user = userRules(o.configDir, branch)
  // 앱을 고치는 Codex: 앱 밖과 같이 작업 폴더의 AGENTS.md와 그것이 가리키는 규칙 · 스킬을 스스로 읽는다. 앱이 넣는 글(피드백 규칙 · 개발 기간 규칙)만 준다
  const reads = o.agent === 'codex' && branch === 'inside'
  const research = o.kind === 'project' || o.kind === 'library'
  const files = [...(o.kind === 'central' ? workingPrinciples(root) : []), ...appFiles(root, [...(reads ? [] : research ? RESEARCH_FILES : GUIDE_FILES[branch]), ...(KIND_FILES[o.kind] ?? []), ...(o.devReport && branch !== 'outside' ? ADMIN_FILES : [])])]
  // 사용자가 바꾼 글은 앱을 쓰는 대화만 받는다 (명세 157)
  const app = branch === 'use' ? withMine(o.configDir, files, o.kind === 'library') : files
  const ownRules = o.agent === 'codex' && research && !!o.repo && codexReadsRules(o.repo)
  const repo = research ? (o.repo ? projectRules(o.repo).filter((r) => !ownRules || r.file !== 'AGENTS.md').map((r) => ({ file: r.file, text: r.truncated ? `${r.text}\n\n(잘림)` : r.text })) : []) : undefined
  const own = { ...(reads && { app: GUIDE_FILES[branch] }), ...(ownRules && { repo: ['AGENTS.md'] }) }
  // 앱 밖 에이전트는 앱이 글을 넣지 못한다: 양식을 저장소에서 읽는다
  const forms = branch === 'outside' ? undefined : chatForms(root, branch === 'use' ? o.configDir : undefined)
  return { branch, app, user, ...(repo && { repo }), ...(forms && { forms }), ...(branch !== 'use' && !reads && { skills: appSkills(root) }), ...((reads || ownRules) && { own }) }
}
