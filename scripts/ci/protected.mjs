// 보호 목록: 소개 › 개발 원칙 「허락 없이 고치지 않는 것」 아래 항목의 백틱 경로다(12/4 사용자 결정 「보호 영역」).
// 이 목록 하나에서 두 장치가 나온다:
// - pnpm agent:guide가 Claude Code 묻기 규칙(.claude/settings.json의 permissions.ask)을 만든다 (askRules).
// - CI(.github/workflows/protected.yml)가 보호 경로를 고친 PR의 설명에 `허락:` 줄이 있는지 본다 (아래 check).
// 경로는 `폴더/`(그 아래 모두)나 확장자가 있는 파일 이름이다. `~/`로 시작하는 경로는 이 맥의 폴더라 묻기 규칙에만 쓴다.
// CI는 설치 없이 이 파일만 돌리므로 node 기본 모듈만 쓴다.
//
// node scripts/ci/protected.mjs check <바뀐 파일 목록 파일>   (PR 설명은 환경 변수 PR_BODY)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LIST_FILE = 'apps/web/src/about/principles/development-principles.md'
const START = '- **허락 없이 고치지 않는 것.**'
/** PR 설명에서 허락을 적는 줄: 줄 처음의 `허락:` 뒤에 글이 있어야 한다 */
export const PERMISSION_LINE = /^허락:[ \t]*\S/m

/** 소개 절(md 글 전체)에서 보호 경로를 읽는다. 한국어 부분의 그 항목 아래 들여 쓴 줄만 본다 */
export function protectedPaths(md) {
  const ko = md.split('<!-- en -->')[0]
  const i = ko.indexOf(START)
  if (i < 0) throw new Error(`보호 목록 항목을 찾지 못했습니다: ${START}`)
  const sub = []
  for (const line of ko.slice(i).split('\n').slice(1)) {
    if (!line.startsWith('  - ')) break
    sub.push(line)
  }
  const paths = sub.flatMap((l) => [...l.matchAll(/`([^`\s]+)`/g)].map((m) => m[1])).filter((p) => p.endsWith('/') || /\.[a-z]+$/i.test(p))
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

/** PR 하나 판정: 보호 경로를 고쳤는데 허락 줄이 없으면 ok가 아니다 */
export function judge({ files, body, paths }) {
  const touched = [...new Set(files.filter((f) => isProtected(f, paths)))].sort()
  return { touched, ok: !touched.length || PERMISSION_LINE.test(body ?? '') }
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
