/**
 * 앱 소개의 절 파일 apps/web/src/about/<쪽>/<절>.md (2026-11-27 사용자 결정 "소개를 에이전트가 읽는 정본으로").
 * 화면 · 서버 · MCP · 검사 스크립트가 같은 파일을 읽도록 형식을 여기 한 곳에서 푼다(React · YAML 라이브러리 없이).
 *
 * ---
 * id: edits                        # 주소 #/about/<쪽>/<id> (없으면 쪽 안 순서)
 * title: { ko: 수정 검토, en: Edit review }
 * summary:                         # 한 줄 요약 (필수): 에이전트가 먼저 받는 글
 *   ko: …
 *   en: …
 * code: [apps/web/src/AgentEditsPage.tsx, apps/server/src/agentEdits*.ts]   # 구현 파일 glob (기능 절은 필수)
 * kind: norm                       # 절 종류 (11/27 Fable 안): feature 기능(기본, 파일 · 도구로 찾음) · norm 규범(어느 파일에나 걸림,
 *                                  #   앱 고치기 대화가 처음 파일을 다룰 때 한 번 건넴) · reference 참조(용어 · 기호, 키로 찾음)
 * mcp: [edit_note]                 # 이 기능을 쓰는 MCP 도구
 * figure: ScreenLayoutFigure       # aboutFigures.tsx의 그림 이름 (여럿이면 [A, B])
 * prs: [103, 137]                  # 옛 PR 번호 (새 번호는 about/prs/<번호>.json 조각)
 * was: [principles/status-and-turns]  # 이 절로 합치거나 이름을 바꾼 옛 절 키: 옛 PR 조각 · 절 찾기가 이 절로 풀린다
 * ui · port · ask                  # 피드백 부위 이름 · 이식 안내서 · 확인 전 물음
 * guide: [outside, inside, use]    # 이 절의 본문을 늘 받는 에이전트 갈래 (guide.ts가 지침 글로 조립): outside 앱 밖 개발 ·
 *                                  #   inside 앱 안 개발 · use 앱 사용
 * skill: rw-pr                     # 이 절이 같은 이름 에이전트 스킬의 정본 (kebab-case, summary가 스킬 설명)
 * ---
 * <!-- ko -->
 * - 지금 동작 한 항목 (**굵게**, `코드`, [링크](#/about/agents))
 *   이어지는 줄은 빈 줄 없이 들여 쓴다 (`코드` 안에서는 \ 이스케이프가 듣지 않는다)
 *   - 하위 항목은 두 칸 들여 "- " (지금 동작에만, 한 단계)
 * ### 지킬 것
 * - 고칠 때 깨면 안 되는 것
 * ### 결정
 * - 2026-11-16 내 문단은 제안으로
 * <!-- en -->
 * - 같은 모양의 영어 (### Keep, ### Decisions)
 */
import { frontMatter } from './front-matter.js'

export type AboutInline = string | { b: AboutInline[] } | { code: string } | { a: AboutInline[]; href: string }
export type AboutLine = AboutInline[]

export interface AboutMdBody {
  /** 지금 동작: 항목마다 한 줄 */
  items: AboutLine[]
  /** items[i] 아래 들여 쓴 하위 항목 ("  - "로 시작, 11/27 용어의 위계). items와 길이가 같다 */
  sub: AboutLine[][]
  /** 지킬 것: 고칠 때 깨면 안 되는 것 (있는 절만) */
  keep: AboutLine[]
  /** 결정: 날짜와 무엇을 한 줄씩 (있는 절만) */
  decisions: AboutLine[]
}

/** 절 종류: 기능(파일 · 도구로 찾음) · 규범(어느 파일에나 걸림) · 참조(용어 · 기호) */
export type AboutKind = 'feature' | 'norm' | 'reference'
export const ABOUT_KINDS: readonly AboutKind[] = ['feature', 'norm', 'reference']
const isKind = (s: string): s is AboutKind => ABOUT_KINDS.some((k) => k === s)

/** 지침 갈래: 앱 밖에서 앱을 개발 · 앱 안에서 앱을 개발 · 앱 안에서 앱을 씀 */
export type GuideBranch = 'outside' | 'inside' | 'use'
export const GUIDE_BRANCHES: readonly GuideBranch[] = ['outside', 'inside', 'use']
export const isGuideBranch = (s: string): s is GuideBranch => GUIDE_BRANCHES.some((b) => b === s)
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface AboutMd {
  id?: string
  kind: AboutKind
  /** 이 절의 본문을 늘 받는 지침 갈래 (없으면 빈 목록) */
  guide: GuideBranch[]
  /** 이 절이 정본인 에이전트 스킬 이름 */
  skill?: string
  title: { ko: string; en: string }
  summary?: { ko: string; en: string }
  ask?: { ko: string; en: string }
  ui?: string
  port?: string
  figure: string[]
  code: string[]
  mcp: string[]
  prs: number[]
  was: string[]
  ko: AboutMdBody
  en: AboutMdBody
}

