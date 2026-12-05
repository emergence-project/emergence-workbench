import { useEffect, useState, type ReactNode } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { TagButton } from './parts/Tag'

/**
 * 상태별 모양 (소개 › 화면 기준 › 부품 견본, 12/5 사용자 요청).
 * 가리킬 때 · 누를 때 · 초점은 손을 대야만 보이므로, 앱의 CSS 규칙을 읽어 `:hover` 같은 상태를 클래스(`.ps-hover`)로 바꾼 사본을 만든다.
 * 그래서 견본은 실제 규칙을 그대로 따르고, 규칙을 고치면 견본도 바뀐다. 밝게 · 어둡게는 `:root`의 값 규칙을 판(`.ps-panel`)에 다시 적어 나란히 보인다.
 */

const STATES = [
  { cls: '', name: t('보통', 'Normal') },
  { cls: 'ps-hover', name: t('가리킬 때', 'Hover') },
  { cls: 'ps-active', name: t('누를 때', 'Pressed') },
  { cls: 'ps-focus', name: t('초점', 'Focus') },
  { cls: 'disabled', name: t('못 누름', 'Disabled') },
] as const

/** 상태 가상 클래스 → 견본 클래스. :focus-visible을 :focus보다 먼저 바꾼다 */
const PSEUDO: [RegExp, string][] = [[/:hover\b/g, '.ps-hover'], [/:active\b/g, '.ps-active'], [/:focus-visible\b/g, '.ps-focus'], [/:focus(?![-\w])/g, '.ps-focus']]
const HAS_STATE = /:(hover|active|focus)/
/** :not(:hover)를 바꾸면 견본 밖 모든 것에 걸리므로 그런 선택자는 건너뛴다 */
const NEGATED = /:not\([^)]*:(hover|active|focus)/
/** `:root`, `:root[data-accent="x"]`, `:root[data-theme="dark"][data-accent="x"]`: 값(토큰) 규칙 */
const ROOT = /^:root((?:\[[^\]]+\])*)$/
const DARK = /\[data-theme="dark"\]/

export function splitSelectors(text: string): string[] {
  const out: string[] = []
  let depth = 0, from = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ',' && depth === 0) { out.push(text.slice(from, i).trim()); from = i + 1 }
  }
  out.push(text.slice(from).trim())
  return out
}

export function stateSelector(sel: string): string | null {
  if (!HAS_STATE.test(sel) || NEGATED.test(sel)) return null
  const out = PSEUDO.reduce((s, [re, to]) => s.replace(re, to), sel)
  return out === sel ? null : out
}

/** 값 규칙을 판에 옮긴다. 테마 속성은 판의 클래스로 바꿔 선택자의 무게를 그대로 둔다 */
export function themeSelector(sel: string): string | null {
  const m = ROOT.exec(sel)
  if (!m) return null
  const attrs = m[1] ?? ''
  if (/data-theme/.test(attrs) && !DARK.test(attrs)) return null
  return DARK.test(attrs) ? `:root${attrs.replace(DARK, '')} .ps-panel.ps-dark` : `:root${attrs} .ps-panel`
}

function copyRules(rules: CSSRuleList, out: string[]) {
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSImportRule) { try { if (rule.styleSheet) copyRules(rule.styleSheet.cssRules, out) } catch { /* 다른 곳의 시트 */ } continue }
    if (rule instanceof CSSMediaRule) {
      // 시스템 테마 규칙은 건너뛴다: 판이 밝게 · 어둡게를 스스로 정한다
      if (/prefers-color-scheme/.test(rule.conditionText)) continue
      const inner: string[] = []
      copyRules(rule.cssRules, inner)
      if (inner.length) out.push(`@media ${rule.conditionText} {\n${inner.join('\n')}\n}`)
      continue
    }
    if (rule instanceof CSSSupportsRule) {
      const inner: string[] = []
      copyRules(rule.cssRules, inner)
      if (inner.length) out.push(`@supports ${rule.conditionText} {\n${inner.join('\n')}\n}`)
      continue
    }
    if (!(rule instanceof CSSStyleRule)) continue
    const sels = splitSelectors(rule.selectorText)
    const body = rule.style.cssText
    if (!body) continue
    const state = sels.map(stateSelector).filter((s): s is string => !!s)
    if (state.length) out.push(`${state.join(', ')} { ${body} }`)
    const theme = sels.map(themeSelector).filter((s): s is string => !!s)
    if (theme.length) out.push(`${theme.join(', ')} { ${body} }`)
  }
}

