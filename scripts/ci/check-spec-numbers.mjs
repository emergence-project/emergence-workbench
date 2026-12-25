// 명세 번호는 겹치지 않는다 (12/25 사용자 결정 「막기로 하고 허락」). 126과 127이 서로 다른 두 일에 쓰여, 번호만으로 명세를 가리킬 수 없었다.
// 살아 있는 명세(.agents/specs/)와 끝난 명세(archive/)를 함께 본다. 번호는 파일 이름 `<번호>-<이름>.md`의 앞 숫자다 (.agents/specs/README.md 「꼴」).
// 검사를 두기 전에 이미 겹친 것은 번호를 다시 매기지 않고 KEPT에 파일 이름으로 둔다: 같은 번호의 새 명세는 그래도 막는다.
// CI에서는 check-spec-numbers.test.mjs가 이 저장소의 명세로 이 검사를 돌린다 (pnpm test의 「요약 명령」).
//
// node scripts/ci/check-spec-numbers.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SPEC_DIRS = ['.agents/specs', '.agents/specs/archive']

/** 검사 전에 이미 겹친 명세. 늘리지 않는다 */
export const KEPT = [
  '117-hook-worktree-cwd.md', '117-shell-sandbox.md',
  '126-project-rules-edit.md', '126-shell-reading.md',
  '127-shell-reading-rest.md', '127-work-status-board.md',
]

/**
 * 같은 번호를 쓰는 명세를 찾는다.
 * @param {string[]} files 저장소 기준 경로 (`/` 구분)
 * @param {string[]} kept 이미 겹쳐서 두는 파일 이름
 * @returns {string[]} 문제 문장 (비면 통과)
 */
export function checkSpecNumbers(files, kept = KEPT) {
  /** @type {Map<number, string[]>} */
  const byNumber = new Map()
  for (const f of files) {
    const m = /^(\d+)-.+\.md$/.exec(path.posix.basename(f))
    if (m) byNumber.set(Number(m[1]), [...(byNumber.get(Number(m[1])) ?? []), f])
  }
  const next = Math.max(0, ...byNumber.keys()) + 1
  const problems = []
  for (const [n, same] of [...byNumber].sort(([a], [b]) => a - b)) {
    const names = same.map((f) => path.posix.basename(f))
    // 파일 이름이 다 다르고 모두 KEPT에 있을 때만 둔다: 같은 파일이 두 폴더에 남은 것은 겹친 것이다
    if (same.length < 2 || (new Set(names).size === names.length && names.every((x) => kept.includes(x)))) continue
    problems.push(`명세 번호가 겹칩니다 (${n}): ${same.join(' · ')}\n  새 명세의 번호를 바꾸세요. 명세만 보면 다음 번호는 ${next}이고, 할 일(.agents/todo.md)과 열린 PR의 명세에 더 큰 번호가 있으면 그다음입니다.`)
  }
  return problems
}

/** 저장소의 명세 파일 (저장소 기준 경로) */
export const specFiles = (/** @type {string} */ root) =>
  SPEC_DIRS.flatMap((d) => fs.readdirSync(path.join(root, d)).sort().map((f) => `${d}/${f}`))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const problems = checkSpecNumbers(specFiles(root))
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  console.log('명세 번호 검사 통과 (새로 겹친 번호 없음)')
}
