/**
 * 받는 지침 (12/7 지침 정본 .agents/): 앱 안 대화가 받는 글을 정본 파일들(AGENTS.md · .agents/rules/ · .agents/skills/)로 엮는다.
 * 갈래는 셋이다: outside(앱 밖에서 앱을 개발) · inside(앱 안에서 앱을 개발) · use(앱 안에서 앱을 씀).
 * 파일을 읽는 것은 부르는 쪽(서버 agentGuide.ts)이 한다. 여기서는 목록과 계산만.
 */
import type { GuideBranch } from './about-md.js'
import { FORMS_DIR } from './forms.js'

/** 앱을 개발하는 에이전트가 받는 규칙. 앱 밖과 앱 안이 같다 (명세 133: 앱 안의 고정 사본을 없앴다) */
const DEV_FILES = ['AGENTS.md', '.agents/rules/working.md', '.agents/rules/development.md', '.agents/rules/management.md'] as const

/** 갈래마다 받는 앱 지침 파일 (앱 저장소 기준 경로, 이 차례로). 앱을 쓰는 갈래는 기본 원칙만 받는다. 다만 연구 대화는 아래 RESEARCH_FILES */
export const GUIDE_FILES: Record<GuideBranch, readonly string[]> = { outside: DEV_FILES, inside: DEV_FILES, use: ['.agents/rules/working.md'] }

/** 프로젝트 · 라이브러리 대화가 기본 원칙 대신 받는 파일 (명세 136): 모든 연구에 맞는 최소한만 */
export const RESEARCH_FILES: readonly string[] = ['.agents/rules/research-use.md']

/**
 * 사용자가 자기 글로 바꿀 수 있는 앱의 글과 그 정본의 자리 (명세 157). 이 목록에 없는 글은 바꾸지 못한다.
 * 프로젝트(research)와 라이브러리(library)의 내 글은 따로다. 기본 글은 한 정본을 함께 쓴다 (12/29 사용자).
 * 앱을 쓰는 갈래(use)의 대화만 내 글을 받는다. 앱을 개발하는 대화는 늘 앱의 글을 받는다
 */
export const MY_GUIDE_IDS = ['working-principles', 'core-principles', 'research', 'library', 'forms'] as const
export type MyGuideId = (typeof MY_GUIDE_IDS)[number]
export const MY_GUIDE_FILES: Record<MyGuideId, string> = { 'working-principles': 'AGENTS.md', 'core-principles': '.agents/rules/working.md', research: '.agents/rules/research-use.md', library: '.agents/rules/research-use.md', forms: FORMS_DIR }
/** 그 글을 바꿀 때의 이름. 같은 정본을 받는 프로젝트와 라이브러리는 받는 대화로 가른다 */
export const myGuideOf = (file: string, library: boolean): MyGuideId | undefined => MY_GUIDE_IDS.find((x) => MY_GUIDE_FILES[x] === file && x !== (library ? 'research' : 'library'))

/** 그 글의 이름: 화면의 줄과 제안 카드가 함께 쓴다 */
export const MY_GUIDE_NAMES: Record<MyGuideId, { ko: string; en: string }> = {
  'working-principles': { ko: '작업 원칙', en: 'Working principles' }, 'core-principles': { ko: '기본 원칙', en: 'Core principles' },
  research: { ko: '프로젝트 대화 지침', en: 'Project conversation guide' }, library: { ko: '라이브러리 대화 지침', en: 'Library conversation guide' }, forms: { ko: '양식', en: 'Forms' },
}
/** 에이전트가 카드로 제안할 때 파일 경로 대신 쓰는 이름 (app:research). 대화는 자기가 받는 글만 제안한다 (명세 157 PR 3) */
export const myGuideFile = (id: MyGuideId): string => `app:${id}`
export const myGuideOfFile = (file: string): MyGuideId | undefined => MY_GUIDE_IDS.find((id) => myGuideFile(id) === file)
export const MY_GUIDE_ASKS = { central: ['working-principles', 'core-principles', 'forms'], project: ['research', 'forms'], library: ['library', 'forms'] } as const satisfies Record<string, readonly MyGuideId[]>

/** 스킬 파일 (앱 저장소 기준) */
export const skillPath = (name: string): string => `.agents/skills/${name}/SKILL.md`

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
 * 세 층: 앱 지침(app, 정본 파일) · 사용자 원칙(user) · 저장소 규칙(repo, 프로젝트 대화만. 중앙은 undefined). 끝에 받는 스킬을 적는다.
 * forms = 답과 물음의 양식(.agents/forms/, 모든 앱 안 대화): 층과 따로, 저장소 규칙 뒤에 둔다 (명세 133 C36)
 * own = 에이전트가 작업 폴더에서 스스로 읽는 글(Codex): 글을 두 번 주지 않고 이름만 적는다 (명세 133 C6)
 */
export function inAppGuide(o: { branch: GuideBranch; app: readonly GuideFile[]; user: readonly GuideFile[]; repo?: readonly GuideFile[]; forms?: GuideFile; skills?: readonly GuideSkill[]; own?: { app?: readonly string[]; repo?: readonly string[] } }): string {
  const self = (files: readonly string[] | undefined) => (files?.length ? [`작업 폴더에서 스스로 읽는 글이라 여기에 넣지 않았다: ${files.map((f) => `\`${f}\``).join(' · ')}. 아직 읽지 않은 것은 일을 시작하기 전에 읽고 따른다.`] : [])
  const ownApp = self(o.own?.app), ownRepo = self(o.own?.repo)
  const parts = [
    HEADINGS[o.branch],
    `앱이 이 대화를 열 때 넣은 지침이다. 층은 셋이다: 앱 지침(.agents/) · 사용자 원칙 · 저장소 규칙. 저장소 규칙은 사용자 원칙에 더하거나 더 엄하게만 정한다. 이 대화에서 사용자가 직접 정한 것이 셋보다 앞선다.`,
    '## 앱 지침',
    ...ownApp, ...(o.app.length || ownApp.length ? layer(o.app) : ['(이 앱에는 지침 파일이 없다)']),
    '## 사용자 원칙',
    // 설정 › 공통 규칙은 앱을 쓰는 에이전트만 받는다. 앱을 개발하는 에이전트의 원칙은 앱 지침(AGENTS.md)에 모두 있다
    ...(o.user.length ? o.user.map((u) => `### ${u.file}\n\n${demoteHeadings(u.text.trim(), 3)}`) : [o.branch === 'use' ? '(아직 없다: 설정 › 공통 규칙)' : '(없다: 앱을 개발하는 에이전트의 원칙은 앱 지침에 모두 있다)']),
  ]
  if (o.repo) parts.push('## 저장소 규칙', ...ownRepo, ...(o.repo.length || ownRepo.length ? layer(o.repo) : ['(이 저장소에는 AGENTS.md가 없다)']))
  if (o.forms) parts.push(`## 양식\n\n${layerFile(o.forms)}`)
  const more = [
    // 앱을 쓰는 대화는 도구 안내(MCP)에서 `about`을 이미 받는다
    ...(o.branch === 'use' ? [] : ['- 고칠 파일의 소개 절: `pnpm agent:about <파일>`']),
    ...(o.skills ?? []).map((s) => `- 스킬 \`${s.name}\`: ${s.description}`),
  ]
  if (more.length) parts.push(`## 더 읽을 것\n\n${more.join('\n')}`)
  return `${parts.join('\n\n')}\n`
}
