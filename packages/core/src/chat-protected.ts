/**
 * 보호 목록 (12/4 D3): 개발 원칙 「Never changed without permission」(고정 사본과 소개는 「허락 없이 고치지 않는 것」) 아래 항목의 백틱 경로.
 * 같은 계산이 scripts/ci/protected.mjs에 있다(CI는 설치 없이 그 파일만 돌린다). chat-protected.test.ts가 두 쪽의 결과를 견준다.
 * 앱 고치기 대화의 판정(agentPolicy.ts judgeApp)이 이 목록으로 보호 경로를 고치기 전에 사용자에게 묻는다.
 */

/** 목록이 있는 소개 절 (앱 저장소 기준) */
export const PROTECTED_LIST_FILE = '.agents/rules/development.md'
/** 목록 항목의 머리줄: 정본(.agents/rules/development.md)은 영어, 고정 사본 app-guide/는 한국어다 (12/12) */
const HEADS = ['- **Never changed without permission.**', '- **허락 없이 고치지 않는 것.**'] as const

const isPath = (p: string) => p.endsWith('/') || /\.[a-z]+$/i.test(p)
const looksLikePath = (p: string) => p.includes('/') || p.startsWith('~')

/** 소개 절(md 글 전체)에서 보호 경로를 읽는다. 꼴이 틀리거나 목록이 비면 던진다 (빠진 경로는 보호되지 않으므로) */
export function protectedPaths(md: string): string[] {
  const ko = md.split('<!-- en -->')[0] ?? ''
  const at = HEADS.map((h) => ko.indexOf(h)).filter((n) => n >= 0)
  if (!at.length) throw new Error(`보호 목록 항목을 찾지 못했습니다: ${HEADS.join(' / ')}`)
  // 머리줄이 둘이면 어느 목록이 정본인지 모른다: 짧은 목록이 이겨 보호가 빠지지 않게 멈춘다
  if (HEADS.reduce((n, h) => n + ko.split(h).length - 1, 0) > 1) throw new Error('보호 목록 항목이 둘 이상입니다')
  const i = Math.min(...at)
  const sub: string[] = []
  for (const line of ko.slice(i).split('\n').slice(1)) {
    if (line.trim() && !/^\s/.test(line)) break
    sub.push(line)
  }
  const tokens = sub.flatMap((l) => [...l.matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? ''))
  const bad = tokens.filter((p) => looksLikePath(p) && (/\s/.test(p) || !isPath(p)))
  if (bad.length) throw new Error(`보호 목록의 경로 꼴이 틀렸습니다: ${bad.join(', ')}`)
  const paths = [...new Set(tokens.filter(isPath))]
  if (!paths.length) throw new Error('보호 목록에 경로가 하나도 없습니다')
  return paths
}

/** 경로를 견줄 꼴로 접는다. 대소문자와 호환 글자를 가리지 않는다: 맥의 파일 시스템은 「goalſ」(긴 s)도 goals로 연다 (12/4 D3 독립 검토). 더 막는 쪽으로 접는다 */
export const foldPath = (s: string) => s.normalize('NFKC').toUpperCase().toLowerCase()
/** 목록에 같은 파일이 있는가: 맥에서 New.ts 와 new.ts 는 같은 파일이다 (할 일 103) */
export const hasPath = (list: readonly string[], file: string) => list.some((x) => foldPath(x) === foldPath(file))
/** 저장소 안의 파일(저장소 기준 경로, / 로 나눔)이 보호 경로인가. ~ 로 시작하는 경로(이 맥의 폴더)는 저장소 밖이라 보지 않는다 */
export function isProtected(file: string, paths: readonly string[]): boolean {
  const f = foldPath(file)
  return paths.some((p) => {
    if (p.startsWith('~')) return false
    const q = foldPath(p)
    return q.endsWith('/') ? f.startsWith(q) : f === q
  })
}
