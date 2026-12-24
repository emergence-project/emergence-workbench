import { createElement, type ComponentType, type ReactNode } from 'react'
import { ABOUT_DECISION_FIELD_NAMES, ABOUT_GROUP_NAMES, aboutComponentName, aboutDecisionParts, aboutDecisions, aboutExtensionsOf, aboutFeaturesOf, aboutWithSource, parseAboutMd, type AboutDecisionNote, type AboutLine, type AboutMd } from '@rw/core'
import * as figures from '../aboutFigures'
import type { AboutCardView, AboutItem, AboutSection } from './types'
import { TextButton } from '../parts/Button'

// 소개 절 파일 docs/about/<쪽>/<절>.md (11/27 "소개를 에이전트가 읽는 정본으로", 12/12 명세 26 PR 4에서 docs/로 옮김): 형식은 packages/core/src/about-md.ts.
// 화면을 빌드할 때 이 glob이 절 파일을 묶는다. 원칙 쪽(principles/)만 보호 경로라 이 폴더에 남았다(core ABOUT_MD_DIRS).
// .tsx 절과 같은 AboutSection으로 바꾸고, 어느 쪽에 어떤 차례로 보일지는 pages.ts가 docs/about/index.yaml로 정한다. 열쇠는 "<쪽>/<절>".

