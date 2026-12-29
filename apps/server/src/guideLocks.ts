// 잠긴 지침 (명세 126): 저장소 맨 위 AGENTS.md · CLAUDE.md와 workbench/rules/(한 겹 폴더 포함)의 규칙 가운데 머리말이 `locked: true`인 것. 사용자만 고친다.
// 셸이 쓰지 못하게 하는 것은 격리(agentSandbox.ts)이고, 격리가 없는 대화는 명령 판정(agentPolicy.ts)이 막는다. 둘 다 부를 때마다 여기서 다시 읽는다: 빈 목록을 내면 잠금이 풀린다.
// 앱의 다른 파일을 거의 불러오지 않는 잎 파일이다: guideFiles.ts는 판정과 서로 물린다 (importCycles.test.ts)
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import { realAt } from './envFolderParts.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'

/** 저장소 맨 위의 지침 파일 */
export const TOP_GUIDES: readonly string[] = ['AGENTS.md', 'CLAUDE.md']
const RULES = 'workbench/rules'
/** 규칙의 자리: 맨 위와 한 겹 폴더 (명세 158) */
const RULE = /^workbench\/rules\/(?:[^/]+\/)?[^/]+\.md$/

/** 이 글의 머리말이 잠겼는가 */
export function isLocked(raw: string): boolean {
  const f = frontMatter(raw)
  if (!f) return false
  try { const v: unknown = YAML.parse(f.yaml); return !!v && typeof v === 'object' && Reflect.get(v, 'locked') === true } catch { return false }
}

/** 없어서 못 읽은 것인가. 다른 까닭으로 못 읽으면 잠긴 것으로 본다: 읽지 못하게 만들어 잠금을 풀지 못하게 */
const gone = (e: unknown): boolean => { const code: unknown = e instanceof Error && 'code' in e ? e.code : undefined; return code === 'ENOENT' || code === 'ENOTDIR' }

/** 지금 잠긴 지침 파일의 절대 경로. 적힌 자리와 링크를 따라간 자리를 모두 준다 (CLAUDE.md가 AGENTS.md를 가리키는 링크면 둘 다). 규칙 폴더를 읽지 못하면 그 폴더를 통째로 준다 */
export function lockedGuides(repo: string): string[] {
  const root = realAt(repo), both = (f: string) => [path.resolve(repo, f), path.join(root, f)]
  const rules: string[] = [], shut: string[] = []
  const scan = (dir: string, deep: boolean): void => {
    try {
      for (const e of fs.readdirSync(path.join(repo, dir), { withFileTypes: true })) {
        if (e.name.startsWith('.')) continue
        if (e.isDirectory()) { if (deep) scan(`${dir}/${e.name}`, false) } else if (e.name.endsWith('.md')) rules.push(`${dir}/${e.name}`)
      }
    } catch (e) { if (!gone(e)) shut.push(...both(dir)) }
  }
  scan(RULES, true)
  return [...new Set([...shut, ...[...TOP_GUIDES, ...rules].flatMap((f) => {
    const at = path.join(repo, f), real = realAt(at)
    try { return isLocked(fs.readFileSync(at, 'utf8')) && isInside(root, real) ? [...both(f), real] : [] } catch (e) { return gone(e) ? [] : both(f) }
  })])]
}

/** 잠긴 지침의 저장소 기준 이름 */
export const lockedNames = (repo: string): string[] => [...new Set(lockedGuides(repo).map((f) => path.relative(realAt(repo), realAt(f)).split(path.sep).join('/')))]

/** 에이전트에게 알리는 길. 지침 제안 도구가 없는 대화에도 맞게 적는다 */
export const lockedSay = (file: string): string =>
  `${file} is locked guidance (\`locked: true\` in its front matter): only the user changes or unlocks it. Do not write it another way. Show the user the new text and the reason: with a tool that proposes guidance changes if you have one, otherwise in the conversation, and the user edits it in Project info › Rules and operations.`

/** 노트 도구로 지침 파일을 열거나 고치려 할 때 거절에 덧붙이는 길 (notPart, agentEdits.ts noteRow). 지침이 아니면 빈 글 */
export const guideNotNote = (file: string): string =>
  !TOP_GUIDES.includes(file) && !RULE.test(file) ? ''
    : t('. 지침 파일입니다. 읽기는 파일 읽기로 하고, 바꿀 글은 guide_propose로 제안합니다. 그 도구가 없으면 사용자에게 보입니다. 사용자는 프로젝트 정보 › 규칙과 운영에서 고칩니다',
      '. It is a guidance file: read it with a file read and propose a change with guide_propose. Without that tool, show the user the new text; the user edits it in Project info › Rules and operations')

/** 원고 · 노트의 파일이 아닐 때의 거절 (manuscript.ts) */
export const notPart = (file: string): string => `${t(`원고에 속한 파일이 아님: ${file}`, `Not a file of the manuscript: ${file}`)}${guideNotNote(file)}`

/** 잠긴 지침을 쓰려 할 때의 거절 (agentPolicy.ts Verdict의 deny) */
export const lockedDenied = (repo: string, at: string): { kind: 'deny'; reason: string; message: string } => {
  const file = path.relative(realAt(repo), realAt(at)).split(path.sep).join('/')
  return { kind: 'deny', reason: t(`잠긴 지침이라 고치지 않습니다: ${file}`, `Not changed: locked guidance: ${file}`), message: `Not written: ${lockedSay(file)}` }
}
