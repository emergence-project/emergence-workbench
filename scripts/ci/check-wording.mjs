// 화면 문구 검사 (.agents/design/design-system.md 5절 "풀어 쓴 말", 10/30): 화면 글에 풀어 쓴 말이 늘지 않게 한다.
// 피할 말은 이름 사전 docs/names.yaml 한 곳에서 온다(12/12 할 일 9). 하나는 풀어 쓴 말(wording)이다. 다른 하나는 이름마다의 avoid.ko다(12/9 사용자 결정).
// 사전의 말 가운데 괄호로 뜻을 단 말 · 한 글자 말 · 사전의 이름인 말은 글로 가릴 수 없어 건너뛰고, 건너뛴 말을 한 줄로 알린다.
// 두 곳에 다 있는 말은 풀어 쓴 말이 맡는다(한 번만 센다). 화면 요소 이름(kind: screen)의 쓰지 않을 말은 세지 않는다(그 일부를 디자인 검사가 막는다).
// 수는 wording.json 한 곳에 둔다: terms는 풀어 쓴 말의 { 말: max }, names는 사전의 말의 { 말: max }. 지금 남은 수보다 많아지면 실패하고, 줄었으면 max를 낮추라고 알린다.
// 셀 말에 max가 없거나, terms · names에 셀 말이 아닌 것이 남으면 실패한다. 순수 함수는 wording-lib.mjs에 있다.
// 보는 글: 화면 코드(.ts · .tsx)의 한국어 글자(문자열 · 템플릿 · JSX 글). 소개 본문(about/)과 data-ui 값(부품에 넘기는 ui 포함), 주석, 테스트는 보지 않는다.
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { compareTerms, nameTerms, wordingTerms } from './wording-lib.mjs'

/** @returns {{ where: string, text: string }[]} */
function screenTexts(ts, root) {
  const files = []
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) { if (e.name !== 'about') walk(p) } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) files.push(p)
    }
  }
  walk(root)
  const out = []
  for (const f of files) {
    const tree = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const add = (node, text) => {
      text = text.replace(/\s+/g, ' ').trim()
      if (/[가-힣]/.test(text)) out.push({ where: `${f.slice(root.length)}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`, text })
    }
    const visit = (node) => {
      if (ts.isJsxAttribute(node) && /^(data-ui|ui$)/.test(node.name.getText(tree))) return
      if (ts.isPropertyAssignment(node) && node.name.getText(tree) === 'ui') return
      if (ts.isImportDeclaration(node)) return
      if (ts.isJsxText(node) || ts.isStringLiteralLike(node)) add(node, node.text)
      else if (ts.isTemplateExpression(node)) [node.head, ...node.templateSpans.map((s) => s.literal)].forEach((part) => add(node, part.text))
      ts.forEachChild(node, visit)
    }
    visit(tree)
  }
  return out
}

const ts = createRequire(new URL('../../apps/web/package.json', import.meta.url))('typescript')
const YAML = createRequire(new URL('../../apps/server/package.json', import.meta.url))('yaml')
const root = new URL('../../apps/web/src/', import.meta.url).pathname
const { terms: termMaxes = {}, names: maxes = {} } = JSON.parse(readFileSync(new URL('./wording.json', import.meta.url), 'utf8'))
const dict = YAML.parse(readFileSync(new URL('../../docs/names.yaml', import.meta.url), 'utf8'))
const { terms, stale } = wordingTerms(dict, termMaxes)
const fromNames = nameTerms(dict, terms, maxes)
console.log(`이름 사전에서 건너뛴 말 ${fromNames.skipped.length}가지: ${fromNames.skipped.join(' · ')}`)
const all = [...terms, ...fromNames.terms]
const { problems, lower } = compareTerms(all, screenTexts(ts, root))
if (stale.length) problems.push(`scripts/ci/wording.json terms에 이름 사전의 풀어 쓴 말이 아닌 것이 있다. 지운다: ${stale.join(' · ')}`)
if (fromNames.stale.length) problems.push(`scripts/ci/wording.json names에 사전의 셀 말이 아닌 것이 있다. 지운다: ${fromNames.stale.join(' · ')}`)
if (lower.length) console.warn(`줄었다: scripts/ci/wording.json의 max를 낮춘다 (${lower.join(' · ')})`)
if (problems.length) {
  console.error(`화면 문구 검사 실패 ${problems.length}가지. 이름 사전(docs/names.yaml)의 쓸 말로 적는다:\n` + problems.join('\n'))
  process.exit(1)
}
const left = all.reduce((n, t) => n + t.max, 0)
console.log(`화면 문구 검사 통과: 풀어 쓴 말 ${terms.length}가지 · 이름 사전 ${fromNames.terms.length}가지${left ? `, 아직 남은 곳 ${left}` : ''}`)
