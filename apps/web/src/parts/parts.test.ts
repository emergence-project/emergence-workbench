import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// 공용 모양은 parts/의 컴포넌트로만 쓴다 (12/5). 클래스를 직접 쓰면 실패한다.
// 꼭 필요한 예외는 그 요소의 여는 태그 줄이나 바로 윗줄에 「부품 예외: 이유」를 적는다.
const USE: Record<string, string> = {
  btn: 'Button', 'icon-btn': 'IconButton', a: 'TextButton', tag: 'Tag · TagButton', empty: 'Empty · EmptyBox',
  segmented: 'Segmented · SegmentedInline', 'mini-select': 'Select mini', 'rs-select': 'Select',
  'pf-box': 'FindBox', 'lt-table': 'ListTable', 'add-row': 'AddRow', 'card-grid': 'CardGrid', banner: 'Banner', 'set-row': 'SetRow',
  // 왼쪽 목록 (12/29): 20개 파일이 줄을 따로 그려 높이가 일곱 가지였다
  nav: 'SideRow', 'side-name': 'SideLabel', 'wg-box': 'WidgetBox',
  'pane-head': 'PaneHead · PageHead', 'sec-head': 'SecHead',
  // 띄우는 메뉴 · 고르기 (12/14): 자리 안에 그리면 넘친 것을 자르는 패널 · sticky 머리줄에 잘린다. 띄움 층이 body에 띄우고 창 안에 자리를 잡는다
  menu: 'Popover · MoreMenu',
  // 칩 규칙 (12/27): 화면마다 칩을 새로 그려 같은 개념노트 링크가 네 모양이 됐다
  'doc-chip': 'LinkChip', 'link-chip': 'LinkChip', 'pop-chip': 'PickChip · MoreMenu', chip: 'LinkChip · PickChip · Tag',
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
// inner: 부품 안의 요소도 부품의 모양이다 (.segmented button)
type Look = { component: string; base: string[]; props: RegExp; inner?: string }
export const LOOKS: Look[] = [
  { component: 'TextButton', base: ['a'], props: /^(font|font-size|font-weight|color|text-decoration(-line|-color)?)$/ },
  { component: 'Button', base: ['btn'], props: /^(font|font-size|font-weight|color|background(-color)?|border(-color|-width|-style)?|border-radius|height|min-height|box-shadow|text-decoration(-line|-color)?)$/ },
  { component: 'IconButton', base: ['icon-btn'], props: /^(color|background(-color)?|border(-color)?|border-radius|width|height|font-size)$/ },
  { component: 'Select', base: ['rs-select', 'mini-select'], props: /^(font|font-size|font-weight|color|background(-color)?|border(-color|-width|-style)?|border-radius|height)$/ },
  { component: 'Segmented', base: ['segmented'], inner: 'button', props: /^(font-size|font-weight|color|background(-color)?|border-radius|box-shadow|height)$/ },
  { component: 'Tag', base: ['tag'], props: /^(font-size|font-weight|color|background(-color)?|border(-color)?|border-radius|height|box-shadow)$/ },
  { component: 'Empty', base: ['empty', 'empty-box'], props: /^(font-size|font-weight|color)$/ },
  // 목록 페이지 부품 (12/5): 찾기 칸 · 목록 표 · 더하기 줄 · 카드 격자. 카드 격자는 카드 폭(칸)과 사이를 정한다
  { component: 'FindBox', base: ['pf-box'], props: /^(height|border(-color)?|border-radius|background(-color)?|color)$/ },
  { component: 'ListTable', base: ['lt-table', 'lt-tr', 'lt-th', 'lt-cell'], props: /^(font-size|font-weight|color|background(-color)?|border-bottom(-color)?)$/ },
  { component: 'AddRow', base: ['add-row'], props: /^(border(-color|-style)?|border-radius|background(-color)?|color|font-size)$/ },
  { component: 'CardGrid', base: ['card-grid'], props: /^(grid-template-columns|grid-auto-rows|gap)$/ },
]
const STYLES = path.join(SRC, 'styles')
const cssFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? (e.name === 'parts' ? [] : cssFiles(p)) : e.name.endsWith('.css') ? [p] : []
})

/** 화면 코드의 요소마다 태그 이름과 className에 글자 그대로 적힌 클래스 이름 (파일마다 한 번만 읽는다) */
export function classUses(source: string): { tag: string; cls: string[] }[] {
  const tree = ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), out: { tag: string; cls: string[] }[] = []
  const visit = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n))
      for (const a of n.attributes.properties) if (ts.isJsxAttribute(a) && a.name.getText(tree) === 'className' && a.initializer) out.push({ tag: n.tagName.getText(tree), cls: literals(a.initializer).filter((x) => /^[a-z][\w-]*$/.test(x)) })
    ts.forEachChild(n, visit)
  }
  visit(tree)
  return out
}