/** 지금 문서의 CSS에서 견본용 사본을 만든다 */
export function statesCss(sheets: StyleSheetList = document.styleSheets): string {
  const out: string[] = []
  for (const sheet of Array.from(sheets)) {
    try { copyRules(sheet.cssRules, out) } catch { /* 다른 곳의 시트(글꼴)는 읽을 수 없다 */ }
  }
  return out.join('\n')
}

export function PartsStates() {
  const [css, setCss] = useState('')
  useEffect(() => { setCss(statesCss()) }, [])
  const cell = (cls: string, make: (cls: string, disabled: boolean) => ReactNode) =>
    make(cls === 'disabled' ? '' : cls, cls === 'disabled')
  const rows: [string, (cls: string, disabled: boolean) => ReactNode][] = [
    ['Button', (c, d) => <Button className={c} disabled={d}>{t('복사', 'Copy')}</Button>],
    ['Button primary', (c, d) => <Button primary className={c} disabled={d}>{t('저장', 'Save')}</Button>],
    ['Button ghost', (c, d) => <Button ghost className={c} disabled={d}>{t('취소', 'Cancel')}</Button>],
    ['Button danger', (c, d) => <Button danger className={c} disabled={d}>{t('삭제', 'Delete')}</Button>],
    ['Button on', (c, d) => <Button on className={c} disabled={d}>{t('고름', 'Selected')}</Button>],
    ['IconButton', (c, d) => <IconButton className={c} disabled={d} aria-label={t('수정', 'Edit')}>{Icon.pencil}</IconButton>],
    ['IconButton muted', (c, d) => <IconButton muted className={c} disabled={d} aria-label={t('수정', 'Edit')}>{Icon.pencil}</IconButton>],
    ['TextButton', (c, d) => <TextButton className={c} disabled={d}>{t('자세히', 'Details')}</TextButton>],
    ['TextButton muted', (c, d) => <TextButton muted className={c} disabled={d}>{t('자세히', 'Details')}</TextButton>],
    ['Segmented', (c, d) => <Segmented small><button type="button" className="on" disabled={d}>{t('목록', 'List')}</button><button type="button" className={c} disabled={d}>{t('카드', 'Cards')}</button></Segmented>],
    ['Select', (c, d) => <Select mini className={c} disabled={d} aria-label={t('고르기', 'Pick')}><option>{t('기본', 'Normal')}</option></Select>],
    ['TagButton', (c, d) => <TagButton type="button" label className={c} disabled={d}>{t('분야', 'Field')}</TagButton>],
  ]
  const panel = (dark: boolean) => (
    <div className={`ps-panel${dark ? ' ps-dark' : ''}`} key={String(dark)}>
      <div className="ps-title">{dark ? t('어둡게', 'Dark') : t('밝게', 'Light')}</div>
      <table className="ps-table">
        <thead><tr><th />{STATES.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
        <tbody>
          {rows.map(([code, make]) => (
            <tr key={code}><td><code>{code}</code></td>{STATES.map((s) => <td key={s.name}>{cell(s.cls, make)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
  return (
    <div className="parts-states" data-ui="상태별 모양">
      <style>{css}</style>
      <p className="muted">{t('가리킬 때 · 누를 때 · 초점은 앱의 CSS 규칙을 그대로 옮겨 멈춰 둔 모양입니다. 「Segmented」 줄은 두 번째 단추에 상태를 줍니다. 버튼들은 자기 초점 모양이 없어 브라우저 기본 초점선이 보입니다.', 'Hover, pressed and focus are frozen copies of the app’s own CSS rules. In the Segmented row the state is on the second segment. Buttons have no focus look of their own, so the browser’s default focus ring shows.')}</p>
      {panel(false)}
      {panel(true)}
    </div>
  )
}
