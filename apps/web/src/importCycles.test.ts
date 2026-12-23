import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// 화면 모듈이 서로 물려 불러오지 않는지 본다 (12/22: 60개가 한 고리여서 불러오는 차례에 따라 깨질 수 있었고, 하나만 떼어 불러오거나 시험할 수 없었다).
// 실패하면 둘이 함께 쓰는 조각(상수 · 훅 · 작은 부품)을 작은 파일로 옮겨 양쪽이 그 파일을 부르게 한다.
// 타입만 가져오는 import는 실행할 때 없으니 세지 않고, 늦게 불러오는 import('…')는 센다 (고리를 늦은 불러오기로 가리지 않게).

const ROOT = path.dirname(fileURLToPath(import.meta.url))

const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) && !/\.(test|d)\.tsx?$/.test(e.name) ? [p] : []
})

/** 글 하나가 실행할 때 불러오는 상대 경로들 */
function runtimeImports(file: string, text: string): string[] {
  const out: string[] = []
  const add = (x: ts.Expression | undefined) => { if (x && ts.isStringLiteralLike(x) && x.text.startsWith('.')) out.push(x.text) }
  const typeOnly = (list: ts.NodeArray<ts.ImportSpecifier | ts.ExportSpecifier>) => list.length > 0 && list.every((e) => e.isTypeOnly)
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) {
      const c = n.importClause
      const named = c?.namedBindings && ts.isNamedImports(c.namedBindings) ? c.namedBindings.elements : undefined
      if (!c?.isTypeOnly && !(!c?.name && named && typeOnly(named))) add(n.moduleSpecifier)
    } else if (ts.isExportDeclaration(n)) {
      if (!n.isTypeOnly && !(n.exportClause && ts.isNamedExports(n.exportClause) && typeOnly(n.exportClause.elements))) add(n.moduleSpecifier)
    } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) add(n.arguments[0])
    ts.forEachChild(n, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))
  return out
}

/** 서로 물린 모듈 묶음들 (Tarjan의 강한 연결 성분 가운데 둘 이상인 것) */
function cycles(graph: Map<string, string[]>): string[][] {
  const index = new Map<string, number>()
  const stack: string[] = [], on = new Set<string>(), out: string[][] = []
  const visit = (v: string): number => {
    let least = index.size
    index.set(v, least)
    stack.push(v)
    on.add(v)
    for (const w of graph.get(v) ?? []) {
      if (!index.has(w)) least = Math.min(least, visit(w))
      else if (on.has(w)) least = Math.min(least, index.get(w) ?? least)
    }
    if (least === index.get(v)) {
      const group = stack.splice(stack.indexOf(v))
      for (const w of group) on.delete(w)
      if (group.length > 1) out.push(group.sort())
    }
    return least
  }
  for (const v of graph.keys()) if (!index.has(v)) visit(v)
  return out
}

function webGraph(): Map<string, string[]> {
  const files = sources(ROOT)
  const known = new Set(files)
  return new Map(files.map((f) => [path.relative(ROOT, f), runtimeImports(f, fs.readFileSync(f, 'utf8')).flatMap((spec) => {
    const base = path.resolve(path.dirname(f), spec)
    const hit = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find((x) => known.has(x))
    return hit ? [path.relative(ROOT, hit)] : []
  })]))
}

describe('화면 모듈의 불러오기', () => {
  it('서로 물린 모듈이 없다', () => {
    const graph = webGraph()
    expect(graph.size).toBeGreaterThan(300) // 파일을 못 찾아 그냥 통과하지 않게
    expect(cycles(graph)).toEqual([])
  }, 30_000) // 화면 파일을 모두 읽는다: 컴퓨터가 바쁘면 5초를 넘는다

  it('물린 묶음을 찾고, 타입만 가져온 것은 세지 않는다', () => {
    expect(cycles(new Map([['a', ['b']], ['b', ['c']], ['c', ['b']], ['d', ['a']]]))).toEqual([['b', 'c']])
    const text = `import type { A } from './a'\nimport { type B } from './b'\nimport { c, type D } from './c'\nexport type { E } from './e'\nexport { f } from './f'\nimport './g.css'\nconst h = () => import('./h')`
    expect(runtimeImports('x.ts', text)).toEqual(['./c', './f', './g.css', './h'])
  })
})
