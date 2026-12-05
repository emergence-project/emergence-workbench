import { createElement, type ComponentType, type ReactNode } from 'react'
import { parseAboutMd, type AboutLine, type AboutMd } from '@rw/core'
import * as figures from '../aboutFigures'
import type { AboutItem, AboutSection } from './types'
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
  })
  return { ko: one('ko'), en: one('en') }
}
