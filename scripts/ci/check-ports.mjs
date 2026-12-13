// 이식 안내서와 소개의 동기화 (11/19 사용자 결정 "이식 안내서와 앱 소개가 동기화되게"): docs/ports/<이름>.md는 다른 앱의 에이전트가
// 읽고 같은 기능을 만드는 안내서다. 앱 소개(docs/about/<쪽>/<절>.md, 12/12 명세 26 PR 4에서 옮김)는 사용자에게 보이는 동작을, 안내서는 구현을 맡는다.
// - 짝: 안내서 머리 about:에 적은 절 파일은 port: '<이름>'을 갖고, port를 가진 절은 그 안내서의 about:에 적혀 있다
// - 경로: 안내서 머리 about: · code:의 경로가 모두 있다. 목록(docs/ports/README.md)과 소개 › 단축키와 파일 위치의 「다른 앱에 옮기기」 절이 안내서를 모두 적는다
//   (그 절은 12/8에 .md로 옮겼다: 한국어 · 영어 본문마다 [docs/ports/<이름>.md](…/docs/ports/<이름>.md) 링크가 있는지 본다.
//   옛 GUIDES 배열은 두 언어 목록을 함께 만들어 한쪽만 빠질 수 없었다. 12/8 독립 검토)
// PR마다 코드와 안내서를 맞추라는 검사는 11/27에 뺐다(규칙 점검 ports-sync): 8일 동안 커밋 234개 중 74개가 「이식 안내서: 그대로」 줄을 썼고
// 안내서로 실제 옮긴 일은 없었다. 안내서는 다른 앱에 옮길 때 그 코드와 맞춰 고친다(docs/ports/README.md).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PORTS_DIR = 'docs/ports'
export const INDEX_SECTION = 'docs/about/reference/porting-guides.md'

/** 안내서 머리(--- 사이)의 about: · code: 목록 */
export function parseGuide(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text)
  if (!m) return null
  const lists = { about: [], code: [] }
  let key = null
  for (const line of (m[1] ?? '').split('\n')) {
    const head = /^(\w+):\s*$/.exec(line)
    if (head) { key = head[1] === 'about' || head[1] === 'code' ? head[1] : null; continue }
    const item = /^\s+-\s+(\S+)\s*$/.exec(line)
    if (item && key) lists[key].push(item[1])
  }
  return lists
}

/**
 * 절 파일 글에 적힌 port 이름들.
 * .tsx는 글 전체의 port: '<이름>'을, .md는 머리말(--- 사이)의 port: 줄만 읽는다. about-md.ts처럼 따옴표가 없어도 된다
 */
