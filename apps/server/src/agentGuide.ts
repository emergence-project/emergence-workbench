// 에이전트가 받는 지침 (12/4 D1, 소개 › 에이전트가 받는 지침): 앱 서버가 대화 종류마다 받을 글을 만든다.
// 앱 안 대화는 대화를 열 때 이 글을 프롬프트에 넣고(agentPrompts.ts), 설정 › 에이전트 › 받는 지침과 프로젝트 정보 › 규칙은 같은 글을 보인다(routes/agentGuide.ts).
// 계산은 core guide.ts(inAppGuide · assembleGuide). 여기서는 파일 읽기만: 소개 절, 사용자 원칙(개인 저장소 rules/), 그 저장소의 AGENTS.md
import fs from 'node:fs'
import path from 'node:path'
import { assembleGuide, inAppGuide, stripFrontMatter, type GuideBranch, type GuideFile, type GuideLayer } from '@rw/core'
import { AGENT_GUIDE_KINDS, type AgentGuideSkills } from '@rw/core/contract/about'
import { readAboutOrdered } from './aboutFiles.js'
import { repoSkills, userSkills } from './agentExtras.js'
import { appFile } from './agentPaths.js'
import { commonRulesPath, projectRules } from './agentRules.js'

/** 받는 지침을 보이는 대화 종류: 앱 밖 개발 · 앱 고치기 · 피드백 · 중앙 · 프로젝트 (목록은 API 계약에 하나) */
export const GUIDE_KINDS = AGENT_GUIDE_KINDS
export type GuideKind = (typeof GUIDE_KINDS)[number]
export const isGuideKind = (v: unknown): v is GuideKind => typeof v === 'string' && (GUIDE_KINDS as readonly string[]).includes(v)

/** 대화 종류 → 갈래 (core guide.ts) */
export const BRANCH_OF: Record<GuideKind, GuideBranch> = { outside: 'outside', app: 'inside', feedback: 'inside', central: 'use', project: 'use' }

/** 종류마다 앱이 늘 더하는 절 (12/4 D2): 피드백 대화는 피드백 처리 규칙을 받는다. fixed 층이라 뒤의 종류 · 프로젝트 층이 빼지 못한다 */
export const KIND_SECTIONS: Partial<Record<GuideKind, string[]>> = { feedback: ['feedback/feedback-rules'] }

/** 갈래마다 받는 사용자 원칙 (소개 › 에이전트가 받는 지침: 앱을 개발하는 에이전트는 모든 에이전트 · 앱 개발, 앱을 쓰는 에이전트는 모든 에이전트 · 연구) */
const USER_RULES: Record<GuideBranch, string[]> = { outside: ['all.md', 'app-dev.md'], inside: ['all.md', 'app-dev.md'], use: ['all.md', 'research.md'] }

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
  /** 소개 절을 읽을 앱 저장소 · 앱 폴더 (기본: 이 서버의 앱) */
  root?: string
  /** 프로젝트 대화의 저장소 (그 AGENTS.md가 저장소 규칙 층) */
  repo?: string
  /** 종류별 · 프로젝트별 층 (아직 고치는 화면이 없어 비어 있다, STATUS 할 일 27) */
  layers?: readonly GuideLayer[]
}

/**
 * 그 종류가 받는 지침 글.
 * - 앱 안 대화(app · feedback · central · project): 프롬프트에 넣는 글 그대로 (inAppGuide). 앱 고치기 대화의 저장소 규칙(AGENTS.md)은
 *   같은 소개 절에서 만든 사본이라 다시 넣지 않는다. 중앙은 저장소가 하나가 아니라 저장소 규칙 층이 없다
 * - 앱 밖 개발(outside): 저장소 AGENTS.md(같은 조립)와 사용자 파일 구역(~/.claude/CLAUDE.md · ~/.codex/AGENTS.md)에 쓰는 사용자 원칙
 */
export function agentGuide(o: GuideOpts): string {
  const about = readAboutOrdered(o.root ?? appFile(''))
  const branch = BRANCH_OF[o.kind]
  const user = userRules(o.configDir, branch)
  if (branch === 'outside') {
    const head = about.found ? assembleGuide({ sections: about.entries, branch }) : '(이 앱에는 소개 절 파일이 없다)\n'
    return `${head}\n# 사용자 원칙 (사용자 파일 ~/.claude/CLAUDE.md · ~/.codex/AGENTS.md의 구역)\n\n${user.length ? user.map((u) => `## ${u.file}\n\n${u.text.trim()}`).join('\n\n') : '(아직 없다: 설정 › 공통 규칙)'}\n`
  }
  const repo = o.kind === 'project' ? (o.repo ? projectRules(o.repo).map((r) => ({ file: r.file, text: r.truncated ? `${r.text}\n\n(잘림)` : r.text })) : []) : undefined
  const layers = [...(KIND_SECTIONS[o.kind] ? [{ add: KIND_SECTIONS[o.kind], fixed: true }] : []), ...(o.layers ?? [])]
  return inAppGuide({ sections: about.entries, branch, user, ...(repo && { repo }), ...(layers.length && { layers }) })
}

/**
 * 그 종류가 받는 스킬 이름 (12/5 할 일 34, 설정 › 에이전트 › 지침 · 스킬 · 훅). 대화에 넣는 목록(agentExtras.ts skillsPluginDir)과 같은 순서:
 * 사용자 스킬이 앞서고, 중앙은 저장소 스킬을 받지 않는다. 앱 저장소의 스킬에는 정본인 소개 절을 붙인다
 */
export function guideSkills(kind: GuideKind, repo?: string, root = appFile('')): AgentGuideSkills {
  const user = userSkills().map((s) => s.id)
  const dir = kind === 'central' ? undefined : kind === 'project' ? repo : root
  const sections = new Map(kind === 'project' ? [] : readAboutOrdered(root).entries.flatMap((e) => (e.md.skill ? [[e.md.skill, e.key] as const] : [])))
  const list = dir ? repoSkills(dir).filter((s) => !user.includes(s.id)) : []
  return { user, repo: list.map((s) => { const section = sections.get(s.id); return { name: s.id, ...(section && { section }) } }) }
}
