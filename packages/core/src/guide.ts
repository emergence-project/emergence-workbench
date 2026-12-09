/**
 * 받는 지침 (12/7 지침 정본 .agents/): 앱 안 대화가 받는 글을 정본 파일들(AGENTS.md · .agents/rules/ · .agents/skills/)로 엮는다.
 * 갈래는 셋이다: outside(앱 밖에서 앱을 개발) · inside(앱 안에서 앱을 개발) · use(앱 안에서 앱을 씀).
 * 파일을 읽는 것은 부르는 쪽(서버 agentGuide.ts)이 한다. 여기서는 목록과 계산만.
 */
import type { GuideBranch } from './about-md.js'

/** 갈래마다 받는 앱 지침 파일 (앱 저장소 기준 경로, 이 차례로). 앱을 쓰는 갈래는 기본 원칙만 받는다 */
/**
 * 앱 안 대화가 받는 지침의 고정 사본 (12/9 사용자 결정 「떼어 두기」): 로컬 개발 지침(AGENTS.md · .agents/)을 다듬는 동안 앱 안 에이전트는 이 사본을 받는다.
 * 앱 밖 개발(outside)은 그 에이전트가 저장소에서 읽는 로컬 지침을 그대로 보인다. 안정되면 다시 하나로 합친다
 */
export const APP_GUIDE_DIR = 'app-guide'

export const GUIDE_FILES: Record<GuideBranch, readonly string[]> = {
  outside: ['AGENTS.md', '.agents/rules/working.md', '.agents/rules/development.md', '.agents/rules/management.md'],
  inside: ['app-guide/AGENTS.md', 'app-guide/rules/working.md', 'app-guide/rules/development.md', 'app-guide/rules/management.md'],
  use: ['app-guide/rules/working.md'],
}

/** 앱 안 대화가 받는 스킬 파일 (앱 저장소 기준, 고정 사본) */
export const skillPath = (name: string): string => `${APP_GUIDE_DIR}/skills/${name}/SKILL.md`

/** 정본 파일 하나 (file = 보이는 이름, text = 머리말을 뺀 본문) */
export interface GuideFile { file: string; text: string }

/** 스킬 하나: 이름과 한 줄 설명 (SKILL.md 머리말) */
export interface GuideSkill { name: string; description: string }

/** 파일 이름과 같은 첫 제목(# AGENTS.md)을 뺀다: 층 제목 ### AGENTS.md와 겹친다. 앞의 주석 줄은 둔다 */
export function dropFileHeading(text: string, file: string): string {
  const m = /^((?:\s*<!--[\s\S]*?-->)*\s*)# +([^\n]+?)[ \t]*(?:\n|$)/.exec(text)
  return m && m[2] === file ? `${m[1]}${text.slice(m[0].length)}`.trim() : text
}

/** 마크다운 제목을 by 단계 내린다 (코드 블록 안은 그대로). 층 제목 아래에 넣으려고 */
export function demoteHeadings(text: string, by: number): string {
  let fence = false
  return text.split('\n').map((l) => {
    if (/^\s{0,3}(```|~~~)/.test(l)) fence = !fence
    // 여섯 단계를 넘으면 제목이 아니게 되므로 여섯에서 멈춘다
    const m = fence ? null : /^(#{1,6}) /.exec(l)
    return m ? `${'#'.repeat(Math.min(6, m[1]!.length + by))}${l.slice(m[1]!.length)}` : l
  }).join('\n')
}

const HEADINGS: Record<GuideBranch, string> = {
  outside: '# 앱 밖에서 앱을 개발하는 에이전트의 지침',
  inside: '# 앱 안에서 앱을 개발하는 에이전트의 지침',
  use: '# 앱을 쓰는 에이전트의 지침',
}

/** 층의 파일 하나: 첫 제목(# …)을 층 제목으로 올린다 (### 기본 원칙 (.agents/rules/working.md)). 제목이 파일 이름이거나 없으면 ### 파일 */
function layerFile(f: GuideFile): string {
  const text = dropFileHeading(f.text.trim(), f.file)
  const m = /^# +([^\n]+?)[ \t]*(?:\n|$)/.exec(text)
  const head = m ? `${m[1]} (${f.file})` : f.file
  return `### ${head}\n\n${demoteHeadings(m ? text.slice(m[0].length).trim() : text, 3)}`
}
const layer = (files: readonly GuideFile[]) => files.map(layerFile)

/**
 * 앱 안 대화가 받는 지침 (12/4 D1): 앱이 대화를 열 때 프롬프트에 넣는 글이고, 설정 › 에이전트 › 받는 지침이 같은 글을 보인다.
 * 세 층: 앱 지침(app, 정본 파일) · 사용자 원칙(user) · 저장소 규칙(repo, 프로젝트 대화만. 중앙은 undefined). 끝에 받는 스킬을 적는다
 */
export function inAppGuide(o: { branch: GuideBranch; app: readonly GuideFile[]; user: readonly GuideFile[]; repo?: readonly GuideFile[]; skills?: readonly GuideSkill[] }): string {
  const parts = [
    HEADINGS[o.branch],
    `앱이 이 대화를 열 때 넣은 지침이다. 층은 셋이다: 앱 지침(${o.branch === 'outside' ? '.agents/' : `${APP_GUIDE_DIR}/`}) · 사용자 원칙 · 저장소 규칙. 저장소 규칙은 사용자 원칙에 더하거나 더 엄하게만 정한다. 이 대화에서 사용자가 직접 정한 것이 셋보다 앞선다.`,
    '## 앱 지침',
    ...(o.app.length ? layer(o.app) : ['(이 앱에는 지침 파일이 없다)']),
    '## 사용자 원칙',
    ...(o.user.length ? o.user.map((u) => `### ${u.file}\n\n${demoteHeadings(u.text.trim(), 3)}`) : ['(아직 없다: 설정 › 공통 규칙)']),
  ]
  if (o.repo) parts.push('## 저장소 규칙', ...(o.repo.length ? layer(o.repo) : ['(이 저장소에는 AGENTS.md가 없다)']))
  const more = [
    o.branch === 'use' ? '- 앱 소개의 다른 절: MCP `about`' : '- 고칠 파일의 소개 절: `pnpm agent:about <파일>`',
    ...(o.skills ?? []).map((s) => `- 스킬 \`${s.name}\`: ${s.description}`),
  ]
  parts.push(`## 더 읽을 것\n\n${more.join('\n')}`)
  return `${parts.join('\n\n')}\n`
}
