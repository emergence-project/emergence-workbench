import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

/**
 * 모듈이 서로 물려 불러오는지 보는 계산 (시험만 부른다: 화면 · 서버 · core의 importCycles.test.ts).
 * 12/22에 화면 모듈 60개가 한 고리여서 불러오는 차례에 따라 깨질 수 있었다. 그때 화면에만 시험을 두어, 서버에는 그 뒤로도 고리가 생기고 커졌다 (12/23).
 * 타입만 가져오는 import는 실행할 때 없으니 세지 않고, 늦게 불러오는 import('…')는 센다 (고리를 늦은 불러오기로 가리지 않게).
 * node와 typescript를 쓰므로 core의 index.ts에는 넣지 않는다.
 */

const sources = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name)
  return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) && !/\.(test|d)\.tsx?$/.test(e.name) ? [p] : []
})

/** 글 하나가 실행할 때 불러오는 상대 경로들 */
export function runtimeImports(file: string, text: string): string[] {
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
export function cycles(graph: Map<string, string[]>): string[][] {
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

/** root 아래 모듈(시험 · .d.ts 빼고)과 각 모듈이 실행할 때 불러오는 모듈. 이름은 root 기준 경로. 서버 · core가 적는 `./x.js`는 x.ts로 찾는다 */
export function moduleGraph(root: string): Map<string, string[]> {
  const files = sources(root)
  const known = new Set(files)
  return new Map(files.map((f) => [path.relative(root, f), runtimeImports(f, fs.readFileSync(f, 'utf8')).flatMap((spec) => {
    const base = path.resolve(path.dirname(f), spec)
    const bare = base.replace(/\.js$/, '')
    const hit = [base, `${base}.ts`, `${base}.tsx`, `${bare}.ts`, `${bare}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find((x) => known.has(x))
    return hit ? [path.relative(root, hit)] : []
  })]))
}
