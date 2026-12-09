// 결정 기록(.agents/decisions.md)은 줄을 더하기만 한다 (명세 49, 12/10 사용자 승인).
// PR의 바탕과 견주어 `## 기록` 아래의 옛 줄이 하나도 빠지거나 바뀌지 않고 같은 차례로 남아 있는지 본다.
// 더한 줄은 결정 줄(`- D<번호> · …`)이나 `  - 바뀜: D<번호>`여야 한다. 머리말(규칙 설명)은 고칠 수 있다.
// 비교 기준: ABOUT_BASE(CI의 PR 기준 커밋), 없으면 origin/main과 갈라진 곳. 둘 다 없거나 바탕에 파일이 없으면 건너뛴다 (check-about.mjs와 같다).
//
// node scripts/ci/check-decisions.mjs
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DECISIONS_FILE = '.agents/decisions.md'

export const RECORD_HEADING = '## 기록'
/** 더할 수 있는 줄: 결정 줄과 그 아래 `바뀜:` 줄 */
const ALLOWED = [/^- D\d+ · .+/, /^ {2}- 바뀜: D\d+$/]

/** `## 기록` 아래의 비지 않은 줄 (없으면 null). 머리말은 규칙 설명이라 고칠 수 있다 */
function records(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const i = lines.indexOf(RECORD_HEADING)
  return i < 0 ? null : lines.slice(i + 1).filter((l) => l.trim())
}

/**
 * 바탕의 기록 줄이 지금 글에 같은 차례로 모두 있고(부분 수열), 더한 줄이 결정 줄이나 `바뀜:` 줄인지 본다.
 * @param {string} before 바탕의 글
 * @param {string | null} after 지금 글 (파일이 없으면 null)
 * @returns {string[]} 문제 문장 (비면 통과)
 */
export function appendOnly(before, after) {
  if (after === null) return [`${DECISIONS_FILE}를 지웠습니다. 결정 기록은 지우지 않습니다.`]
  const old = records(before) ?? []
  const now = records(after)
  if (now === null) return [`${DECISIONS_FILE}에 \`${RECORD_HEADING}\` 줄이 없습니다. 결정 줄은 그 아래에 둡니다.`]
  const problems = []
  let j = 0
  for (const line of old) {
    while (j < now.length && now[j] !== line) {
      if (!ALLOWED.some((r) => r.test(now[j]))) problems.push(`더한 줄의 꼴이 틀렸습니다 (\`- D<번호> · …\`나 \`  - 바뀜: D<번호>\`): ${now[j]}`)
      j++
    }
    if (j === now.length) return [`${DECISIONS_FILE}의 옛 줄이 빠지거나 바뀌었습니다: ${line}\n  옛 줄은 고치지 않고, 바뀐 결정은 그 줄 아래에 \`  - 바뀜: D<번호>\`를 답니다.`]
    j++
  }
  for (const l of now.slice(j)) if (!ALLOWED.some((r) => r.test(l))) problems.push(`더한 줄의 꼴이 틀렸습니다 (\`- D<번호> · …\`나 \`  - 바뀜: D<번호>\`): ${l}`)
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
  let base = process.env.ABOUT_BASE
  if (!base) { try { base = git('merge-base', 'origin/main', 'HEAD').trim() } catch { /* 없음 */ } }
  let before = null
  if (base) {
    // 바탕 커밋을 못 읽으면 조용히 건너뛰지 않고 멈춘다 (얕은 checkout 등). 커밋은 있고 파일만 없을 때만 건너뛴다
    try { git('cat-file', '-e', `${base}^{commit}`) } catch { console.error(`결정 기록 검사: 바탕 커밋 ${base}을 읽지 못했습니다`); process.exit(1) }
    try { git('cat-file', '-e', `${base}:${DECISIONS_FILE}`); before = git('show', `${base}:${DECISIONS_FILE}`) } catch { /* 바탕에 파일 없음 */ }
  }
  if (before === null) {
    console.log('결정 기록 검사: 비교할 바탕이 없어 건너뜁니다')
  } else {
    const file = path.join(root, DECISIONS_FILE)
    const problems = appendOnly(before, fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null)
    if (problems.length) { console.error(problems.join('\n')); process.exit(1) }
    console.log('결정 기록 검사 통과 (옛 줄이 모두 그대로)')
  }
}
