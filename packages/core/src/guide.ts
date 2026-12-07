/**
 * 지침 조립기: 앱 소개 절(about-md.ts) 가운데 머리말 `guide:`에 갈래를 적은 절을 모아, 그 갈래의 에이전트가 늘 읽을 지침 글을 만든다.
 * 갈래는 셋이다: outside(앱 밖에서 앱을 개발, 저장소의 AGENTS.md) · inside(앱 안에서 앱을 개발) · use(앱 안에서 앱을 씀).
 * `skill:`을 적은 절은 같은 이름 스킬(SKILL.md)의 정본이다. 사용자 원칙은 사용자 파일의 관리 구역(userBlock · replaceBlock)에, `skill:`을 적은 사용자 원칙 파일은 사용자 스킬(userSkillFile)로 쓴다.
 * 파일을 읽고 쓰는 것은 부르는 쪽(scripts/agent-guide.mjs)이 한다. 여기서는 계산만.
 */
import type { AboutEntry } from './about-guide.js'
import { ABOUT_GROUP_NAMES, type AboutLine, type GuideBranch } from './about-md.js'
import { frontMatter } from './front-matter.js'

export const GUIDE_NOTICE = '<!-- 생성된 파일: pnpm agent:guide가 앱 소개(apps/web/src/about/)에서 만든다. 이 파일을 고치지 말고 정본 절을 고친다. -->'

const HEADINGS: Record<GuideBranch, string> = {
  outside: '# AGENTS.md',
  inside: '# 앱 안에서 앱을 개발하는 에이전트의 지침',
  use: '# 앱을 쓰는 에이전트의 지침',
}

/** 한 줄 → 마크다운. 앱 안 주소(#/about/…)는 앱 밖에서 뜻이 없어 링크는 글만 남기고, 바깥 주소(http · https)만 링크로 둔다 */
export function guideInline(line: AboutLine): string {
  return line.map((x) => {
    if (typeof x === 'string') return x
    if ('b' in x) return `**${guideInline(x.b)}**`
    if ('code' in x) {
      const fence = x.code.includes('`') ? '``' : '`'
      const pad = fence.length > 1 ? ' ' : ''
      return `${fence}${pad}${x.code}${pad}${fence}`
    }
    return /^https?:\/\//.test(x.href) ? `[${guideInline(x.a)}](${x.href})` : guideInline(x.a)
  }).join('')
}

/** 카드 칸 가운데 지침에 넣는 것 (12/7 소개 기준): 지킬 것 앞에 이 차례로. 결정과 같은 이력은 넣지 않는다 */
const GUIDE_CARD_GROUPS = ['purpose', 'intent', 'components', 'done', 'outOfScope', 'stop', 'whenOff'] as const

/** 절 본문(한국어) → 마크다운: 항목 · 하위 항목, 카드의 칸, 그리고 지킬 것. 결정은 넣지 않는다 (지침이 아니라 이력이다) */
export function guideBody(e: AboutEntry, depth = 3): string {
  const b = e.md.ko
  const out = b.items.flatMap((x, i) => [`- ${guideInline(x)}`, ...(b.sub[i] ?? []).map((y) => `  - ${guideInline(y)}`)])
  for (const g of GUIDE_CARD_GROUPS) if (b[g].length) out.push(...(out.length ? [''] : []), `${'#'.repeat(depth)} ${ABOUT_GROUP_NAMES[g].ko}`, '', ...b[g].map((x) => `- ${guideInline(x)}`))
  if (b.keep.length) out.push('', `${'#'.repeat(depth)} 지킬 것`, '', ...b.keep.map((x) => `- ${guideInline(x)}`))
  return out.join('\n')
}

/**
 * 갈래 b가 「더 읽을 것」에서 가리킬 스킬: skill이 있고 guide에 b를 담은 절. guide를 비운 스킬은 앱을 개발하는 갈래(outside · inside)의 것이라
 * 앱을 쓰는 갈래(use)에는 가리키지 않는다 (12/5: 연구 대화에 rw-feedback이 보였다)
 */
const skillsFor = (sections: AboutEntry[], branch: GuideBranch) =>
  sections.filter((e) => e.md.skill && (e.md.guide.length ? e.md.guide.includes(branch) : branch !== 'use'))

/**
 * 받는 지침의 한 층 (12/4 D 설계도 「받는 지침의 세 층」): 종류별 설정(설정 › 에이전트) · 프로젝트별 설정(프로젝트 정보 › 규칙)이
 * 앱 기본값에 더하거나 빼는 소개 절의 키(<쪽>/<절>). 고치는 화면은 아직 없다(STATUS 할 일 27)
 */
export interface GuideLayer {
  add?: string[]; remove?: string[]
  /** 앱이 그 종류에 늘 주는 층 (예: 피드백 대화의 피드백 처리 규칙): 더한 절을 앱 기본값처럼 뒤 층이 빼지 못한다 */
  fixed?: boolean
}

