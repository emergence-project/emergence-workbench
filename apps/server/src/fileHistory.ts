// 파일 하나의 이력 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ③′ 이력 보기).
// 노트 머리줄의 시계를 켜면 오른쪽 사이드바가 그 노트 파일을 고친 커밋 목록이 되고, 하나(또는 둘)를 고르면 그 사이 git diff를 본문에 겹친다.
// 재료는 git 기록뿐이다: 작성자 파일을 따로 두지 않는다. 에이전트 저장은 #419부터 에이전트 이름으로 커밋된다(agentCommit.ts).
import fs from 'node:fs'
import path from 'node:path'
import { git, gitBuffer, GIT_TIMEOUT } from './git.js'
import { locate } from './pathsync.js'
import type { FileCommit, FileHistory, FileLastChange, FileVersions } from '@rw/core/contract/history'

const MAX = 200
/** 에이전트로 보는 이름 · 메일 (agentCommit.ts의 NAMES와 메일 끝) */
const AGENT_NAMES = new Set(['claude', 'codex', 'gemini', 'agent', 'claude code'])
export const isAgent = (name: string, email = '') => AGENT_NAMES.has(name.trim().toLowerCase()) || email.trim().toLowerCase().endsWith('@agents.emergence-workbench') || /^noreply@anthropic\.com$/i.test(email.trim())

/** 커밋 본문의 Co-Authored-By 줄 */
export function coAuthors(body: string): { name: string; email: string }[] {
  return [...body.matchAll(/^co-authored-by:\s*(.+?)\s*<([^>]*)>\s*$/gim)].map((m) => ({ name: m[1]!, email: m[2]! }))
}

const SEP = '\u001e'

/** 사람 목록에서 같은 이름은 한 번만, 에이전트인지 붙여 */
const authorsOf = (people: { name: string; email: string }[]) => {
  const seen = new Set<string>()
  return people.filter((p) => p.name && !seen.has(p.name) && seen.add(p.name)).map((p) => ({ name: p.name, agent: isAgent(p.name, p.email) }))
}

/**
 * 문서 정보 칸 「고친 때」 (11/30 「화면 결정 모음」 8e): 이 파일의 마지막 커밋(쓴 날짜 %aI · 작성자와 Co-Authored-By)과
 * 커밋하지 않은 고침이 있는지. 짧은 읽기 둘(log -1 · status)을 함께 돌리고, 실패하면 그 값만 비운다(화면이 숨긴다).
 * block을 주면 파일 전체가 아니라 그 안의 한 항목만 본다(lastEntryChange)
 */
export async function lastChange(root: string, rel: string, block?: EntryLines): Promise<FileLastChange> {
  if (block) return lastEntryChange(root, rel, block)
  const [log, status] = await Promise.all([
    git(root, ['log', '-1', LAST_FORMAT, '--', rel], { timeout: GIT_TIMEOUT.read }).catch(() => ''),
    git(root, ['status', '--porcelain', '--untracked-files=all', '--', rel], { timeout: GIT_TIMEOUT.read }).catch(() => ''),
  ])
  return { commit: lastCommitIn(log), uncommitted: status.trim().length > 0 }
}

const LAST_FORMAT = '--format=%aI%x09%an%x09%ae%x09%b'
const NO_CHANGE: FileLastChange = { commit: null, uncommitted: false }
/** git log -1 LAST_FORMAT 출력 → 커밋. 없으면 null */
function lastCommitIn(log: string): FileLastChange['commit'] {
  const [at = '', name = '', email = '', ...body] = log.trim() ? log.split('\t') : []
  return at.trim() ? { at: at.trim(), authors: authorsOf([{ name, email }, ...coAuthors(body.join('\t'))]) } : null
}

/** 파일 안의 한 항목(논문의 bib 항목 · 그림의 figures.yaml 칸 등)의 줄 범위 (1부터, 끝 줄 포함). 항목이 없으면 null */
export type EntryLines = (text: string) => [number, number] | null

/**
 * 파일 전체가 아니라 그 안의 한 항목만 본 「고친 때」 (11/30 8e, 논문 · 그림): 마지막 커밋(HEAD의 그 항목 줄 범위로 git log -L)과,
 * 지금 파일의 그 항목이 HEAD의 것과 다르면 커밋하지 않은 고침. git 밖이거나 무시하는 파일(.gitignore)이면 둘 다 없음
 */
async function lastEntryChange(root: string, rel: string, block: EntryLines): Promise<FileLastChange> {
  const o = { timeout: GIT_TIMEOUT.read }
  if (await git(root, ['rev-parse', '--is-inside-work-tree'], o).catch(() => '') !== 'true') return NO_CHANGE
  if (await git(root, ['check-ignore', '-q', '--', rel], o).then(() => true, () => false)) return NO_CHANGE
  const work = (() => { try { return fs.readFileSync(path.join(root, rel), 'utf8') } catch { return '' } })()
  const head = await gitBuffer(root, ['show', `HEAD:./${rel}`], o).then((b) => b.toString('utf8'), () => null)
  const now = linesOf(work, block(work))
  const atHead = head === null ? null : block(head)
  if (!atHead) return { commit: null, uncommitted: now !== null }
  const log = await git(root, ['log', '-1', '-s', `-L${atHead[0]},${atHead[1]}:./${rel}`, LAST_FORMAT], { timeout: GIT_TIMEOUT.remote }).catch(() => '')
  return { commit: lastCommitIn(log), uncommitted: linesOf(head!, atHead) !== now }
}