type Val = string | number | Val[] | { [k: string]: Val }

/** 'a' · "a"는 따옴표를 벗긴다 (안에 같은 따옴표가 없을 때만. "a" and "b"는 그대로) */
const unquote = (s: string) => {
  const t = s.trim()
  return /^'[^']*'$/.test(t) || /^"[^"]*"$/.test(t) ? t.slice(1, -1) : t
}
const scalar = (s: string): string => unquote(s)
/** [a, b] · { ko: x, en: y } 한 줄. 값에 쉼표를 쓰지 못한다: 쉼표가 있는 글은 들여 쓴 줄(ko: …)로 쓴다 */
function flow(s: string): Val {
  const t = s.trim()
  const close = t.startsWith('[') ? ']' : '}'
  if (!t.endsWith(close)) throw new Error(`소개 머리말의 괄호가 닫히지 않음: ${t}`)
  const inner = t.slice(1, -1).trim()
  const parts = inner ? inner.split(',').map((x) => x.trim()) : []
  if (close === ']') return parts.map(scalar)
  return Object.fromEntries(parts.map((p) => {
    const i = p.indexOf(':')
    if (i < 1) throw new Error(`소개 머리말 { } 안에 쉼표가 든 값: ${t} (들여 쓴 줄로 쓰세요)`)
    return [p.slice(0, i).trim(), scalar(p.slice(i + 1))]
  }))
}

/** 머리말: 맨 위 key: 값, 값이 없으면 들여 쓴 줄들(- 목록 또는 sub: 값) */
export function aboutYaml(yaml: string): Record<string, Val> {
  const out: Record<string, Val> = {}
  const lines = yaml.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line.trim() || line.trim().startsWith('#')) continue
    const m = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line)
    if (!m) throw new Error(`소개 머리말을 읽지 못함: ${line}`)
    const key = m[1]!
    const v = m[2]!.trim()
    if (v.startsWith('[') || v.startsWith('{')) { out[key] = flow(v); continue }
    if (v) { out[key] = scalar(v); continue }
    const block: string[] = []
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1]!)) block.push(lines[++i]!.trim())
    out[key] = block[0]?.startsWith('- ')
      ? block.map((b) => scalar(b.slice(2)))
      : Object.fromEntries(block.map((b) => { const j = b.indexOf(':'); return [b.slice(0, j).trim(), unquote(b.slice(j + 1))] }))
  }
  return out
}