/**
 * 받는 소개 절: 앱 기본값(머리말 guide:에 그 갈래를 적은 절) 위에 layers를 차례로 겹친다(뒤의 층이 앞선다).
 * 앱 기본값은 앱이 그 갈래에 요구하는 것이라 어느 층도 빼지 못한다. 없는 키는 건너뛴다. 소개의 차례를 지킨다
 */
export function guideSections(sections: AboutEntry[], branch: GuideBranch, layers: readonly GuideLayer[] = []): AboutEntry[] {
  const base = new Set(sections.filter((e) => e.md.guide.includes(branch)).map((e) => e.key))
  const pick = new Set(base)
  for (const l of layers) {
    for (const k of l.add ?? []) { pick.add(k); if (l.fixed) base.add(k) }
    for (const k of l.remove ?? []) if (!base.has(k)) pick.delete(k)
  }
  return sections.filter((e) => pick.has(e.key))
}

const moreLines = (sections: AboutEntry[], branch: GuideBranch): string[] => [
  branch === 'use' ? '- 앱 소개의 다른 절: MCP `about`' : '- 고칠 파일의 소개 절: `pnpm agent:about <파일>`',
  ...skillsFor(sections, branch).map((e) => `- 스킬 \`${e.md.skill}\`: ${e.md.summary?.ko ?? ''}`),
]

/** 갈래 하나의 지침 글 (sections는 소개의 차례대로) */
export function assembleGuide(o: { sections: AboutEntry[]; branch: GuideBranch }): string {
  const parts = [GUIDE_NOTICE, HEADINGS[o.branch]]
  for (const e of guideSections(o.sections, o.branch)) parts.push(`## ${e.md.title.ko}\n\n${guideBody(e)}`)
  parts.push(`## 더 읽을 것\n\n${moreLines(o.sections, o.branch).join('\n')}`)
  return `${parts.join('\n\n')}\n`
}

/** 사용자 원칙 · 저장소 규칙 파일 하나 (file = 보이는 이름, text = 머리말을 뺀 본문) */
export interface GuideFile { file: string; text: string }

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

/**
 * 앱 안 대화가 받는 지침 (12/4 D1): 앱이 대화를 열 때 프롬프트에 넣는 글이고, 설정 › 에이전트 › 받는 지침이 같은 글을 보인다.
 * 세 층: 앱 원칙(그 갈래의 소개 절, layers를 겹침) · 사용자 원칙(user) · 저장소 규칙(repo, 프로젝트 대화만. 중앙은 undefined)
 */
export function inAppGuide(o: { sections: AboutEntry[]; branch: GuideBranch; layers?: readonly GuideLayer[]; user: readonly GuideFile[]; repo?: readonly GuideFile[] }): string {
  const app = guideSections(o.sections, o.branch, o.layers)
  const parts = [
    HEADINGS[o.branch],
    '앱이 이 대화를 열 때 넣은 지침이다. 층은 셋이다: 앱 원칙(앱 소개) · 사용자 원칙 · 저장소 규칙. 저장소 규칙은 사용자 원칙에 더하거나 더 엄하게만 정한다. 이 대화에서 사용자가 직접 정한 것이 셋보다 앞선다.',
    '## 앱 원칙 (앱 소개)',
    ...(app.length ? app.map((e) => `### ${e.md.title.ko}\n\n${guideBody(e, 4)}`) : ['(이 앱에는 소개 절 파일이 없다)']),
    '## 사용자 원칙',
    ...(o.user.length ? o.user.map((u) => `### ${u.file}\n\n${demoteHeadings(u.text.trim(), 3)}`) : ['(아직 없다: 설정 › 공통 규칙)']),
  ]
  if (o.repo) parts.push('## 저장소 규칙', ...(o.repo.length ? o.repo.map((r) => `### ${r.file}\n\n${demoteHeadings(dropFileHeading(r.text.trim(), r.file), 3)}`) : ['(이 저장소에는 AGENTS.md가 없다)']))
  parts.push(`## 더 읽을 것\n\n${moreLines(o.sections, o.branch).join('\n')}`)
  return `${parts.join('\n\n')}\n`
}

/** 스킬 절 하나 → SKILL.md (이름 · 설명 머리말, 알림 줄, 제목, 본문과 지킬 것) */
export function skillFile(e: AboutEntry): string {
  if (!e.md.skill) throw new Error(`스킬 절이 아닙니다: ${e.key}`)
  if (!e.md.summary?.ko) throw new Error(`스킬 절에 summary가 없습니다: ${e.key}`)
  // JSON 문자열은 YAML의 큰따옴표 문자열로도 맞다 (설명의 : · # 이 머리말을 깨지 않게)
  return ['---', `name: ${e.md.skill}`, `description: ${JSON.stringify(e.md.summary.ko)}`, '---', GUIDE_NOTICE, '', `# ${e.md.title.ko}`, '', guideBody(e, 2), ''].join('\n')
}