const linesOf = (text: string, r: [number, number] | null) => (r ? text.split('\n').slice(r[0] - 1, r[1]).join('\n') : null)

/** 문서 하나가 여러 파일 · 항목이면(논문 = references.bib 항목 + papers.yaml 칸): 가장 최근 커밋과, 하나라도 커밋하지 않은 고침이 있는지 */
export async function lastChangeOf(root: string, targets: { rel: string; block?: EntryLines }[]): Promise<FileLastChange> {
  const all = await Promise.all(targets.map((x) => lastChange(root, x.rel, x.block).catch(() => NO_CHANGE)))
  const commit = all.map((x) => x.commit).filter((c): c is NonNullable<FileLastChange['commit']> => !!c).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null
  return { commit, uncommitted: all.some((x) => x.uncommitted) }
}

/** 줄 범위를 첫 줄부터 다음 항목 앞까지로 (끝의 빈 줄과 맨 앞의 # 주석 줄은 뺀다: 다음 항목에 붙은 주석) */
function rangeFrom(lines: string[], start: number, isNext: (l: string) => boolean): [number, number] {
  let end = start + 1
  while (end < lines.length && !isNext(lines[end]!)) end++
  while (end - 1 > start && /^(\s*|#.*)$/.test(lines[end - 1]!)) end--
  return [start + 1, end]
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** bib 파일에서 키 하나의 항목 (@type{키, … 다음 @ 앞까지) */
export function bibEntryLines(key: string): EntryLines {
  const head = new RegExp(`^\\s*@\\w+\\s*[{(]\\s*${escapeRe(key)}\\s*,`)
  return (text) => {
    const lines = text.split('\n')
    const start = lines.findIndex((l) => head.test(l))
    return start < 0 ? null : rangeFrom(lines, start, (l) => /^\s*@\w+\s*[{(]/.test(l))
  }
}

/** YAML 맨 위 칸 하나 (키: 줄부터 다음 맨 위 칸 앞까지). 따옴표로 감싼 키도 */
export function yamlEntryLines(key: string): EntryLines {
  const k = escapeRe(key)
  const head = new RegExp(`^(?:${k}|"${k}"|'${k}')\\s*:`)
  return (text) => {
    const lines = text.split('\n')
    const start = lines.findIndex((l) => head.test(l))
    return start < 0 ? null : rangeFrom(lines, start, (l) => /^[^\s#]/.test(l))
  }
}

/** 이 파일(저장소 안 상대 경로)을 고친 커밋, 최근이 위. 이름을 바꾼 것도 따라간다. git이 아니면 빈 목록 */
export async function fileHistory(root: string, rel: string): Promise<FileHistory> {
  let prefix = ''
  try { const at = await locate(root); prefix = at.rel ? `${at.rel}/` : '' } catch { return { commits: [] } }
  const out = await git(root, ['log', '--follow', `-n${MAX}`, `--format=${SEP}%H%x09%h%x09%cI%x09%an%x09%ae%x09%s%x09%b%x00`, '--name-only', '--', rel], { timeout: GIT_TIMEOUT.remote }).catch(() => '')
  const commits: FileCommit[] = []
  for (const chunk of out.split(SEP)) {
    if (!chunk.trim()) continue
    const [head = '', names = ''] = chunk.split('\0')
    const [hash, short, at, name, email, subject, ...body] = head.split('\t')
    if (!hash || !at) continue
    const file = names.split('\n').map((s) => s.trim()).find(Boolean) ?? ''
    const path = file.startsWith(prefix) ? file.slice(prefix.length) : file
    const authors = authorsOf([{ name: name ?? '', email: email ?? '' }, ...coAuthors(body.join('\t'))])
    commits.push({ hash, short: short ?? hash.slice(0, 7), at, subject: subject ?? '', authors, path: path || rel })
  }
  return { commits }
}

/** 그 커밋 때의 파일 글. 없던 파일이면 '' */
async function textAt(root: string, rev: string, rel: string): Promise<string> {
  return gitBuffer(root, ['show', `${rev}:./${rel}`], { timeout: GIT_TIMEOUT.remote }).then((b) => b.toString('utf8')).catch(() => '')
}

/**
 * 고른 커밋의 전 · 후 글. to만 주면 그 커밋 하나(부모 → 그 커밋), from도 주면 from 커밋 전 → to 커밋.
 * 경로는 이름을 바꾼 이력을 따라 그 커밋 때의 것을 쓴다.
 */
export async function fileVersions(root: string, rel: string, to: string, from?: string): Promise<FileVersions> {
  const { commits } = await fileHistory(root, rel)
  const at = (h: string) => commits.findIndex((c) => c.hash === h || c.short === h)
  const ti = at(to)
  const fi = from ? at(from) : ti
  if (ti < 0 || fi < 0) return { before: '', after: '', found: false }
  // 최근이 위: 더 오래된 쪽이 시작
  const [newer, older] = ti <= fi ? [commits[ti]!, commits[fi]!] : [commits[fi]!, commits[ti]!]
  const parentPath = commits[commits.indexOf(older) + 1]?.path ?? older.path
  const [before, after] = await Promise.all([textAt(root, `${older.hash}^`, parentPath), textAt(root, newer.hash, newer.path)])
  return { before, after, found: true }
}
