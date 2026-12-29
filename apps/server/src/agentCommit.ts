// 에이전트 저장은 에이전트 이름으로 따로 커밋 (11/8 15:16 피드백 진행 ①, 시안 N7ik 7절):
// 에이전트가 앱으로 노트 · 개념노트를 고치면(MCP note_edit · concept_edit) 그 파일 하나만 에이전트를 작성자로 커밋해 올린다.
// 그래야 git blame이 문단마다 사람이 썼는지 에이전트가 썼는지 안다(뒤의 ② 내 문단은 제안으로 · ③ 여백 띠가 이것을 읽는다).
// 사람이 커밋하지 않은 고침이 그 파일에 이미 있으면 섞이므로 커밋하지 않는다(지금처럼 나중에 사람이 올린다).
// 커밋하는 내용은 에이전트가 쓴 순간의 글이다. 커밋을 기다리는 사이 사람이 그 파일에 쓴 글은 커밋하지 않은 고침으로 남는다 (exactCommit.ts).
// 올리기는 기록 올리기와 같은 길(pathsync.ts: 그 파일만, GitHub 최신 위에, 이 컴퓨터의 브랜치를 옮겨 저절로 받기가 막히지 않게).
import { commitExact } from './exactCommit.js'
import { FIX_REVERT, SMALL_FIX } from './fileHistory.js'
import { offDefaultBranch } from './gitsync.js'
import { git } from './git.js'
import { locate, locateFile, publishPaths, type PathPublishResult } from './pathsync.js'
import type { FileWrite } from './writeLog.js'
import path from 'node:path'

const NAMES: Record<string, string> = { claude: 'Claude', 'claude-code': 'Claude', codex: 'Codex', gemini: 'Gemini' }

/** 에이전트 이름 → git 작성자 (사용자가 더한 x-이름은 이름만). 메일 주소는 실제로 받지 않는 표시용 */
export function agentAuthor(agent: string | undefined): { name: string; email: string } {
  const key = (agent ?? '').trim().toLowerCase()
  const name = NAMES[key] ?? (agent?.trim().replace(/^x-/, '') || 'Agent')
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent'
  return { name, email: `${slug}@agents.emergence-workbench` }
}

/** 이 파일이 든 git 저장소의 맨 위. 쓰기 전에 알아 둔다(쓴 차례 그대로 저장소 줄에 서게). git 밖이면 null. base = 그 파일을 담는 폴더: 그 안에 따로 있는 저장소의 파일이면 null */
export async function repoTopOf(abs: string, base?: string): Promise<string | null> {
  if (!abs || !path.isAbsolute(abs)) return null
  if (base) return (await locateFile(base, abs))?.top ?? null
  try { return (await locate(path.dirname(abs))).top } catch { return null }
}

/**
 * 한 요청이 쓴 것(writeLog.ts)만 커밋해 올린다. 기본 브랜치가 아니면 하지 않는다.
 * 쓴 바로 뒤 기다림 없이 부른다: 이어지는 저장이 쓴 차례대로 커밋되어야 뒤의 것이 앞의 것 위에 얹힌다 (exactCommit.ts)
 */
function publishWrites(top: string, writes: FileWrite[], messageOf: (rels: string[]) => string, author?: { name: string; email: string }): Promise<PathPublishResult> {
  return publishPaths(top, [], {
    message: '', adopt: true, merge: true, ...(author && { author }),
    ownCommit: async (who) => (await offDefaultBranch(top)) ? null : commitExact(top, writes, messageOf, who),
  })
}

/** 에이전트가 쓴 것을 에이전트 이름으로 커밋해 올린다. fixes = 바로 고친 작은 실수의 이유 (버전 기록이 읽는다, agentSmallFix.ts). summary는 커밋하는 경로를 받아 만들 수도 있다 (routes/agentFileCommits.ts) */
export function commitAgentWrite(top: string, writes: FileWrite[], agent: string | undefined, summary?: string | ((rels: string[]) => string), fixes: string[] = []): Promise<PathPublishResult> {
  const author = agentAuthor(agent)
  return publishWrites(top, writes, (rels) => {
    const what = (typeof summary === 'function' ? summary(rels) : summary)?.replace(/\s+/g, ' ').trim().slice(0, 72)
    return `${author.name}: ${what || `edit ${path.basename(rels[0] ?? '')}`}${fixes.length ? `\n\n${fixes.map((x) => `${SMALL_FIX}: ${x.replace(/\s+/g, ' ').trim()}`).join('\n')}` : ''}`
  }, author)
}

/** 버전 기록에서 되돌린 작은 고침 (commit): 내 이름으로 커밋한다 */
export const commitFixRevert = (top: string, writes: FileWrite[], commit: string): Promise<PathPublishResult> =>
  publishWrites(top, writes, (rels) => `작은 고침 되돌리기: ${path.basename(path.dirname(rels[0] ?? '')) || path.basename(rels[0] ?? '')}\n\n${FIX_REVERT}: ${commit}`)

/** 사용자가 옮긴 운영 문서 (명세 158): 내 이름으로 커밋한다 */
export const commitUserMove = (top: string, writes: FileWrite[], what: string): Promise<PathPublishResult> =>
  publishWrites(top, writes, () => what.replace(/\s+/g, ' ').trim().slice(0, 100))

/**
 * 작업 노트를 앞의 글로 되돌린 것 (명세 156): 내 이름으로 커밋한다. agent = 되돌린 글을 쓴 에이전트. 함께 적지 않으면
 * 에이전트의 문단이 사람 문단으로 보여 다음 고침이 모두 제안이 된다
 */
export function commitRestore(top: string, writes: FileWrite[], commit: string, agent: { name: string; email: string } | null): Promise<PathPublishResult> {
  return publishWrites(top, writes, (rels) => `앞의 글로 되돌리기: ${/\/operations\//.test(rels[0] ?? '') ? path.basename(rels[0]!) : path.basename(path.dirname(rels[0] ?? ''))}\n\nRestores: ${commit}${agent ? `\n\nCo-Authored-By: ${agent.name} <${agent.email}>` : ''}`)
}

/**
 * 받은 제안(11/16 시안 2절 ②)은 내 이름으로 커밋하고 그 에이전트를 Co-Authored-By로 함께 적는다.
 * 내 이름만 남기면 에이전트 문장이 사람 문단으로 보여 다음 에이전트 고침이 제안으로 막힌다.
 * agent = null: 내가 고쳐서 승인한 글이라 내 이름만 적는다. 내가 쓴 문단이므로 다음 에이전트 고침은 제안이 된다 (12/27)
 */
export function commitTakenSuggestion(top: string, writes: FileWrite[], agent: string | undefined | null, title: string): Promise<PathPublishResult> {
  const co = agent === null ? null : agentAuthor(agent)
  const what = title.replace(/\s+/g, ' ').trim().slice(0, 60)
  return publishWrites(top, writes, (rels) => `제안 받기: ${what || path.basename(rels[0] ?? '')}${co ? `\n\nCo-Authored-By: ${co.name} <${co.email}>` : ''}`)
}

/** 에이전트의 쓰기가 커밋으로 남았나. 올리기(push)만 실패했으면 커밋은 남아 있다 */
export const wasCommitted = (file: string, commit: Promise<PathPublishResult>, failed: (e: unknown) => void): Promise<boolean> => commit.then((r) => !!r.commit, async (e: unknown) => {
  failed(e)
  return !(await git(path.dirname(file), ['status', '--porcelain', '--', file]).catch(() => 'unknown'))
})
