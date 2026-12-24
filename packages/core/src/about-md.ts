/**
 * 앱 소개의 절 파일 docs/about/<쪽>/<절>.md (2026-11-27 사용자 결정 "소개를 에이전트가 읽는 정본으로", 12/12 명세 26 PR 4에서 docs/로 옮김).
 * 소개 › 원칙(apps/web/src/about/principles/)은 보호 경로라 그 자리에 둔다(명세 26 정한 것 3). 두 자리는 아래 ABOUT_MD_DIRS.
 * 화면 · 서버 · MCP · 검사 스크립트가 같은 파일을 읽도록 형식을 여기 한 곳에서 푼다(React · YAML 라이브러리 없이).
 *
 * ---
 * id: edits                        # 주소 #/about/<쪽>/<id> (없으면 쪽 안 순서)
 * title: { ko: 수정 검토, en: Edit review }   # 영어가 없으면 title: 수정 검토
 * summary:                         # 한 줄 요약 (필수): 에이전트가 먼저 받는 글. 영어가 없으면 summary: … 한 줄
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
 * skill: rw-pr                     # 이 절이 보이는 에이전트 스킬 (kebab-case)
 * source: .agents/skills/rw-pr/SKILL.md  # 한국어 본문의 정본 파일 (12/7 지침 정본 .agents/): 읽는 쪽이 aboutWithSource로
 *                                  #   그 파일의 본문을 <!-- ko --> 앞에 넣는다. 파일 머리말의 description은 summary.ko가 된다
 * card: feature                    # 카드 (12/7 소개 기준): definition 정의 · feature 기능 · extension 확장. 없으면 옛 절
 * tier: core                       # 단계: core 본체 · default 기본 확장 · optional 선택 확장 (카드는 필수)
 * status: active                   # 기능 카드의 상태: active 진행 · done 완료 · stopped 중단
 * goal: { ko: …, en: … }           # 기능 카드의 목표 한 문장 (정의 카드의 기능 표에 보인다)
 * definition: project/flow-def     # 기능 카드가 속한 정의 · 확장 카드 "<쪽>/<절>"
 * component: 노트 화면             # 기능 카드가 속한 구성요소 (정의 카드의 「구성요소」 목록의 이름)
 * attaches: [project/project-def]  # 확장 카드가 붙는 본체 정의 카드들 (본체 카드의 「붙는 확장」을 여기서 거꾸로 모은다)
 * unmoved: true                    # 옮기기 전: 머리말만 카드이고 본문은 옛 절 (본문 칸 검사를 건너뛴다)
 * intent: confirmed                # 사용자가 의도를 확정했다 (12/7). 없으면 에이전트가 쓴 초안으로 보인다
 * ---
 * <!-- ko -->
 * - 지금 동작 한 항목 (**굵게**, `코드`, [링크](#/about/agents))
 *   이어지는 줄은 빈 줄 없이 들여 쓴다 (`코드` 안에서는 \ 이스케이프가 듣지 않는다)
 *   - 하위 항목은 두 칸 들여 "- " (지금 동작에만, 한 단계)
 * ### 지킬 것
 * - 고칠 때 깨면 안 되는 것
 * ### 결정
 * - **내 문단은 제안으로 남긴다.** (2026-11-16)
 *   - 까닭: …
 *   - 다시 볼 때: …
 *   - 출처: …
 *   결정 줄의 꼴은 아래 ABOUT_DECISION_STRICT_FROM 설명을 본다 (12/12 할 일 17)
 * (카드만) ### 목적 · ### 의도 · ### 완료 조건(옛 이름 종결 조건) · ### 범위 밖 · ### 중단 조건 · ### 구성요소 · ### 끄면 달라지는 것
 * <!-- en -->
 * (<!-- en -->부터는 없어도 된다. 없으면 영어 자리에 한국어 글이 들어가고 untranslated가 된다, 명세 133)
 * - 같은 모양의 영어 (결정 아래 줄은 Why · Revisit when · Source · Replaces; ### Keep, ### Decisions, ### Purpose, ### Intent, ### Done condition (formerly Done when), ### Out of scope, ### Stop when, ### Components, ### When off)
 */
import { frontMatter } from './front-matter.js'

/** 절 파일 폴더(저장소 기준, 그 아래 <쪽>/<절>.md). docs/about가 정본(명세 26 PR 4), apps/web/src/about은 원칙 쪽만 (prs/는 절이 아니다) */
export const ABOUT_MD_DIRS: readonly string[] = ['docs/about', 'apps/web/src/about']

export type AboutInline = string | { b: AboutInline[] } | { code: string } | { a: AboutInline[]; href: string }
export type AboutLine = AboutInline[]

