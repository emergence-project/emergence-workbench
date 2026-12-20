#!/usr/bin/env node
// 시안(HTML)에 앱 CSS를 그대로 복사해 넣는다 (.agents/skills/rw-guide-consistency 「부품은 저장소에서 찾아 쓴다」).
// 쓰는 법: pnpm agent:mockup-css <시안.html> [화면 CSS …]
//   앱이 읽는 차례대로 tokens.css → styles/base.css → styles/parts.css(@import를 풀어서) → 시안이 그리는 화면의 CSS(인자, 예: styles/overview.css)를 붙인다.
//   처음에는 시안의 첫 <style> 앞에 넣고, 그 뒤로는 「앱 CSS 복사」 표시 사이를 통째로 바꾸므로 여러 번 돌려도 된다. 앱 CSS를 고치면 다시 돌린다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps/web/src')
const START = '<!-- 앱 CSS 복사 시작'
const END = '<!-- 앱 CSS 복사 끝 -->'

function read(rel) {
  const file = path.join(SRC, rel)
  return fs.readFileSync(file, 'utf8').replace(/@import\s+'([^']+)';/g, (_, imp) => {
    const sub = path.relative(SRC, path.resolve(path.dirname(file), imp))
    return `/* ── ${sub} ── */\n${read(sub)}`
  })
}

const [page, ...screens] = process.argv.slice(2)
if (!page) { console.error('쓰는 법: pnpm agent:mockup-css <시안.html> [styles/화면.css …]'); process.exit(1) }
const css = ['tokens.css', 'styles/base.css', 'styles/parts.css', ...screens].map((rel) => `/* ── ${rel} ── */\n${read(rel)}`).join('\n')
const block = `${START} (pnpm agent:mockup-css가 만듦, 손으로 고치지 않음: 출처 apps/web/src, 화면 CSS ${screens.join(' ') || '없음'}) -->\n<style id="app-css">\n${css}\n</style>\n${END}\n`
let html = fs.readFileSync(page, 'utf8')
html = html.includes(START)
  ? html.slice(0, html.indexOf(START)) + block + html.slice(html.indexOf(END) + END.length + 1)
  : html.replace(/<style[\s>]/, (m) => `${block}${m}`) // 시안 스타일보다 앞: 부품 규칙은 앱 것, 시안 껍데기 규칙(.hidden 등)은 시안 것이 이긴다
fs.writeFileSync(page, html)
console.log(`${path.basename(page)}: 앱 CSS ${Math.round(css.length / 1024)}KB 넣음`)