export const portsIn = (source, file = '') => {
  if (!file.endsWith('.md')) return new Set([...source.matchAll(/\bport: '([\w-]+)'/g)].map((x) => x[1]))
  const head = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(source)?.[1] ?? ''
  return new Set([...head.matchAll(/^port:\s*['"]?([\w-]+)['"]?\s*$/gm)].map((x) => x[1]))
}
/** .md 절 글의 한국어 · 영어 본문 (머리말 · 주석 밖). 표시가 없으면 빈 글 */
export const langBodies = (source) => {
  const ko = /<!-- ko -->([\s\S]*?)(?=<!-- en -->|$)/.exec(source)?.[1] ?? ''
  const en = /<!-- en -->([\s\S]*)$/.exec(source)?.[1] ?? ''
  return { ko, en }
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 본문에 그 안내서로 가는 링크가 있는가: 글자와 주소 끝이 모두 docs/ports/<이름>.md */
export const linksGuide = (body, name) => new RegExp(`\\[${escape(`${PORTS_DIR}/${name}.md`)}\\]\\([^)\\s]*/${escape(`${PORTS_DIR}/${name}.md`)}\\)`).test(body)
const addPort = (file, name) => file.endsWith('.md') ? `이 절의 머리말에 port: ${name}을 더하세요` : `이 절의 ko와 en에 port: '${name}'을 더하세요`

/**
 * 검사 결과: 문제 문장 목록 (비면 통과)
 * guides: { 이름: 안내서 글 }, sections: { 절 파일: 글 }(소개의 모든 절 파일), exists(경로), index: README 글, indexSection: 소개 목록 절 글,
 * @param {{ guides: Record<string, string>, sections: Record<string, string>, exists: (p: string) => boolean, index: string, indexSection: string }} input
 */
export function checkPorts({ guides, sections, exists, index, indexSection }) {
  const problems = []
  const parsed = {}
  for (const [name, text] of Object.entries(guides)) {
    const g = parseGuide(text)
    if (!g || !g.about.length || !g.code.length) { problems.push(`${PORTS_DIR}/${name}.md 머리에 about:(소개 절 파일)과 code:(구현 파일) 목록이 없습니다 (--- 사이, 줄마다 "  - 경로").`); continue }
    parsed[name] = g
    for (const p of [...g.about, ...g.code]) if (!exists(p)) problems.push(`${PORTS_DIR}/${name}.md에 적힌 ${p}이 없습니다. 옮겼으면 안내서의 경로를 고치세요.`)
    for (const p of g.about) if (exists(p) && !portsIn(sections[p] ?? '', p).has(name)) problems.push(`${p}에 port: '${name}'이 없습니다. ${addPort(p, name)} (${PORTS_DIR}/${name}.md가 이 절을 가리킴).`)
    if (!index.includes(`(${name}.md)`)) problems.push(`${PORTS_DIR}/README.md 목록에 ${name}.md가 없습니다.`)
    const bodies = langBodies(indexSection)
    for (const lang of /** @type {const} */ (['ko', 'en'])) if (!linksGuide(bodies[lang], name)) problems.push(`소개 «다른 앱에 옮기기» 절(${INDEX_SECTION})의 ${lang} 본문에 [${PORTS_DIR}/${name}.md](…/${PORTS_DIR}/${name}.md) 링크가 없습니다.`)
  }
  for (const [file, source] of Object.entries(sections)) {
    for (const name of portsIn(source, file)) {
      if (!(name in guides)) problems.push(`${file}의 port: '${name}'에 맞는 안내서 ${PORTS_DIR}/${name}.md가 없습니다.`)
      else if (parsed[name] && !parsed[name].about.includes(file)) problems.push(`${file}에 port: '${name}'이 있는데 ${PORTS_DIR}/${name}.md 머리 about:에 이 파일이 없습니다.`)
    }
  }
  return problems
}

/** 절 파일인가: 옛 형식 .tsx와 새 형식 .md (packages/core/src/about-md.ts) */
export const isSectionFile = (name) => /\.(tsx?|md)$/.test(name)

/** 소개의 절 파일들: { 경로: 글 } */
const sectionFiles = (dir) => Object.fromEntries(fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = `${dir}/${e.name}`
  return e.isDirectory() ? Object.entries(sectionFiles(p)) : isSectionFile(e.name) ? [[p, fs.readFileSync(p, 'utf8')]] : []
}))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  process.chdir(root)
  const read = (p) => fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : ''
  const guides = Object.fromEntries(fs.readdirSync(PORTS_DIR).filter((f) => f.endsWith('.md') && f !== 'README.md')
    .map((f) => [f.replace(/\.md$/, ''), read(`${PORTS_DIR}/${f}`)]))
  const problems = checkPorts({
    guides, sections: { ...sectionFiles('docs/about'), ...sectionFiles('apps/web/src/about') }, exists: (p) => fs.existsSync(p),
    index: read(`${PORTS_DIR}/README.md`), indexSection: read(INDEX_SECTION),
  })
  if (problems.length) { console.error(problems.map((p) => `✗ ${p}`).join('\n')); process.exit(1) }
  console.log(`이식 안내서 검사 통과 (안내서 ${Object.keys(guides).length}개)`)
}
