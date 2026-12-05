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

describe('공용 부품', () => {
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