/** 화면 CSS에서 부품의 모양을 다시 적은 규칙 */
export function lookOverrides(css: string, look: Look, extra: Set<string>): { line: number; sel: string; props: string[] }[] {
  const found: { line: number; sel: string; props: string[] }[] = []
  const mod = `(\\.(sm|lg|on|muted|strong|inherit|primary|ghost|danger|btn-icon|mini|quiet|small|full|label|line|dim|mid|press|plain|center))*(:[\\w-]+(\\([^)]*\\))?)*`
  const own = new RegExp(`^(\\w+)?(\\.(?:${look.base.join('|')})(?![\\w-]))${mod}${look.inner ? `(\\s*>?\\s*${look.inner}${mod})?` : ''}$`)
  // 클래스 이름은 [a-z][\w-]*뿐이라 그대로 넣는다. 규칙마다 정규식을 새로 만들면 CI에서 5초를 넘긴다
  const name = new RegExp(`\\.(?:${[...look.base, ...extra].join('|')})(?![\\w-])`)
  const mine = (part: string) => name.test(part)
  for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const head = m[1] ?? '', body = m[2] ?? ''
    const sel = head.replace(/\/\*[^]*?\*\//g, '').trim()
    if (!sel || sel.startsWith('@') || /부품 예외:/.test(head + body)) continue
    const hits = sel.split(',').map((x) => x.trim()).filter((x) => {
      if (own.test(x)) return false
      const parts = x.replace(/\([^)]*\)/g, '()').split(/[\s>+~]+/), last = parts.at(-1) ?? ''
      return mine(last) || (!!look.inner && new RegExp(`^${look.inner}(?![\\w-])`).test(last) && mine(parts.at(-2) ?? ''))
    })
    const props = body.replace(/\/\*[^]*?\*\//g, '').split(';').map((d) => (d.split(':')[0] ?? '').trim()).filter((p) => look.props.test(p))
    const start = m.index + head.length - head.replace(/^(\s|\/\*[^]*?\*\/)*/, '').length
    if (hits.length && props.length) found.push({ line: css.slice(0, start).split('\n').length, sel: hits[0]!, props })
  }
  return found
}

describe('공용 부품', () => {
  // 12/14 버그 「피드백 대화의 짧은 글이 두 글자씩 끊김」의 막기: 글 줄과 나란한 float는 말풍선처럼 글에 맞춰 폭을 재는 상자에서
  // 폭 계산에 더해지지 않아 글이 끊긴다(크롬 · 웹킷 모두). 나란히 둘 것은 flex · grid로 둔다
  it('화면 CSS는 float를 쓰지 않는다', () => {
    const bad = cssFiles(STYLES).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').flatMap((l, i) => /(^|[;{\s])float\s*:\s*(left|right)/.test(l) ? [`${path.relative(SRC, f)}:${i + 1}  ${l.trim()}`] : []))
    expect(bad, `\n${bad.join('\n')}\n`).toEqual([])
  })
  it('화면 CSS는 부품의 모양을 다시 적지 않는다', () => {
    const uses = files(SRC).map((f) => classUses(fs.readFileSync(f, 'utf8')))
    const css = cssFiles(STYLES).map((f) => [f, fs.readFileSync(f, 'utf8')] as const)
    const bad = LOOKS.flatMap((look) => {
      // 세 파일 이상에서 다른 요소에도 붙는 이름(on · mono · error-text …)은 여러 곳이 같이 쓰는 이름이라 그 부품의 클래스로 보지 않는다
      const shared = new Map<string, number>()
      for (const u of uses) for (const c of new Set(u.filter((x) => x.tag !== look.component).flatMap((x) => x.cls))) shared.set(c, (shared.get(c) ?? 0) + 1)
      const extra = new Set(uses.flat().filter((x) => x.tag === look.component).flatMap((x) => x.cls).filter((c) => (shared.get(c) ?? 0) < 3))
      return css.flatMap(([f, text]) => lookOverrides(text, look, extra).map((x) => `${path.relative(SRC, f)}:${x.line}  ${x.sel} { ${x.props.join(', ')} } → ${look.component}의 속성으로`))
    })
    expect(bad, `\n${bad.join('\n')}\n`).toEqual([])
    // 화면 파일 전체를 읽는 시험이라 파일이 늘면 느려진다. CI 기계에서 기본 5초에 걸리던 것(12/20)을 넉넉히 둔다
  }, 30000)
  it('부품의 제 규칙과 예외는 보지 않는다', () => {
    const look = LOOKS[0]!, extra = new Set(['go'])
    expect(lookOverrides('.a { color: red }\n.a.sm:hover { color: red }\nbutton.a { text-align: left }', look, extra)).toEqual([])
    expect(lookOverrides('.x .a { color: red; white-space: nowrap }', look, extra)).toEqual([{ line: 1, sel: '.x .a', props: ['color'] }])
    expect(lookOverrides('.go { font-size: 1px }', look, extra)).toEqual([{ line: 1, sel: '.go', props: ['font-size'] }])
    expect(lookOverrides('.go { margin: 0 }', look, extra)).toEqual([])
    expect(lookOverrides('/* 부품 예외: 제목 안 */\n.x .a { color: inherit }', look, extra)).toEqual([])
    const seg = LOOKS.find((l) => l.component === 'Segmented')!
    expect(lookOverrides('.segmented.small button.on:hover { color: red }\n.x .segmented button { padding: 0 }', seg, new Set())).toEqual([])
    expect(lookOverrides('.x .segmented > button { font-size: 1px }', seg, new Set())).toEqual([{ line: 1, sel: '.x .segmented > button', props: ['font-size'] }])
    expect(lookOverrides('.x:not(.on) { color: red }', seg, new Set(['on']))).toEqual([])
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
