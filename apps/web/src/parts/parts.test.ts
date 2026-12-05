import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// 공용 모양은 parts/의 컴포넌트로만 쓴다 (12/5). 클래스를 직접 쓰면 실패한다.
// 꼭 필요한 예외는 그 요소의 여는 태그 줄이나 바로 윗줄에 「부품 예외: 이유」를 적는다.
const USE: Record<string, string> = {
  btn: 'Button', 'icon-btn': 'IconButton', a: 'TextButton', tag: 'Tag · TagButton', empty: 'Empty · EmptyBox',
  segmented: 'Segmented · SegmentedInline', 'mini-select': 'Select mini', 'rs-select': 'Select',
}
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')

const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? (e.name === 'parts' ? [] : files(p)) : /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
})

/** className 값에 글자 그대로 적힌 클래스 이름들 (${…}에 붙은 조각은 이름이 아니다) */
function literals(node: ts.Node, out: string[] = []): string[] {
  if (ts.isStringLiteralLike(node)) out.push(...node.text.split(/\s+/))
  else if (ts.isTemplateExpression(node)) {
    const marked = node.head.text + node.templateSpans.map((s) => `\0${s.literal.text}`).join('')
    out.push(...marked.split(/\s+/).map((w) => w.replace(/\0$/, '')).filter((w) => !w.includes('\0')))
    node.templateSpans.forEach((s) => literals(s.expression, out))
  } else if (ts.isConditionalExpression(node)) { literals(node.whenTrue, out); literals(node.whenFalse, out) }
  else if (ts.isBinaryExpression(node)) literals(node.right, out)
  else if (ts.isJsxExpression(node) && node.expression) literals(node.expression, out)
  else if (ts.isParenthesizedExpression(node)) literals(node.expression, out)
  else if (ts.isCallExpression(node)) node.arguments.forEach((x) => literals(x, out))
  return out
}

export function rawParts(source: string): { line: number; cls: string }[] {
  const tree = ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const lines = source.split('\n'), found: { line: number; cls: string }[] = []
  const visit = (n: ts.Node) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^[a-z]/.test(n.tagName.getText(tree))) {
      const at = tree.getLineAndCharacterOfPosition(n.getStart(tree)).line
      for (const a of n.attributes.properties) {
        if (!ts.isJsxAttribute(a) || a.name.getText(tree) !== 'className' || !a.initializer) continue
        const cls = literals(a.initializer).find((x) => Object.hasOwn(USE, x))
        if (cls && !`${lines[at - 1] ?? ''}${lines[at]}`.includes('부품 예외:')) found.push({ line: at + 1, cls })
      }
    }
    ts.forEachChild(n, visit)
  }
  visit(tree)
  return found
}

// 부품의 모양(크기 · 색 · 굵기 …)은 부품이 정하고 화면 CSS는 다시 적지 않는다 (12/5 부품 모양 정리).
// 자리(여백 · 줄바꿈 · 정렬 · 보이기)는 화면이 정한다. 예외는 규칙 안이나 바로 윗줄에 「부품 예외: 이유」를 적는다.
type Look = { component: string; base: string[]; props: RegExp }
export const LOOKS: Look[] = [
  { component: 'TextButton', base: ['a'], props: /^(font|font-size|font-weight|color|text-decoration(-line|-color)?)$/ },
  { component: 'Button', base: ['btn'], props: /^(font|font-size|font-weight|color|background(-color)?|border(-color|-width|-style)?|border-radius|height|min-height|box-shadow)$/ },
  { component: 'IconButton', base: ['icon-btn'], props: /^(color|background(-color)?|border(-color)?|border-radius|width|height|font-size)$/ },
]
const STYLES = path.join(SRC, 'styles')
const cssFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? (e.name === 'parts' ? [] : cssFiles(p)) : e.name.endsWith('.css') ? [p] : []
})

/** 화면 코드가 그 부품에 className으로 붙인 클래스 이름 */
export function classesOn(component: string, source: string): string[] {
  const tree = ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), out: string[] = []
  const visit = (n: ts.Node) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText(tree) === component)
      for (const a of n.attributes.properties) if (ts.isJsxAttribute(a) && a.name.getText(tree) === 'className' && a.initializer) out.push(...literals(a.initializer).filter((x) => /^[a-z][\w-]*$/.test(x)))
    ts.forEachChild(n, visit)
  }
  visit(tree)
  return out
}