/**
 * 결정 아래 줄의 칸 (할 일 17, 12/12): 까닭 · 다시 볼 때 · 출처 · 바꾼 것, 이 차례로 한 번씩. 바꾼 것은 옛 결정을 바꾼 결정에만 둔다.
 * 꼴: 첫 줄 `- **결정 문장** (YYYY-MM-DD)`, 그 밑에 두 칸 들여 `- 까닭: …`. 영어는 Why · Revisit when · Source · Replaces
 */
export type AboutDecisionField = 'why' | 'revisit' | 'source' | 'replaces'
export const ABOUT_DECISION_FIELDS: readonly AboutDecisionField[] = ['why', 'revisit', 'source', 'replaces']
export const ABOUT_DECISION_FIELD_NAMES: Record<AboutDecisionField, { ko: string; en: string }> = {
  why: { ko: '까닭', en: 'Why' }, revisit: { ko: '다시 볼 때', en: 'Revisit when' }, source: { ko: '출처', en: 'Source' }, replaces: { ko: '바꾼 것', en: 'Replaces' },
}
/** 결정 아래 줄 하나 */
export interface AboutDecisionNote { field: AboutDecisionField; text: AboutLine }
/** 반드시 갖출 칸: 이 날부터 적은 결정만 (아래 STRICT_FROM) */
const DECISION_REQUIRED: readonly AboutDecisionField[] = ['why', 'revisit', 'source']
/**
 * 이 날부터 적은 결정은 ko · en 모두 새 꼴로 쓰고 까닭 · 다시 볼 때 · 출처를 갖춘다. 그런 결정이 있는 절은 결정을 10개까지 둔다.
 * 옛 결정은 있던 까닭 · 출처만 칸으로 나눴고 빈 칸은 비워 둔다 (12/12 사용자 결정 「새 결정부터」, 12/8 사용자 결정 「절마다 결정 10개까지」)
 */
export const ABOUT_DECISION_STRICT_FROM = '2026-12-12'
export const ABOUT_DECISION_MAX = 10

export interface AboutMdBody {
  /** 지금 동작: 항목마다 한 줄 */
  items: AboutLine[]
  /** items[i] 아래 들여 쓴 하위 항목 ("  - "로 시작, 11/27 용어의 위계). items와 길이가 같다 */
  sub: AboutLine[][]
  /** 지킬 것: 고칠 때 깨면 안 되는 것 (있는 절만) */
  keep: AboutLine[]
  /** 결정: 첫 줄 하나씩 (있는 절만). 새 꼴은 굵은 결정 문장과 끝의 (YYYY-MM-DD), 옛 꼴은 날짜로 시작 (aboutDecisionParts) */
  decisions: AboutLine[]
  /** decisions[i] 아래 줄 (까닭 · 다시 볼 때 · 출처 · 바꾼 것). decisions와 길이가 같다 */
  decisionNotes: AboutDecisionNote[][]
  /** 카드의 칸 (12/7 소개 기준, 카드만): 목적 · 의도 · 완료 조건 · 범위 밖 · 중단 조건 · 구성요소(정의) · 끄면 달라지는 것(확장) */
  purpose: AboutLine[]
  intent: AboutLine[]
  done: AboutLine[]
  outOfScope: AboutLine[]
  stop: AboutLine[]
  components: AboutLine[]
  whenOff: AboutLine[]
}

/** 카드 (12/7 소개 기준): 정의 · 기능 · 확장 */
export type AboutCard = 'definition' | 'feature' | 'extension'
export const ABOUT_CARDS: readonly AboutCard[] = ['definition', 'feature', 'extension']
/** 단계: 본체 · 기본 확장 · 선택 확장 (ext/core-and-extensions) */
export type AboutTier = 'core' | 'default' | 'optional'
export const ABOUT_TIERS: readonly AboutTier[] = ['core', 'default', 'optional']
/** 기능 카드의 상태: 진행 · 완료 · 중단 */
export type AboutStatus = 'active' | 'done' | 'stopped'
export const ABOUT_STATUSES: readonly AboutStatus[] = ['active', 'done', 'stopped']
const oneOf = <T extends string>(xs: readonly T[], s: string): s is T => xs.some((x) => x === s)

