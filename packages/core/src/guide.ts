/**
 * 지침 조립기: 앱 소개 절(about-md.ts) 가운데 머리말 `guide:`에 갈래를 적은 절을 모아, 그 갈래의 에이전트가 늘 읽을 지침 글을 만든다.
 * 갈래는 셋이다: outside(앱 밖에서 앱을 개발, 저장소의 AGENTS.md) · inside(앱 안에서 앱을 개발) · use(앱 안에서 앱을 씀).
 * `skill:`을 적은 절은 같은 이름 스킬(SKILL.md)의 정본이다. 사용자 원칙은 사용자 파일의 관리 구역(userBlock · replaceBlock)에, `skill:`을 적은 사용자 원칙 파일은 사용자 스킬(userSkillFile)로 쓴다.
 * 파일을 읽고 쓰는 것은 부르는 쪽(scripts/agent-guide.mjs)이 한다. 여기서는 계산만.
 */
import type { AboutEntry } from './about-guide.js'
import type { AboutLine, GuideBranch } from './about-md.js'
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

/** 절 본문(한국어) → 마크다운: 항목 · 하위 항목, 그리고 지킬 것. 결정은 넣지 않는다 (지침이 아니라 이력이다) */
export function guideBody(e: AboutEntry, depth = 3): string {
  const b = e.md.ko
  const out = b.items.flatMap((x, i) => [`- ${guideInline(x)}`, ...(b.sub[i] ?? []).map((y) => `  - ${guideInline(y)}`)])
  if (b.keep.length) out.push('', `${'#'.repeat(depth)} 지킬 것`, '', ...b.keep.map((x) => `- ${guideInline(x)}`))
  return out.join('\n')
}

/** 갈래 b가 「더 읽을 것」에서 가리킬 스킬: skill이 있고, guide가 비었거나 b를 담은 절 */
const skillsFor = (sections: AboutEntry[], branch: GuideBranch) =>
  sections.filter((e) => e.md.skill && (!e.md.guide.length || e.md.guide.includes(branch)))

/** 갈래 하나의 지침 글 (sections는 소개의 차례대로) */
export function assembleGuide(o: { sections: AboutEntry[]; branch: GuideBranch }): string {
  const parts = [GUIDE_NOTICE, HEADINGS[o.branch]]
  for (const e of o.sections.filter((x) => x.md.guide.includes(o.branch))) parts.push(`## ${e.md.title.ko}\n\n${guideBody(e)}`)
  const more = ['- 고칠 파일의 소개 절: `pnpm agent:about <파일>`', ...skillsFor(o.sections, o.branch).map((e) => `- 스킬 \`${e.md.skill}\`: ${e.md.summary?.ko ?? ''}`)]
  parts.push(`## 더 읽을 것\n\n${more.join('\n')}`)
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
