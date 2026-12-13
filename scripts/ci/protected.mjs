// 보호 목록: 개발 원칙(.agents/rules/development.md) 「Never changed without permission」(고정 사본은 「허락 없이 고치지 않는 것」) 아래 항목의 백틱 경로다(12/4 사용자 결정 「보호 영역」).
// 이 목록 하나에서 두 장치가 나온다:
// - Claude Code 묻기 규칙(.claude/settings.json의 permissions.ask)은 손으로 고치고, protected.test.mjs가 이 목록과 같은지 본다 (askRules).
// - CI(.github/workflows/protected.yml)가 보호 경로를 고친 PR의 설명에 `허락:` 줄이 있는지 본다 (아래 check).
// 경로는 `폴더/`(그 아래 모두)나 확장자가 있는 파일 이름이다. `~/`로 시작하는 경로는 이 맥의 폴더라 묻기 규칙에만 쓴다.
// CI는 설치 없이 이 파일만 돌리므로 node 기본 모듈만 쓴다.
//
// node scripts/ci/protected.mjs check <바뀐 파일 목록 파일>   (PR 설명은 환경 변수 PR_BODY)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LIST_FILE = '.agents/rules/development.md'
/** 목록 항목의 머리줄: 정본은 영어다(12/12 「내부 기록은 중요하고 공통적인 것들만 일부 바꿔두자」). 한국어 머리줄은 고정 사본 app-guide/가 쓴다 */
const HEADS = ['- **Never changed without permission.**', '- **허락 없이 고치지 않는 것.**']
/** PR 설명에서 허락을 적는 줄: 줄 처음의 `허락:` 뒤에 글이 있어야 한다 */
export const PERMISSION_LINE = /^허락:[ \t]*\S/m

const isPath = (p) => p.endsWith('/') || /\.[a-z]+$/i.test(p)
/** 경로처럼 보이는 백틱(/ 나 ~ 가 든 것): 경로 꼴이 아니면 조용히 빼지 않고 멈춘다 (빠진 경로는 보호되지 않으므로) */
const looksLikePath = (p) => p.includes('/') || p.startsWith('~')

/**
 * 소개 절(md 글 전체)에서 보호 경로를 읽는다. 한국어 부분의 그 항목 아래, 다음 항목(`- `로 시작하는 줄)까지의 들여 쓴 줄을 본다.
 * 빈 줄 · 더 깊이 들여 쓴 줄도 목록 안이다. 경로가 아닌 백틱(`baseHash` 같은 이름)은 뺀다.
 */
export function protectedPaths(md) {
  const ko = md.split('<!-- en -->')[0]
  const at = HEADS.map((h) => ko.indexOf(h)).filter((n) => n >= 0)
  if (!at.length) throw new Error(`보호 목록 항목을 찾지 못했습니다: ${HEADS.join(' / ')}`)
  // 머리줄이 둘이면 어느 목록이 정본인지 모른다: 짧은 목록이 이겨 보호가 빠지지 않게 멈춘다
  if (HEADS.reduce((n, h) => n + ko.split(h).length - 1, 0) > 1) throw new Error('보호 목록 항목이 둘 이상입니다')
  const i = Math.min(...at)
  const sub = []
  for (const line of ko.slice(i).split('\n').slice(1)) {
    if (line.trim() && !/^\s/.test(line)) break
    sub.push(line)
  }
  const tokens = sub.flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1]))
  const bad = tokens.filter((p) => looksLikePath(p) && (/\s/.test(p) || !isPath(p)))
  if (bad.length) throw new Error(`보호 목록의 경로 꼴이 틀렸습니다 (폴더는 /로 끝나고, 파일은 확장자가 있어야 합니다): ${bad.join(', ')}`)
  const paths = [...new Set(tokens.filter(isPath))]
  if (!paths.length) throw new Error('보호 목록에 경로가 하나도 없습니다')
  return paths
}

/** 저장소 안의 파일(저장소 기준 경로)이 보호 경로인가 */
export const isProtected = (file, paths) => paths.some((p) => !p.startsWith('~') && (p.endsWith('/') ? file.startsWith(p) : file === p))

/** Claude Code 묻기 규칙: 고치는 도구(Edit)가 보호 경로를 쓰기 전에 사용자에게 묻는다 */
export function askRules(paths) {
  return paths.map((p) => {
    const pattern = p.startsWith('~') ? p : `/${p}`
    return `Edit(${pattern.endsWith('/') ? `${pattern}**` : pattern})`
  })
}

/** PR 설명에서 보이지 않는 곳(HTML 주석, 코드 블록)은 뺀다: 양식에 남은 예시 줄이 허락으로 읽히지 않게 */
const visible = (body) => (body ?? '').replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/^ {0,3}(```|~~~)[\s\S]*?(^ {0,3}\1|$(?![\s\S]))/gm, '')

/** PR 하나 판정: 보호 경로를 고쳤는데 허락 줄이 없으면 ok가 아니다 */
export function judge({ files, body, paths }) {
  const touched = [...new Set(files.filter((f) => isProtected(f, paths)))].sort()
  return { touched, ok: !touched.length || PERMISSION_LINE.test(visible(body)) }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'check') {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const listFile = process.argv[3]
  if (!listFile) { console.error('사용법: node scripts/ci/protected.mjs check <바뀐 파일 목록 파일>'); process.exit(2) }
  const files = fs.readFileSync(listFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)
  const paths = protectedPaths(fs.readFileSync(path.join(root, LIST_FILE), 'utf8'))
  const { touched, ok } = judge({ files, body: process.env.PR_BODY, paths })
  if (!touched.length) console.log('보호 경로를 고치지 않았습니다.')
  else {
    console.log(`보호 경로를 고쳤습니다:\n${touched.map((f) => `  - ${f}`).join('\n')}`)
    console.log(ok ? 'PR 설명에 허락 줄이 있습니다.' : 'PR 설명에 `허락:` 줄이 없습니다. 사용자가 이 변경을 허락한 말을 `허락: <날짜> 「사용자의 말」` 꼴로 적으세요 (소개 › 개발 원칙).')
  }
  process.exit(ok ? 0 : 1)
}