const RAW: Record<string, string> = {
  ...import.meta.glob<string>('../../../../docs/about/*/*.md', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob<string>('./*/*.md', { query: '?raw', import: 'default', eager: true }),
}
// 머리말 source:가 가리키는 앱 지침 파일: 12/9부터 고정 사본 app-guide/. 키는 저장소 기준 경로로 바꾼다
const SOURCES = import.meta.glob<string>('../../../../app-guide/**/*.md', { query: '?raw', import: 'default', eager: true })
const readSource = (file: string): string | undefined => SOURCES[`../../../../${file}`]

// 차례는 옮기기 전 한 폴더의 glob과 같게 "<쪽>/<절>.md"의 글자 차례로 둔다
const FILES = Object.entries(RAW).map(([f, raw]) => [f.replace(/^(?:\.\.\/){4}docs\/about\/|^\.\//, ''), raw] as const).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
/** "<쪽>/<절>" → 읽은 절 파일 */
export const ABOUT_MD: ReadonlyMap<string, AboutMd> = new Map(FILES.map(([f, raw]) => {
  const key = f.replace(/\.md$/, '')
  try { return [key, parseAboutMd(aboutWithSource(raw, readSource))] } catch (e) { throw new Error(`소개 절 ${key}.md: ${e instanceof Error ? e.message : String(e)}`) }
}))

/** 규칙 · 스킬과 짝인 소개 절 → 그 지침 글. source는 고정 사본 app-guide/를 가리키고, 앱 문서가 보이는 글은 .agents/의 정본이다 (명세 133) */
export const GUIDE_OF: ReadonlyMap<string, string> = new Map([...ABOUT_MD].flatMap(([key, m]) => (m.source?.startsWith('app-guide/') ? [[key, m.source.replace('app-guide/', '.agents/')] as const] : [])))

const FIGS: Record<string, unknown> = figures
const isComponent = (f: unknown): f is ComponentType => typeof f === 'function'

/** 한 줄 → 화면 글 (굵게 · 코드 · 링크) */
export function inline(line: AboutLine): ReactNode {
  return line.map((x, i) => typeof x === 'string' ? x
    : 'b' in x ? <b key={i}>{inline(x.b)}</b>
    : 'code' in x ? <code key={i}>{x.code}</code>
    : <TextButton key={i} href={x.href} {...(/^https?:/.test(x.href) && { target: '_blank', rel: 'noreferrer' })}>{inline(x.a)}</TextButton>)
}

const items = (lines: AboutLine[], sub: AboutLine[][] = []): AboutItem[] => lines.map((l, i) => ({
  text: <>{inline(l)}{sub[i]?.length ? <ul className="about-sublist">{sub[i]!.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul> : null}</>,
}))

/** 결정 번호 (12/7 8단계): "<절 키>#<차례>" → 참조 › 결정 목록의 번호와 그 달 */
const DECISION_NO = new Map(aboutDecisions(ABOUT_MD).map((d) => [`${d.key}#${d.index}`, d]))

/** 결정 문장과 날짜 (12/12 할 일 17): 새 꼴의 굵은 문장은 화면에서 굵게 하지 않는다 */
export const decisionText = (line: AboutLine): ReactNode => {
  const p = aboutDecisionParts(line)
  return <>{inline(p.text)}{p.date && <span className="about-decision-date"> ({p.date})</span>}</>
}

/**
 * 결정 칸: 번호가 있는 줄은 앞에 D번호를 달아 결정 목록의 그 달로 링크한다.
 * 결정 문장과 날짜만 보이고 까닭은 접어 둔다. 다시 볼 때 · 출처 · 바꾼 것은 화면에 두지 않는다(about 도구가 준다, 할 일 17)
 */
const decisionItems = (key: string, lang: 'ko' | 'en', lines: AboutLine[], notes: AboutDecisionNote[][]): AboutItem[] => lines.map((l, i) => {
  const d = DECISION_NO.get(`${key}#${i}`)
  const why = notes[i]?.find((x) => x.field === 'why')
  return {
    text: <>
      {d && <><TextButton href={`#/about/decisions/d-${d.date.slice(0, 7)}`}>D{d.n}</TextButton> </>}{decisionText(l)}
      {why && <details className="about-why"><summary>{ABOUT_DECISION_FIELD_NAMES.why[lang]}</summary>{inline(why.text)}</details>}
    </>,
  }
})

function figureOf(names: string[]): ReactNode {
  if (!names.length) return undefined
  return names.map((name) => {
    const f = FIGS[name]
    if (!isComponent(f)) throw new Error(`소개 그림이 없습니다: ${name} (aboutFigures.tsx)`)
    return createElement(f, { key: name })
  })
}

/** 절 파일 하나 → 한국어 · 영어 절 */
export function mdSection(key: string, all: ReadonlyMap<string, AboutMd> = ABOUT_MD): { ko: AboutSection; en: AboutSection } {
  const m = all.get(key)
  if (!m) throw new Error(`소개 절 파일이 없습니다: docs/about/${key}.md`)
  const one = (lang: 'ko' | 'en'): AboutSection => ({
    title: m.title[lang],
    file: key,
    ...(m.id && { id: m.id }),
    ...(m.ui && { ui: m.ui }),
    ...(m.port && { port: m.port }),
    ...(m.figure.length && { figure: figureOf(m.figure) }),
    ...(m.was.length && { was: m.was }),
    ...(m.summary && { summary: m.summary[lang] }),
    ...(m.ask && { ask: m.ask[lang] }),
    ...(lang === 'ko' && m.prs.length && { prs: m.prs }),
    items: items(m[lang].items, m[lang].sub),
    ...(m[lang].keep.length && { keep: items(m[lang].keep) }),
    ...(m[lang].decisions.length && { decisions: decisionItems(key, lang, m[lang].decisions, m[lang].decisionNotes) }),
    ...(m.code.length && { code: m.code }),
    ...(m.mcp.length && { mcp: m.mcp }),
    kind: m.kind,
    ...(lang === 'en' && m.untranslated && { untranslated: true }),
    ...(m.card && { card: cardView(key, m, lang) }),
  })
  return { ko: one('ko'), en: one('en') }
}

const NAMES = {
  // 화면에 「카드」라는 말을 쓰지 않는다 (12/7 사용자). 「정의」는 앱 구성 쪽 안에서만 쓴다
  card: { definition: { ko: '정의', en: 'Definition' }, feature: { ko: '기능', en: 'Feature' }, extension: { ko: '확장', en: 'Extension' } },
  tier: { core: { ko: '본체', en: 'Core' }, default: { ko: '기본 확장', en: 'Default extension' }, optional: { ko: '선택 확장', en: 'Optional extension' } },
  status: { active: { ko: '진행', en: 'Active' }, done: { ko: '완료', en: 'Done' }, stopped: { ko: '중단', en: 'Stopped' } },
} as const
const FIELD_ORDER = ['purpose', 'intent', 'components', 'done', 'outOfScope', 'stop', 'whenOff'] as const


/** 카드의 칸과, 다른 카드의 머리말에서 모아 그리는 기능 표 · 붙는 확장 (12/7 소개 기준) */
function cardView(key: string, m: AboutMd, lang: 'ko' | 'en'): AboutCardView {
  const b = m[lang]
  const parts: string[] = [NAMES.card[m.card!][lang], NAMES.tier[m.tier!][lang]]
  if (m.status) parts.push(NAMES.status[m.status][lang])
  const d = m.definition ? ABOUT_MD.get(m.definition) : undefined
  // 왼쪽 목록의 소제목 (12/7 사용자 결정 「소제목 방식」): 구성요소 이름, 없으면 속한 정의 · 확장의 제목.
  // component는 한국어 이름이라, 영어는 정의의 구성요소 칸에서 같은 자리의 영어 줄 이름을 쓴다
  const componentName = () => {
    if (!m.component || lang === 'ko' || !d) return m.component
    const i = d.ko.components.findIndex((c) => aboutComponentName(c) === m.component)
    const en = i < 0 ? undefined : d.en.components[i]
    return en ? aboutComponentName(en) : m.component
  }
  const group = m.card === 'feature' ? componentName() ?? (d ? d.title[lang] : undefined) : undefined
  if (m.definition) {
    parts.push(`${lang === 'ko' ? '앱 구성' : 'App structure'}: ${d ? d.title[lang] : m.definition}${m.component ? ` › ${m.component}` : ''}`)
  }
  const features = m.card === 'feature' ? undefined : aboutFeaturesOf(ABOUT_MD, key).map((f) => ({
    key: f.key, title: f.md.title[lang], goal: f.md.goal?.[lang] ?? '', status: f.md.unmoved ? (lang === 'ko' ? '바꾸기 전' : 'Not converted yet') : NAMES.status[f.md.status!][lang], tier: NAMES.tier[f.md.tier!][lang],
  }))
  const extensions = m.card === 'definition' ? aboutExtensionsOf(ABOUT_MD, key).map((x) => ({ key: x.key, title: x.md.title[lang] })) : undefined
  return {
    kind: m.card!,
    line: parts.join(' · '),
    ...(group && { group }),
    ...(m.goal && { goal: m.goal[lang] }),
    unmoved: m.unmoved,
    ...(b.intent.length > 0 && { intentDraft: !m.intentConfirmed }),
    // 사용자가 확정하기 전 의도는 제목 옆에 「초안」 (12/7 사용자 결정)
    fields: FIELD_ORDER.filter((g) => b[g].length).map((g) => ({ head: ABOUT_GROUP_NAMES[g][lang], items: items(b[g]), ...(g === 'intent' && !m.intentConfirmed && { draft: true }) })),
    ...(features && { features }),
    ...(extensions && { extensions }),
  }
}