/** 카드 본문의 칸 이름 (정의 카드 · 기능 카드 · 확장 카드마다 꼭 있어야 하는 칸) */
type CardGroup = 'purpose' | 'intent' | 'done' | 'outOfScope' | 'stop' | 'components' | 'whenOff' | 'keep' | 'decisions'
const CARD_GROUPS: readonly CardGroup[] = ['purpose', 'intent', 'done', 'outOfScope', 'stop', 'components', 'whenOff']
const REQUIRED: Record<AboutCard, readonly CardGroup[]> = {
  definition: ['purpose', 'intent', 'components', 'keep', 'decisions'],
  feature: ['purpose', 'intent', 'done', 'outOfScope', 'stop', 'keep', 'decisions'],
  extension: ['purpose', 'whenOff'],
}
/** 있어도 되는 칸 (12/7 검토: 확장 수준의 지킬 것 · 결정, 예: 새 설치에서는 꺼짐) */
const OPTIONAL: Record<AboutCard, readonly CardGroup[]> = { definition: [], feature: [], extension: ['keep', 'decisions'] }
/** 칸의 한국어 이름 (오류 글) */
export const ABOUT_GROUP_NAMES: Record<CardGroup, { ko: string; en: string }> = {
  purpose: { ko: '목적', en: 'Purpose' }, intent: { ko: '의도', en: 'Intent' }, done: { ko: '완료 조건', en: 'Done condition' },
  outOfScope: { ko: '범위 밖', en: 'Out of scope' }, stop: { ko: '중단 조건', en: 'Stop when' }, components: { ko: '구성요소', en: 'Components' },
  whenOff: { ko: '끄면 달라지는 것', en: 'When off' }, keep: { ko: '지킬 것', en: 'Keep' }, decisions: { ko: '결정', en: 'Decisions' },
}

/** 전에 쓴 칸 이름: 지금 글의 제목을 그대로 두고 화면은 지금 이름으로 보인다 (명세 133 PR 6c) */
const OLD_GROUP_NAMES: Record<string, CardGroup> = { '종결 조건': 'done', 'Done when': 'done' }

/** 절 종류: 기능(파일 · 도구로 찾음) · 규범(어느 파일에나 걸림) · 참조(용어 · 기호) */
export type AboutKind = 'feature' | 'norm' | 'reference'
export const ABOUT_KINDS: readonly AboutKind[] = ['feature', 'norm', 'reference']
const isKind = (s: string): s is AboutKind => ABOUT_KINDS.some((k) => k === s)

