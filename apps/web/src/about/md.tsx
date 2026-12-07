import { createElement, type ComponentType, type ReactNode } from 'react'
import { ABOUT_GROUP_NAMES, aboutExtensionsOf, aboutFeaturesOf, parseAboutMd, type AboutLine, type AboutMd } from '@rw/core'
import * as figures from '../aboutFigures'
import type { AboutCardView, AboutItem, AboutSection } from './types'
import { TextButton } from '../parts/Button'

// 소개 절 파일 about/<쪽>/<절>.md (11/27 "소개를 에이전트가 읽는 정본으로"): 형식은 packages/core/src/about-md.ts.
// .tsx 절과 같은 AboutSection으로 바꿔 쪽 파일이 그대로 늘어놓는다. 열쇠는 "<쪽>/<절>".

const RAW = import.meta.glob<string>('./*/*.md', { query: '?raw', import: 'default', eager: true })

/** "<쪽>/<절>" → 읽은 절 파일 */
export const ABOUT_MD: ReadonlyMap<string, AboutMd> = new Map(Object.entries(RAW).map(([f, raw]) => {
  const key = f.replace(/^\.\//, '').replace(/\.md$/, '')
  try { return [key, parseAboutMd(raw)] } catch (e) { throw new Error(`소개 절 ${key}.md: ${e instanceof Error ? e.message : String(e)}`) }
}))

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

function figureOf(names: string[]): ReactNode {
  if (!names.length) return undefined
  return names.map((name) => {
    const f = FIGS[name]
    if (!isComponent(f)) throw new Error(`소개 그림이 없습니다: ${name} (aboutFigures.tsx)`)
    return createElement(f, { key: name })
  })
}

/** 절 파일 하나 → 한국어 · 영어 절 */
export function mdSection(key: string): { ko: AboutSection; en: AboutSection } {
  const m = ABOUT_MD.get(key)
  if (!m) throw new Error(`소개 절 파일이 없습니다: about/${key}.md`)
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
    ...(m[lang].decisions.length && { decisions: items(m[lang].decisions) }),
    ...(m.code.length && { code: m.code }),
    ...(m.mcp.length && { mcp: m.mcp }),
    kind: m.kind,
    ...(m.card && { card: cardView(key, m, lang) }),
  })
  return { ko: one('ko'), en: one('en') }
}

const NAMES = {
  card: { definition: { ko: '정의 카드', en: 'Definition card' }, feature: { ko: '기능 카드', en: 'Feature card' }, extension: { ko: '확장 카드', en: 'Extension card' } },
  tier: { core: { ko: '본체', en: 'Core' }, default: { ko: '기본 확장', en: 'Default extension' }, optional: { ko: '선택 확장', en: 'Optional extension' } },
  status: { active: { ko: '진행', en: 'Active' }, done: { ko: '완료', en: 'Done' }, stopped: { ko: '중단', en: 'Stopped' } },
} as const
const FIELD_ORDER = ['purpose', 'intent', 'components', 'done', 'outOfScope', 'stop', 'whenOff'] as const

/** 카드 → 소개 주소 (카드는 id가 꼭 있다: about-md.ts) */
const hrefOf = (key: string, m: AboutMd) => `#/about/${key.split('/')[0]}/${m.id}`

/** 카드의 칸과, 다른 카드의 머리말에서 모아 그리는 기능 표 · 붙는 확장 (12/7 소개 기준) */
function cardView(key: string, m: AboutMd, lang: 'ko' | 'en'): AboutCardView {
  const b = m[lang]
  const parts: string[] = [NAMES.card[m.card!][lang], NAMES.tier[m.tier!][lang]]
  if (m.status) parts.push(NAMES.status[m.status][lang])
  if (m.definition) {
    const d = ABOUT_MD.get(m.definition)
    parts.push(`${lang === 'ko' ? '정의' : 'Definition'}: ${d ? d.title[lang] : m.definition}${m.component ? ` › ${m.component}` : ''}`)
  }
  const features = m.card === 'feature' ? undefined : aboutFeaturesOf(ABOUT_MD, key).map((f) => ({
    key: f.key, title: f.md.title[lang], goal: f.md.goal?.[lang] ?? '', status: f.md.status ? NAMES.status[f.md.status][lang] : '', tier: NAMES.tier[f.md.tier!][lang], href: hrefOf(f.key, f.md),
  }))
  const extensions = m.card === 'definition' ? aboutExtensionsOf(ABOUT_MD, key).map((x) => ({ key: x.key, title: x.md.title[lang], href: hrefOf(x.key, x.md) })) : undefined
  return {
    kind: m.card!,
    line: parts.join(' · '),
    ...(m.goal && { goal: m.goal[lang] }),
    unmoved: m.unmoved,
    fields: FIELD_ORDER.filter((g) => b[g].length).map((g) => ({ head: ABOUT_GROUP_NAMES[g][lang], items: items(b[g]) })),
    ...(features && { features }),
    ...(extensions && { extensions }),
  }
}