/** 한 줄 안의 **굵게** · `코드` · [글](주소) */
export function aboutInline(s: string): AboutLine {
  const out: AboutLine = []
  // \` · \* · \[ · \] · \\ 는 그 글자 그대로
  const re = /\\([\\`*[\]])|\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  const text = (t: string) => { if (typeof out[out.length - 1] === 'string') out[out.length - 1] += t; else out.push(t) }
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) text(s.slice(last, m.index))
    if (m[1] !== undefined) text(m[1])
    else if (m[2] !== undefined) out.push({ b: aboutInline(m[2]) })
    else if (m[3] !== undefined) out.push({ code: m[3] })
    else out.push({ a: aboutInline(m[4]!), href: m[5]! })
    last = m.index + m[0].length
  }
  if (last < s.length) text(s.slice(last))
  return out
}

const GROUPS: Record<string, 'keep' | 'decisions'> = { '지킬 것': 'keep', Keep: 'keep', '결정': 'decisions', Decisions: 'decisions' }

function body(text: string): AboutMdBody {
  const b: AboutMdBody = { items: [], sub: [], keep: [], decisions: [] }
  let group: 'items' | 'keep' | 'decisions' = 'items'
  let cur: string | undefined
  let child: string | undefined
  const flushChild = () => { if (child !== undefined) b.sub[b.sub.length - 1]!.push(aboutInline(child)); child = undefined }
  const flush = () => {
    flushChild()
    if (cur === undefined) return
    b[group].push(aboutInline(cur))
    if (group === 'items') b.sub.push([])
    cur = undefined
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) { flush(); continue }
    if (/^<!--\s*ko\s*-->\s*$/.test(line)) { flush(); continue }
    const h = /^###\s+(.+)$/.exec(line)
    if (h) {
      flush()
      const g = GROUPS[h[1]!.trim()]
      if (!g) throw new Error(`소개 절의 모르는 칸: ${h[1]}`)
      group = g
      continue
    }
    if (line.startsWith('- ')) { flush(); cur = line.slice(2).trim(); continue }
    // 하위 항목: 지금 동작의 항목 바로 밑에 두 칸 들여 "- "
    const sub = /^ {2,3}- (.*)$/.exec(line)
    if (sub) {
      if (group !== 'items' || (cur === undefined && child === undefined)) throw new Error(`하위 항목은 지금 동작의 항목 바로 밑에만 씁니다: ${line}`)
      if (cur !== undefined) { b.items.push(aboutInline(cur)); b.sub.push([]); cur = undefined }
      flushChild()
      child = sub[1]!.trim()
      continue
    }
    // 이어지는 줄은 항목 바로 밑에 들여 쓴다. 그 밖의 줄은 말없이 항목이 되지 않게 오류로
    if (/^\s+\S/.test(line) && child !== undefined) { child += ` ${line.trim()}`; continue }
    if (/^\s+\S/.test(line) && cur !== undefined) { cur += ` ${line.trim()}`; continue }
    throw new Error(`소개 절 본문은 "- " 항목과 그 밑에 들여 쓴 줄, "### 칸"만 씁니다: ${line}`)
  }
  flush()
  return b
}

const pair = (v: Val | undefined): { ko: string; en: string } | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? { ko: String(v.ko ?? ''), en: String(v.en ?? '') } : undefined
const list = (v: Val | undefined): Val[] => (Array.isArray(v) ? v : v === undefined || v === '' ? [] : [v])

export function parseAboutMd(text: string): AboutMd {
  const fm = frontMatter(text)
  if (!fm) throw new Error('소개 절 파일에 머리말(---)이 없습니다')
  const y = aboutYaml(fm.yaml)
  const title = pair(y.title)
  if (!title?.ko || !title.en) throw new Error('소개 절 머리말에 title: { ko, en }이 없습니다')
  const halves = fm.body.split(/^<!--\s*en\s*-->\s*$/m)
  if (halves.length !== 2) throw new Error('소개 절 본문에 <!-- en --> 줄이 꼭 하나 있어야 합니다')
  const [ko = '', en = ''] = halves
  const str = (v: Val | undefined) => (v === undefined ? undefined : String(v))
  const kind = str(y.kind) ?? 'feature'
  if (!isKind(kind)) throw new Error(`소개 절 머리말의 kind는 ${ABOUT_KINDS.join(' · ')} 중 하나입니다: ${kind}`)
  const guide: GuideBranch[] = []
  for (const g of list(y.guide).map(String)) {
    if (!isGuideBranch(g)) throw new Error(`소개 절 머리말의 guide는 ${GUIDE_BRANCHES.join(' · ')} 중에서 고릅니다: ${g}`)
    if (!guide.includes(g)) guide.push(g)
  }
  const skill = str(y.skill)
  if (skill !== undefined && !SKILL_NAME.test(skill)) throw new Error(`소개 절 머리말의 skill은 kebab-case 이름입니다: ${skill}`)
  if (skill !== undefined && !pair(y.summary)?.ko) throw new Error(`skill을 적은 절에는 summary가 있어야 합니다 (스킬 설명): ${skill}`)
  return {
    ...(str(y.id) && { id: str(y.id) }),
    kind,
    guide,
    ...(skill !== undefined && { skill }),
    title,
    ...(pair(y.summary) && { summary: pair(y.summary) }),
    ...(pair(y.ask) && { ask: pair(y.ask) }),
    ...(str(y.ui) && { ui: str(y.ui) }),
    ...(str(y.port) && { port: str(y.port) }),
    figure: list(y.figure).map(String),
    code: list(y.code).map(String),
    mcp: list(y.mcp).map(String),
    prs: list(y.prs).map(Number).filter(Boolean),
    was: list(y.was).map(String),
    ko: body(ko),
    en: body(en),
  }
}

/** 한 줄의 글자만 (검색 · 에이전트에게 건네는 글) */
export function aboutLineText(line: AboutLine): string {
  return line.map((x) => (typeof x === 'string' ? x : 'b' in x ? aboutLineText(x.b) : 'code' in x ? x.code : aboutLineText(x.a))).join('')
}

/** 파일 경로가 glob(** · * · ?)에 맞는가 */
export function aboutGlobMatch(glob: string, file: string): boolean {
  const re = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0000').replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '(?:.*/)?').replace(/\u0001/g, '.*')
  return new RegExp(`^${re}$`).test(file)
}