/** 지침 갈래: 앱 밖에서 앱을 개발 · 앱 안에서 앱을 개발 · 앱 안에서 앱을 씀 */
export type GuideBranch = 'outside' | 'inside' | 'use'
const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface AboutMd {
  id?: string
  kind: AboutKind
  /** 영어 글이 다 있지 않다: 없는 자리(제목 · 요약 · 본문)에는 한국어 글이 들어 있다. 영어 화면이 「번역 전」을 보인다 (명세 133) */
  untranslated?: boolean
  /** 이 절이 보이는 에이전트 스킬 이름 */
  skill?: string
  /** 한국어 본문의 정본 파일 (저장소 기준 경로, 예: .agents/rules/working.md) */
  source?: string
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
  /** 카드 (없으면 옛 절) */
  card?: AboutCard
  tier?: AboutTier
  status?: AboutStatus
  goal?: { ko: string; en: string }
  definition?: string
  component?: string
  /** 확장 카드가 붙는 본체 정의 카드 "<쪽>/<절>" (없으면 빈 목록) */
  attaches: string[]
  /** 옮기기 전: 머리말만 카드이고 본문은 옛 절 */
  unmoved: boolean
  /** 사용자가 의도를 확정했나 (12/7, 머리말 intent: confirmed). 아니면 의도는 에이전트의 초안 */
  intentConfirmed: boolean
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

const GROUPS: Record<string, CardGroup> = Object.fromEntries(
  [...Object.entries(ABOUT_GROUP_NAMES).flatMap(([g, n]) => [[n.ko, g], [n.en, g]]), ...Object.entries(OLD_GROUP_NAMES)],
) as Record<string, CardGroup>

/** 결정 아래 줄 "까닭: …" (ko · en 이름 모두 읽는다) */
function decisionNote(s: string): AboutDecisionNote {
  const m = /^([^:]+):\s*(\S.*)$/.exec(s)
  const field = m && ABOUT_DECISION_FIELDS.find((f) => ABOUT_DECISION_FIELD_NAMES[f].ko === m[1] || ABOUT_DECISION_FIELD_NAMES[f].en === m[1])
  if (!m || !field) throw new Error(`결정 아래 줄은 ${ABOUT_DECISION_FIELDS.map((f) => ABOUT_DECISION_FIELD_NAMES[f].ko).join(' · ')}(영어 ${ABOUT_DECISION_FIELDS.map((f) => ABOUT_DECISION_FIELD_NAMES[f].en).join(' · ')}) 가운데 하나와 「: 」로 시작합니다: ${s}`)
  return { field, text: aboutInline(m[2]!) }
}

function body(text: string): AboutMdBody {
  const b: AboutMdBody = { items: [], sub: [], keep: [], decisions: [], decisionNotes: [], purpose: [], intent: [], done: [], outOfScope: [], stop: [], components: [], whenOff: [] }
  let group: 'items' | CardGroup = 'items'
  let cur: string | undefined
  let child: string | undefined
  const flushChild = () => {
    if (child === undefined) return
    if (group === 'decisions') b.decisionNotes[b.decisionNotes.length - 1]!.push(decisionNote(child))
    else b.sub[b.sub.length - 1]!.push(aboutInline(child))
    child = undefined
  }
  const flush = () => {
    flushChild()
    if (cur === undefined) return
    b[group].push(aboutInline(cur))
    if (group === 'items') b.sub.push([])
    if (group === 'decisions') b.decisionNotes.push([])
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
    // 하위 항목: 지금 동작의 항목 바로 밑에 두 칸 들여 "- ". 결정 밑에는 까닭 · 다시 볼 때 · 출처 · 바꾼 것 줄 (12/12)
    const sub = /^ {2,3}- (.*)$/.exec(line)
    if (sub) {
      if ((group !== 'items' && group !== 'decisions') || (cur === undefined && child === undefined)) throw new Error(`하위 항목은 지금 동작의 항목이나 결정 바로 밑에만 씁니다: ${line}`)
      if (cur !== undefined) flush()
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
/** 제목 · 요약: 한국어만 적은 한 줄도 받고, 영어가 비면 한국어를 넣는다 */
const koFirst = (v: Val | undefined): { ko: string; en: string; noEn: boolean } | undefined => {
  const p = typeof v === 'string' && v ? { ko: v, en: '' } : pair(v)
  return p && { ko: p.ko, en: p.en || p.ko, noEn: !p.en }
}
const list = (v: Val | undefined): Val[] => (Array.isArray(v) ? v : v === undefined || v === '' ? [] : [v])

/** 정본이 영어인 글인가: 에이전트에게는 번역이 아니라 정본을 준다 (about-guide.ts aboutText) */
export const isEnglishSource = (file: string | undefined): boolean => !!file?.startsWith('.agents/rules/')

/**
 * 머리말 source:가 가리키는 정본 파일(.agents/…)의 본문을 한국어 본문 맨 앞에 넣은 절 글 (12/7 지침 정본 .agents/).
 * 규칙(.agents/rules/)의 정본은 영어라 영어 본문에 넣고, 한국어 쪽은 절 파일에 적은 번역이다 (결정 D2, 명세 133).
 * 정본 파일의 첫 제목(# …)은 빼고, 머리말의 description은 summary.ko로 넣는다. read는 저장소 기준 경로 → 글(없으면 undefined).
 * 절 파일을 읽는 쪽(화면 md.tsx · 서버 aboutFiles.ts · 검사 스크립트)이 parseAboutMd 앞에 부른다. source가 없으면 그대로
 */
export function aboutWithSource(text: string, read: (file: string) => string | undefined): string {
  const fm = frontMatter(text)
  const file = fm?.yaml.match(/^source:[ \t]*(\S+)[ \t]*$/m)?.[1]
  if (!fm || !file) return text
  const src = read(file)
  if (src === undefined) throw new Error(`소개 절의 source 파일이 없습니다: ${file}`)
  const sfm = frontMatter(src)
  const raw = sfm?.yaml.match(/^description:[ \t]*(.+)$/m)?.[1]?.trim()
  const desc = raw?.startsWith('"') ? String(JSON.parse(raw)) : raw
  // 절 본문은 「- 」 항목뿐이다: 정본의 작은 제목(## …)은 굵은 항목으로 바꾼다
  const body = (sfm ? sfm.body : src).replace(/^\s*# [^\n]*\n/, '').replace(/^## +(.+?)[ \t]*$/gm, '- **$1**').trim()
  let yaml = fm.yaml
  if (desc !== undefined) {
    if (/^summary:\n {2}ko:/m.test(yaml)) throw new Error(`source 파일에 description이 있으면 summary.ko를 쓰지 않습니다: ${file}`)
    yaml = yaml.replace(/^summary:[ \t]*$/m, `summary:\n  ko: ${desc}`)
  }
  if (isEnglishSource(file)) {
    if (!/^<!--\s*en\s*-->[ \t]*$/m.test(fm.body)) throw new Error(`영어 정본을 보이는 절에는 <!-- en --> 줄이 있어야 합니다: ${file}`)
    return `---${fm.eol}${yaml}${fm.eol}---${fm.eol}${fm.body.replace(/^<!--\s*en\s*-->[ \t]*$/m, () => `<!-- en -->\n${body}\n`)}`
  }
  const rest = fm.body.replace(/^\s*<!--\s*ko\s*-->[ \t]*\n/, '')
  return `---${fm.eol}${yaml}${fm.eol}---${fm.eol}<!-- ko -->\n${body}\n\n${rest}`
}

export function parseAboutMd(text: string): AboutMd {
  const fm = frontMatter(text)
  if (!fm) throw new Error('소개 절 파일에 머리말(---)이 없습니다')
  const y = aboutYaml(fm.yaml)
  const title = koFirst(y.title)
  if (!title?.ko) throw new Error('소개 절 머리말에 title(한국어 제목)이 없습니다')
  const summary = koFirst(y.summary)
  const halves = fm.body.split(/^<!--\s*en\s*-->\s*$/m)
  if (halves.length > 2) throw new Error('소개 절 본문의 <!-- en --> 줄은 하나만 둡니다')
  const [ko = '', en] = halves
  const str = (v: Val | undefined) => (v === undefined ? undefined : String(v))
  const kind = str(y.kind) ?? 'feature'
  if (!isKind(kind)) throw new Error(`소개 절 머리말의 kind는 ${ABOUT_KINDS.join(' · ')} 중 하나입니다: ${kind}`)
  const skill = str(y.skill)
  if (skill !== undefined && !SKILL_NAME.test(skill)) throw new Error(`소개 절 머리말의 skill은 kebab-case 이름입니다: ${skill}`)
  if (skill !== undefined && !summary?.ko) throw new Error(`skill을 적은 절에는 summary가 있어야 합니다 (스킬 설명): ${skill}`)
  const bodies = { ko: body(ko), en: body(en ?? ko) }
  checkDecisions(bodies)
  const card = cardOf(y, bodies, en !== undefined)
  const ask = koFirst(y.ask)
  return {
    ...(str(y.id) && { id: str(y.id) }),
    kind,
    ...(skill !== undefined && { skill }),
    ...(str(y.source) && { source: str(y.source) }),
    ...((title.noEn || summary?.noEn || koFirst(y.goal)?.noEn || en === undefined) && { untranslated: true }),
    title: { ko: title.ko, en: title.en },
    ...(summary && { summary: { ko: summary.ko, en: summary.en } }),
    ...(ask && { ask: { ko: ask.ko, en: ask.en } }),
    ...(str(y.ui) && { ui: str(y.ui) }),
    ...(str(y.port) && { port: str(y.port) }),
    figure: list(y.figure).map(String),
    code: list(y.code).map(String),
    mcp: list(y.mcp).map(String),
    prs: list(y.prs).map(Number).filter(Boolean),
    was: list(y.was).map(String),
    ...card,
    ko: bodies.ko,
    en: bodies.en,
  }
}

/**
 * 결정 줄의 꼴 (할 일 17, 12/12): 아래 줄은 새 꼴의 결정에만, 칸 차례대로 한 번씩.
 * ABOUT_DECISION_STRICT_FROM부터의 결정은 ko · en 모두 새 꼴 · 같은 날짜 · 같은 칸이고 까닭 · 다시 볼 때 · 출처를 갖춘다. 그런 결정이 있는 절은 결정이 10개까지다
 */
function checkDecisions(bodies: { ko: AboutMdBody; en: AboutMdBody }) {
  const clip = (l: AboutLine) => { const t = aboutLineText(l); return t.length > 40 ? `${t.slice(0, 40)}…` : t }
  for (const lang of ['ko', 'en'] as const) {
    const b = bodies[lang]
    b.decisions.forEach((line, i) => {
      const notes = b.decisionNotes[i]!
      if (!notes.length) return
      if (aboutDecisionParts(line).form !== 'new') throw new Error(`${lang} 결정 「${clip(line)}」: 아래 줄이 있는 결정은 첫 줄을 **결정 문장** (YYYY-MM-DD)로 씁니다`)
      const at = notes.map((n) => ABOUT_DECISION_FIELDS.indexOf(n.field))
      if (at.some((x, j) => j > 0 && x <= at[j - 1]!)) throw new Error(`${lang} 결정 「${clip(line)}」: 아래 줄은 ${ABOUT_DECISION_FIELDS.map((f) => ABOUT_DECISION_FIELD_NAMES[f][lang]).join(' · ')} 차례로 한 번씩 씁니다`)
    })
  }
  const { ko, en } = bodies
  let strict = false
  ko.decisions.forEach((line, i) => {
    const k = aboutDecisionParts(line)
    if (!k.date || k.date < ABOUT_DECISION_STRICT_FROM) return
    strict = true
    const where = `결정 「${clip(k.text)}」 (${k.date})`
    const e = en.decisions[i] && aboutDecisionParts(en.decisions[i]!)
    if (k.form !== 'new' || !e || e.form !== 'new') throw new Error(`${where}: ${ABOUT_DECISION_STRICT_FROM}부터의 결정은 ko · en 모두 첫 줄을 **결정 문장** (YYYY-MM-DD)로 씁니다`)
    if (e.date !== k.date) throw new Error(`${where}: en의 같은 자리 결정의 날짜가 ${e.date}로 다릅니다`)
    const fk = ko.decisionNotes[i]!.map((n) => n.field)
    const fe = en.decisionNotes[i]!.map((n) => n.field)
    const missing = DECISION_REQUIRED.filter((f) => !fk.includes(f) || !fe.includes(f))
    if (missing.length) throw new Error(`${where}: 아래 줄에 ${missing.map((f) => ABOUT_DECISION_FIELD_NAMES[f].ko).join(' · ')}이 없습니다 (ko · en 모두 둡니다)`)
    if (fk.join() !== fe.join()) throw new Error(`${where}: ko와 en의 아래 줄 칸이 다릅니다`)
  })
  if (strict) {
    const n = ko.decisions.filter((l) => aboutDecisionParts(l).date).length
    if (n > ABOUT_DECISION_MAX) throw new Error(`결정이 ${n}개입니다. ${ABOUT_DECISION_STRICT_FROM}부터 결정을 더한 절은 결정을 ${ABOUT_DECISION_MAX}개까지 둡니다 (오래되었거나 본문에 녹은 결정을 지웁니다)`)
  }
}

/** 카드 머리말과 본문 칸 (12/7 소개 기준). 카드가 아닌 절은 카드 칸을 쓰지 못한다 */
function cardOf(y: Record<string, Val>, bodies: { ko: AboutMdBody; en: AboutMdBody }, hasEn: boolean) {
  const str = (v: Val | undefined) => (v === undefined || v === '' ? undefined : String(v))
  const card = str(y.card)
  const unmovedRaw = str(y.unmoved)
  if (unmovedRaw !== undefined && unmovedRaw !== 'true' && unmovedRaw !== 'false') throw new Error(`unmoved는 true · false입니다: ${unmovedRaw}`)
  const unmoved = unmovedRaw === 'true'
  const intentRaw = str(y.intent)
  if (intentRaw !== undefined && intentRaw !== 'confirmed') throw new Error(`intent는 confirmed만 씁니다(없으면 초안): ${intentRaw}`)
  const intentConfirmed = intentRaw === 'confirmed'
  const attaches = list(y.attaches).map(String)
  if (card === undefined) {
    for (const k of ['tier', 'status', 'goal', 'definition', 'component', 'attaches', 'unmoved', 'intent']) {
      if (y[k] !== undefined) throw new Error(`${k}는 카드(card:)에만 씁니다`)
    }
    for (const lang of ['ko', 'en'] as const) {
      const g = CARD_GROUPS.find((x) => bodies[lang][x].length)
      if (g) throw new Error(`「${ABOUT_GROUP_NAMES[g][lang]}」 칸은 카드(card:)에만 씁니다`)
    }
    return { attaches, unmoved: false, intentConfirmed: false }
  }
  if (!oneOf(ABOUT_CARDS, card)) throw new Error(`소개 절 머리말의 card는 ${ABOUT_CARDS.join(' · ')} 중 하나입니다: ${card}`)
  // 기능 표 · 붙는 확장이 카드로 가는 주소를 만든다 (절 순서 번호는 목차를 고치면 바뀐다)
  if (!str(y.id)) throw new Error('카드에는 id가 있어야 합니다 (주소 #/about/<쪽>/<id>)')
  const tier = str(y.tier)
  if (tier === undefined || !oneOf(ABOUT_TIERS, tier)) throw new Error(`카드에는 tier(${ABOUT_TIERS.join(' · ')})가 있어야 합니다: ${tier ?? '없음'}`)
  if (card === 'definition' && tier !== 'core') throw new Error('정의 카드는 본체(tier: core)입니다. 확장은 card: extension으로 씁니다')
  if (card === 'extension' && tier === 'core') throw new Error('확장 카드의 tier는 default · optional입니다')
  const status = str(y.status)
  if (card === 'feature' && (status === undefined || !oneOf(ABOUT_STATUSES, status))) throw new Error(`기능 카드에는 status(${ABOUT_STATUSES.join(' · ')})가 있어야 합니다: ${status ?? '없음'}`)
  if (card !== 'feature' && status !== undefined) throw new Error('status는 기능 카드에만 씁니다 (정의는 끝나지 않고 다듬어진다)')
  const g = koFirst(y.goal)
  const goal = g && { ko: g.ko, en: g.en }
  // 옮기기 전 카드는 목표를 비워 둔다: 에이전트가 짐작으로 쓰지 않고, 옮길 때 사용자와 정한다 (12/7 검토)
  if (card === 'feature' && !unmoved && !goal?.ko) throw new Error('기능 카드에는 goal: 목표 한 문장이 있어야 합니다')
  if (card !== 'feature' && y.goal !== undefined) throw new Error('goal은 기능 카드에만 씁니다')
  const definition = str(y.definition)
  if (card === 'feature' && !definition) throw new Error('기능 카드에는 definition: 속한 정의 · 확장 카드("<쪽>/<절>")가 있어야 합니다')
  if (card !== 'feature' && definition) throw new Error('definition은 기능 카드에만 씁니다')
  const component = str(y.component)
  if (card !== 'feature' && component) throw new Error('component는 기능 카드에만 씁니다')
  if (card === 'extension' && !attaches.length) throw new Error('확장 카드에는 attaches: 붙는 본체 정의 카드가 있어야 합니다')
  if (card !== 'extension' && attaches.length) throw new Error('attaches는 확장 카드에만 씁니다')
  if (intentConfirmed && card === 'extension') throw new Error('intent는 의도 칸이 있는 정의 · 기능 카드에만 씁니다')
  if (!unmoved) {
    for (const lang of ['ko', 'en'] as const) {
      const b = bodies[lang]
      const missing = REQUIRED[card].filter((g) => !b[g].length)
      if (missing.length) throw new Error(`${lang} 본문에 카드의 칸이 없습니다: ${missing.map((g) => ABOUT_GROUP_NAMES[g][lang]).join(' · ')} (아직 옮기지 않았으면 unmoved: true)`)
      const allowed: readonly string[] = [...REQUIRED[card], ...OPTIONAL[card]]
      const extra = ([...CARD_GROUPS, 'keep', 'decisions'] as const).filter((g) => b[g].length && !allowed.includes(g))
      if (extra.length) throw new Error(`${lang} 본문에 이 카드에 없는 칸이 있습니다: ${extra.map((g) => ABOUT_GROUP_NAMES[g][lang]).join(' · ')}`)
      // 첫 칸 위의 항목은 카드의 「동작」(사용자가 겪는 동작, 소개 기준)이다 (12/7 검토: 동작을 둘 칸이 없었다)
    }
    // 두 언어의 칸은 줄 수가 같다 (항목 · 지킬 것 · 결정과 같은 규칙)
    for (const g of CARD_GROUPS) if (bodies.ko[g].length !== bodies.en[g].length) throw new Error(`「${ABOUT_GROUP_NAMES[g].ko}」 칸의 줄 수가 ko ${bodies.ko[g].length} · en ${bodies.en[g].length}로 다릅니다`)
    // 완료 조건의 첫 줄은 늘 「사용자가 실제로 쓴다」 (소개 기준). 「실제 연구에 쓴다」처럼 말을 바꿔도 된다
    if (card === 'feature') {
      const ko = aboutLineText(bodies.ko.done[0]!)
      if (!ko.includes('실제') || !ko.includes('쓴다')) throw new Error('완료 조건의 첫 줄은 「사용자가 … 실제로(실제 …에) 쓴다」입니다')
      if (hasEn && !/\b(actually|real)\b/i.test(aboutLineText(bodies.en.done[0]!))) throw new Error('Done condition의 첫 줄은 "You actually use …"입니다')
    }
  }
  return {
    card,
    tier,
    ...(card === 'feature' && { status: status as AboutStatus, definition: definition! }),
    ...(card === 'feature' && goal?.ko && goal.en && { goal }),
    ...(component && { component }),
    attaches,
    unmoved,
    intentConfirmed,
  }
}

/** 구성요소 줄의 이름: 맨 앞 굵은 글 (없으면 첫 낱말). 화면은 영어 이름을 같은 자리의 영어 줄에서 찾는다 */
export const aboutComponentName = (line: AboutLine) => {
  const x = line[0]
  return x && typeof x === 'object' && 'b' in x ? aboutLineText(x.b).trim() : aboutLineText(line).split(/[\s:]/)[0]!
}

/**
 * 카드끼리 가리키는 것이 맞는지 (12/7 소개 기준): definition · attaches가 가리키는 카드, component 이름, 같은 쪽의 id, 확장 아래 기능의 단계.
 * 절마다의 검사(parseAboutMd)는 한 파일만 보니, 모든 절을 읽은 뒤 이것을 돌린다
 */
export function aboutCardProblems(sections: ReadonlyMap<string, AboutMd>): string[] {
  const out: string[] = []
  const ids = new Map<string, string>()
  for (const [key, m] of sections) {
    if (m.card && m.id) {
      const at = `${key.split('/')[0]}/${m.id}`
      if (ids.has(at)) out.push(`${key}: id ${m.id}가 ${ids.get(at)}와 겹칩니다`)
      else ids.set(at, key)
    }
    if (m.card === 'feature') {
      const d = sections.get(m.definition!)
      if (d?.card !== 'definition' && d?.card !== 'extension') out.push(`${key}: definition ${m.definition}은 정의 · 확장 카드가 아닙니다`)
      else {
        if (d.card === 'extension' && m.tier === 'core') out.push(`${key}: 확장 카드 ${m.definition} 아래 기능은 본체(core)일 수 없습니다`)
        if (m.component && d.card === 'extension') out.push(`${key}: component는 정의 카드의 구성요소입니다 (확장 카드에는 구성요소가 없습니다)`)
        // component는 정의 카드 구성요소 줄의 이름 (옮기기 전 정의 카드는 아직 구성요소 칸이 없다)
        else if (m.component && !d.unmoved && !d.ko.components.some((c) => aboutComponentName(c) === m.component)) out.push(`${key}: component ${m.component}은 ${m.definition}의 구성요소에 없습니다`)
      }
    }
    for (const a of m.attaches) if (sections.get(a)?.card !== 'definition') out.push(`${key}: attaches ${a}은 정의 카드가 아닙니다`)
  }
  return out
}

/** 정의 · 확장 카드의 기능 표: 그 카드를 definition으로 적은 기능 카드들 (손으로 쓰지 않는다) */
export function aboutFeaturesOf(sections: ReadonlyMap<string, AboutMd>, key: string): { key: string; md: AboutMd }[] {
  return [...sections].filter(([, m]) => m.card === 'feature' && m.definition === key).map(([k, md]) => ({ key: k, md }))
}

/** 본체 정의 카드의 「붙는 확장」: 그 카드를 attaches에 적은 확장 카드들 (본체 카드는 확장을 직접 적지 않는다) */
export function aboutExtensionsOf(sections: ReadonlyMap<string, AboutMd>, key: string): { key: string; md: AboutMd }[] {
  return [...sections].filter(([, m]) => m.card === 'extension' && m.attaches.includes(key)).map(([k, md]) => ({ key: k, md }))
}

/**
 * 결정 첫 줄을 문장과 날짜로 (12/12). 새 꼴 `**문장** (YYYY-MM-DD)`, 옛 꼴 `YYYY-MM-DD 문장`(아직 새 꼴로 바꾸지 않은 줄), 그 밖(「정한 것이 아직 없습니다」 같은 자리 채움)
 */
export function aboutDecisionParts(line: AboutLine): { form: 'new' | 'old' | 'other'; date?: string; text: AboutLine } {
  const [first, rest, ...more] = line
  if (first && typeof first === 'object' && 'b' in first && typeof rest === 'string' && !more.length) {
    const m = /^ \((\d{4}-\d{2}-\d{2})\)$/.exec(rest)
    if (m) return { form: 'new', date: m[1]!, text: first.b }
  }
  if (typeof first === 'string') {
    const m = /^(\d{4}-\d{2}-\d{2})\b\s*/.exec(first)
    if (m) return { form: 'old', date: m[1]!, text: [first.slice(m[0].length), ...line.slice(1)].filter((x) => x !== '') }
  }
  return { form: 'other', text: line }
}

/** 한 줄의 글자만 (검색 · 에이전트에게 건네는 글) */
export function aboutLineText(line: AboutLine): string {
  return line.map((x) => (typeof x === 'string' ? x : 'b' in x ? aboutLineText(x.b) : 'code' in x ? x.code : aboutLineText(x.a))).join('')
}

/** glob → 정규식. 절마다 파일 수천 개를 견주므로 한 번 만든 것을 다시 쓴다 */
const globs = new Map<string, RegExp>()
/** 파일 경로가 glob(** · * · ?)에 맞는가 */
export function aboutGlobMatch(glob: string, file: string): boolean {
  let made = globs.get(glob)
  if (!made) {
    const re = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0000').replace(/\*\*/g, '\u0001')
      .replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '(?:.*/)?').replace(/\u0001/g, '.*')
    globs.set(glob, made = new RegExp(`^${re}$`))
  }
  return made.test(file)
}
