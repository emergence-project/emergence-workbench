// 결정 기록(.agents/decisions.md)은 지금 유효한 결정만 둔다 (명세 116, 12/18 사용자 승인. 덧붙이기만 하던 명세 49를 바꿨다).
// 결정이 바뀌면 그 자리를 고치고 없어진 결정은 지우므로, 바탕과 견주지 않고 지금 글의 꼴만 본다.
// `## 결정` 아래의 줄은 결정 줄(`- **D<번호>.** <결정>`)이나 그 아래 이유 줄(`  - 이유: <이유>`)이어야 한다.
// 번호는 겹치지 않고, 이유 줄은 결정 하나에 하나까지다. 머리말(규칙 설명)은 보지 않는다.
// 누가 고칠 수 있는지는 이 검사가 아니라 보호 경로의 `허락:` 줄이 지킨다 (scripts/ci/protected.mjs).
//
// node scripts/ci/check-decisions.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DECISIONS_FILE = '.agents/decisions.md'

export const DECISIONS_HEADING = '## 결정'
const DECISION = /^- \*\*D(\d+)\.\*\* \S.*$/
const REASON = /^ {2}- 이유: \S.*$/

/**
 * 결정 기록의 꼴을 본다.
 * @param {string | null} text 지금 글 (파일이 없으면 null)
 * @returns {string[]} 문제 문장 (비면 통과)
 */
export function checkShape(text) {
  if (text === null) return [`${DECISIONS_FILE}가 없습니다. 결정 기록 파일은 지우지 않습니다.`]
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const i = lines.indexOf(DECISIONS_HEADING)
  if (i < 0) return [`${DECISIONS_FILE}에 \`${DECISIONS_HEADING}\` 줄이 없습니다. 결정 줄은 그 아래에 둡니다.`]
  const problems = []
  const seen = new Set()
  /** 바로 앞 결정에 이유 줄을 달 수 있나: 결정 줄 바로 다음만 된다 */
  let reasonOk = false
  for (const line of lines.slice(i + 1)) {
    if (!line.trim()) continue
    const m = DECISION.exec(line)
    if (m) {
      const n = Number(m[1])
      if (seen.has(n)) problems.push(`번호가 겹칩니다 (D${n}): ${line}`)
      seen.add(n)
      reasonOk = true
    } else if (REASON.test(line)) {
      if (!reasonOk) problems.push(`이유 줄은 결정 줄 바로 아래에 하나만 둡니다: ${line}`)
      reasonOk = false
    } else {
      problems.push(`줄의 꼴이 틀렸습니다 (\`- **D<번호>.** <결정>\`이나 \`  - 이유: <이유>\`): ${line}`)
      reasonOk = false
    }
  }
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const file = path.join(root, DECISIONS_FILE)
  const problems = checkShape(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)
  if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
  console.log('결정 기록 검사 통과 (결정 줄과 이유 줄의 꼴)')
}