export const USER_SKILL_NOTICE = '<!-- 생성된 파일: pnpm agent:guide --user가 사용자 원칙(설정 폴더 personal/rules/)에서 만든다. 이 파일을 고치지 말고 정본 파일을 고친다. -->'

/**
 * 사용자 원칙 파일 하나 → 사용자 스킬 (~/.claude/skills · ~/.codex/skills).
 * 머리말에 skill(이름)과 summary(한 줄 설명)가 있는 파일만 스킬이 되고, 아니면 null이다.
 */
export function userSkillFile(text: string): { name: string; text: string } | null {
  const fm = frontMatter(text)
  const name = fm?.yaml.match(/^skill:[ \t]*(\S+)[ \t]*$/m)?.[1]
  if (!fm || !name) return null
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw new Error(`스킬 이름은 영어 소문자 · 숫자 · -만 씁니다: ${name}`)
  const summary = fm.yaml.match(/^summary:[ \t]*(.+)$/m)?.[1]?.trim()
  if (!summary) throw new Error(`스킬 ${name}에 summary가 없습니다`)
  return { name, text: ['---', `name: ${name}`, `description: ${JSON.stringify(summary)}`, '---', USER_SKILL_NOTICE, '', fm.body.trim(), ''].join('\n') }
}

export const GUIDE_BLOCK_BEGIN ='<!-- emergence-workbench:guide begin -->'
export const GUIDE_BLOCK_END = '<!-- emergence-workbench:guide end -->'

/** 사용자 파일(~/.claude/CLAUDE.md 등)에 앱이 관리하는 구역 */
export function userBlock(text: string): string {
  if (text.includes(GUIDE_BLOCK_BEGIN) || text.includes(GUIDE_BLOCK_END)) throw new Error('관리 구역 표시 줄은 본문에 쓰지 못합니다')
  return `${GUIDE_BLOCK_BEGIN}\n${text.trim()}\n${GUIDE_BLOCK_END}`
}

/** 있는 관리 구역만 바꾸고, 없으면 빈 줄 하나를 두고 끝에 더한다. 구역 밖의 글은 바꾸지 않고, 두 번 불러도 같다 */
export function replaceBlock(existing: string, block: string): string {
  const begin = existing.indexOf(GUIDE_BLOCK_BEGIN)
  const end = begin < 0 ? -1 : existing.indexOf(GUIDE_BLOCK_END, begin)
  if (begin >= 0 && end >= 0) return existing.slice(0, begin) + block + existing.slice(end + GUIDE_BLOCK_END.length)
  if (!existing) return `${block}\n`
  return `${existing}${existing.endsWith('\n') ? '' : '\n'}\n${block}\n`
}

/**
 * 소개의 절 차례: aboutContent.tsx의 쪽 차례(PARTS)와 쪽 파일(about/<쪽>.tsx)의 sections 차례를 글로 읽는다(화면을 불러오지 않고).
 * 돌려주는 것은 절 키(<쪽>/<절>) 목록이다 (.tsx 절도 들어 있다)
 */
export function aboutOrder(content: string, pages: Record<string, string>): string[] {
  // \x61s = 'as' (the ratchet would count a literal ` as ` here as a type assertion)
  const pageOf = new Map([...content.matchAll(/import \* \x61s (\w+) from '\.\/about\/([\w-]+)'/g)].map((m) => [m[1]!, m[2]!]))
  const parts = /const PARTS = \[([^\]]*)\]/.exec(content)?.[1]?.split(',').map((s) => s.trim()).filter(Boolean) ?? []
  const keys: string[] = []
  for (const v of parts) {
    const page = pageOf.get(v)
    const src = page === undefined ? undefined : pages[page]
    if (src === undefined) continue
    const keyOf = new Map<string, string>([
      ...[...src.matchAll(/import \* \x61s (\w+) from '\.\/([\w-]+\/[\w-]+)'/g)].map((m): [string, string] => [m[1]!, m[2]!]),
      ...[...src.matchAll(/const (\w+) = mdSection\('([^']+)'\)/g)].map((m): [string, string] => [m[1]!, m[2]!]),
    ])
    const list = /sections:\s*\[([^\]]*)\]/.exec(src)?.[1]?.split(',') ?? []
    for (const s of list) {
      const k = keyOf.get(s.trim().replace(/\.ko$/, ''))
      if (k && !keys.includes(k)) keys.push(k)
    }
  }
  return keys
}

/** 절을 소개의 차례로. 차례에 없는 절은 뒤에 키 차례로 */
export function inAboutOrder(entries: AboutEntry[], order: string[]): AboutEntry[] {
  const rank = (e: AboutEntry) => { const i = order.indexOf(e.key); return i < 0 ? order.length : i }
  return [...entries].sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key))
}