/** 화면 CSS에서 부품의 모양을 다시 적은 규칙 */
export function lookOverrides(css: string, look: Look, extra: Set<string>): { line: number; sel: string; props: string[] }[] {
  const found: { line: number; sel: string; props: string[] }[] = []
  const own = new RegExp(`^(\\w+)?(\\.(?:${look.base.join('|')})(?![\\w-]))(\\.(sm|lg|on|muted|strong|inherit|primary|ghost|danger|btn-icon))*(:[\\w-]+(\\([^)]*\\))?)*$`)
  for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const head = m[1] ?? '', body = m[2] ?? ''
    const sel = head.replace(/\/\*[^]*?\*\//g, '').trim()
    if (!sel || sel.startsWith('@') || /부품 예외:/.test(head + body)) continue
    const hits = sel.split(',').map((x) => x.trim()).filter((x) => {
      if (own.test(x)) return false
      const last = x.split(/[\s>+~]+/).pop() ?? ''
      return [...look.base, ...extra].some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(last))
    })
    const props = body.replace(/\/\*[^]*?\*\//g, '').split(';').map((d) => (d.split(':')[0] ?? '').trim()).filter((p) => look.props.test(p))
    const start = m.index + head.length - head.replace(/^(\s|\/\*[^]*?\*\/)*/, '').length
    if (hits.length && props.length) found.push({ line: css.slice(0, start).split('\n').length, sel: hits[0]!, props })
  }
  return found
}

describe('공용 부품', () => {
  it('화면 CSS는 부품의 모양을 다시 적지 않는다', () => {
    const tsx = files(SRC).map((f) => fs.readFileSync(f, 'utf8'))
    const bad = LOOKS.flatMap((look) => {
      const extra = new Set(tsx.flatMap((s) => classesOn(look.component, s)))
      return cssFiles(STYLES).flatMap((f) => lookOverrides(fs.readFileSync(f, 'utf8'), look, extra).map((x) => `${path.relative(SRC, f)}:${x.line}  ${x.sel} { ${x.props.join(', ')} } → ${look.component}의 속성으로`))
    })
    expect(bad, `\n${bad.join('\n')}\n`).toEqual([])
  })
  it('부품의 제 규칙과 예외는 보지 않는다', () => {
    const look = LOOKS[0]!, extra = new Set(['go'])
    expect(lookOverrides('.a { color: red }\n.a.sm:hover { color: red }\nbutton.a { text-align: left }', look, extra)).toEqual([])
    expect(lookOverrides('.x .a { color: red; white-space: nowrap }', look, extra)).toEqual([{ line: 1, sel: '.x .a', props: ['color'] }])
    expect(lookOverrides('.go { font-size: 1px }', look, extra)).toEqual([{ line: 1, sel: '.go', props: ['font-size'] }])
    expect(lookOverrides('.go { margin: 0 }', look, extra)).toEqual([])
    expect(lookOverrides('/* 부품 예외: 제목 안 */\n.x .a { color: inherit }', look, extra)).toEqual([])
  })

  it('화면 코드는 공용 모양을 parts/의 컴포넌트로 쓴다', () => {
    const bad = files(SRC).flatMap((f) => rawParts(fs.readFileSync(f, 'utf8')).map((x) => `${path.relative(SRC, f)}:${x.line}  .${x.cls} 대신 ${USE[x.cls]}`))
    expect(bad).toEqual([])
  })
  it('글자 그대로 적힌 클래스만 본다', () => {
    expect(rawParts('const x = <button className="btn sm" />')).toEqual([{ line: 1, cls: 'btn' }])
    expect(rawParts('const x = <p className={`empty${on ? " on" : ""}`} />')).toEqual([{ line: 1, cls: 'empty' }])
    expect(rawParts('const x = <i className={`s-${a}`} />')).toEqual([])
    expect(rawParts('// 부품 예외: 파일 고르기\nconst x = <label className="btn" />')).toEqual([])
    expect(rawParts('const x = <Button className="wide" />')).toEqual([])
  })
})
