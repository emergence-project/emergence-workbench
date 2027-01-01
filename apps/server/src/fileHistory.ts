// 파일 하나의 이력 (11/8 15:16 논의 → 11/16 「시안은 다 추천대로」, 시안 N7ik 2절 ③′ 버전 기록).
// 노트 머리줄의 시계를 켜면 오른쪽 사이드바가 그 노트 파일을 고친 커밋 목록이 되고, 하나(또는 둘)를 고르면 그 사이 git diff를 본문에 겹친다.
// 재료는 git 기록뿐이다: 작성자 파일을 따로 두지 않는다. 에이전트 저장은 #419부터 에이전트 이름으로 커밋된다(agentCommit.ts).
import fs from 'node:fs'
import path from 'node:path'
import { git, gitBuffer, GIT_TIMEOUT } from './git.js'
import { BLOCK_KINDS, blockHead, blockKindName, matchBlock, parseNoteBlocks, type BlockMark } from '@rw/core'
import { fixUndone } from './agentEditsDiff.js'
import { currentBranch, locate, locateFile } from './pathsync.js'
import type { FileChange, FileChangePlace, FileCommit, FileHistory, FileLastChange, FileSaved, FileVersions } from '@rw/core/contract/history'

const MAX = 200
/** 에이전트로 보는 이름 · 메일 (agentCommit.ts의 NAMES와 메일 끝) */
const AGENT_NAMES = new Set(['claude', 'codex', 'gemini', 'agent', 'claude code'])
export const isAgent = (name: string, email = '') => AGENT_NAMES.has(name.trim().toLowerCase()) || email.trim().toLowerCase().endsWith('@agents.emergence-workbench') || /^noreply@anthropic\.com$/i.test(email.trim())

/** 커밋 본문의 Co-Authored-By 줄 */
export function coAuthors(body: string): { name: string; email: string }[] {
  return [...body.matchAll(/^co-authored-by:\s*(.+?)\s*<([^>]*)>\s*$/gim)].map((m) => ({ name: m[1]!, email: m[2]! }))
}

/** 작은 실수를 바로 고친 커밋의 표시와 이유 · 그것을 되돌린 커밋의 표시 (커밋 글의 끝 줄, 명세 136 5) */
export const SMALL_FIX = 'Small-Fix', FIX_REVERT = 'Small-Fix-Reverts'
const trailers = (body: string, name: string) => [...body.matchAll(new RegExp(`^${name}: *(.*)$`, 'gm'))].map((m) => m[1]!.trim())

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

/**
 * 저장본이 언제 · 누가 · 어느 커밋과 브랜치의 것인지 (병합 편집기). base = 파일을 담은 프로젝트나 라이브러리 폴더.
 * git 밖이거나 git에 올리지 않는 파일이면 쓴 때만 준다
 */
export async function savedState(base: string, abs: string): Promise<FileSaved> {
  const mtime = fs.statSync(abs).mtime.toISOString(), at = await locateFile(base, abs)
  if (!at) return { mtime }
  const [last, short, branch] = await Promise.all([
    lastChange(at.top, at.rel),
    git(at.top, ['log', '-1', '--format=%h', '--', at.rel], { timeout: GIT_TIMEOUT.read }).catch(() => ''),
    currentBranch(at.top),
  ])
  return { mtime, ...((last.commit || last.uncommitted) && { git: { branch, short: short.trim(), last } }) }
}

/** 노트 정보 칸의 「고친 때」와 「쓴 이」 (명세 156): 마지막 커밋에 더해 이 파일을 고친 모두를, 먼저 쓴 이부터. 이름을 바꾸거나 옮긴 이력도 따라간다 */
export async function noteLastChange(root: string, rel: string): Promise<FileLastChange> {
  const [last, log] = await Promise.all([
    lastChange(root, rel),
    git(root, ['log', '--follow', `--format=%an%x09%ae%x09%b${SEP}`, '--', rel], { timeout: GIT_TIMEOUT.remote }).catch(() => ''),
  ])
  const writers = authorsOf(log.split(SEP).filter((x) => x.trim()).reverse().flatMap((c) => {
    const [name = '', email = '', ...body] = c.trim().split('\t')
    return [{ name, email }, ...coAuthors(body.join('\t'))]
  }))
  return { ...last, ...(writers.length && { writers }) }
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

/** 인용 표시를 뗀 블록의 한 줄. 첫 줄이면 제목(없으면 종류) */
const blockLine = (line: string) => {
  const text = line.replace(/^ {0,3}>[ \t]?/, '')
  const head = blockHead(text)
  return head ? head.title || blockKindName(head.kind) : text
}

/** git log -L이 낸 그 블록의 diff에서 늘고 준 줄 수와 바뀐 첫 줄. 만든 커밋이면 제목 다음의 글을 보인다 */
function blockChange(diff: string): FileChange {
  const lines = diff.slice(Math.max(0, diff.search(/^@@ /m))).split('\n').filter((l) => !l.startsWith('@@'))
  const of = (mark: string) => lines.filter((l) => l.startsWith(mark)).map((l) => l.slice(1))
  const plus = of('+'), minus = of('-')
  const head = lines.map((l) => blockHead(l.slice(1).replace(/^ {0,3}>[ \t]?/, ''))).find((h) => h)
  const kind = !minus.length ? 'add' : !plus.length ? 'del' : 'edit'
  const shown = (plus.length ? plus : minus).filter((l) => blockLine(l).trim())
  const made = kind === 'add' && plus.length === lines.filter(Boolean).length
  return { added: plus.length, removed: minus.length, more: 0, places: [{ where: 'section', section: head ? blockKindName(head.kind) : '', kind, text: snippet(blockLine(shown[made && shown.length > 1 ? 1 : 0] ?? '')) }] }
}

/** 그 블록의 줄을 고친 커밋과 그 diff (git log -L이 줄을 따라 거슬러 간다). HEAD에 그 블록이 없으면 null */
async function blockCommits(root: string, rel: string, mark: BlockMark): Promise<Map<string, FileChange> | null> {
  const head = await textAt(root, 'HEAD', rel)
  const b = matchBlock(parseNoteBlocks(head), mark)
  if (!b) return null
  const line = (at: number) => head.slice(0, at).split('\n').length
  const out = await git(root, ['log', `-n${MAX}`, `-L${line(b.from)},${line(b.to)}:./${rel}`, '--no-ext-diff', '--no-color', `--format=${SEP}%H%x00`], { timeout: GIT_TIMEOUT.remote })
  return new Map(out.split(SEP).filter((x) => x.trim()).map((x) => { const [hash = '', diff = ''] = x.split('\0'); return [hash.trim(), blockChange(diff)] }))
}

/** 주소의 n · kind · title · label → 블록. 없거나 틀리면 undefined */
export function blockMarkOf(q: { n?: string; kind?: string; title?: string; label?: string }): BlockMark | undefined {
  const kind = BLOCK_KINDS.find((k) => k === q.kind), n = Number(q.n)
  return kind && Number.isInteger(n) && n >= 0 ? { n, kind, title: q.title ?? '', ...(q.label && { label: q.label }) } : undefined
}

/** 이 파일(저장소 안 상대 경로)을 고친 커밋, 최근이 위. 이름을 바꾼 것도 따라간다. git이 아니면 빈 목록. block을 주면 그 블록을 고친 것만 */
export async function fileHistory(root: string, rel: string, block?: BlockMark): Promise<FileHistory> {
  if (block) {
    const [{ commits }, at] = await Promise.all([fileHistory(root, rel), blockCommits(root, rel, block)])
    return { commits: at ? commits.flatMap((c) => { const change = at.get(c.hash); return change ? [{ ...c, change }] : [] }) : [] }
  }
  let prefix = ''
  try { const at = await locate(root); prefix = at.rel ? `${at.rel}/` : '' } catch { return { commits: [] } }
  const out = await git(root, ['log', '--follow', `-n${MAX}`, `--format=${SEP}%H%x09%h%x09%cI%x09%an%x09%ae%x09%s%x09%b%x00`, '--name-only', '--', rel], { timeout: GIT_TIMEOUT.remote }).catch(() => '')
  const commits: FileCommit[] = [], undone = new Set<string>()
  for (const chunk of out.split(SEP)) {
    if (!chunk.trim()) continue
    const [head = '', names = ''] = chunk.split('\0')
    const [hash, short, at, name, email, subject, ...body] = head.split('\t')
    if (!hash || !at) continue
    const file = names.split('\n').map((s) => s.trim()).find(Boolean) ?? ''
    const path = file.startsWith(prefix) ? file.slice(prefix.length) : file
    const authors = authorsOf([{ name: name ?? '', email: email ?? '' }, ...coAuthors(body.join('\t'))])
    const text = body.join('\t'), reasons = trailers(text, SMALL_FIX)
    for (const h of trailers(text, FIX_REVERT)) undone.add(h) // 최근이 위라 되돌린 커밋이 먼저 나온다
    commits.push({ hash, short: short ?? hash.slice(0, 7), at, subject: subject ?? '', authors, path: path || rel, ...(reasons.length && { fix: { reasons: reasons.filter(Boolean), ...(undone.has(hash) && { reverted: true }) } }) })
  }
  return { commits }
}

/** 한 번에 견주는 작은 고침 수 (하나에 git show 둘) */
const FIXES_AT_ONCE = 8

/**
 * 버전 기록 화면과 되돌리기가 보는 이력: 되돌린 커밋이 없어도 지금 글에서 이미 되돌아간 작은 고침이면 reverted.
 * 올리지 않은 고침이 섞인 노트의 되돌리기는 커밋하지 않으므로 커밋 글로는 알 수 없다. 이력 파일을 따로 두지 않고 지금 글과 견준다
 */
export async function noteHistory(root: string, rel: string, block?: BlockMark): Promise<FileHistory> {
  const { commits } = await fileHistory(root, rel, block)
  const open = commits.filter((c) => c.fix && !c.fix.reverted)
  if (!open.length) return { commits }
  const now = await fs.promises.readFile(path.join(root, rel), 'utf8').catch(() => null)
  if (now === null) return { commits }
  const undone = new Set<string>()
  for (let i = 0; i < open.length; i += FIXES_AT_ONCE) {
    await Promise.all(open.slice(i, i + FIXES_AT_ONCE).map(async (c) => {
      const [before, after] = await Promise.all([textAt(root, `${c.hash}^`, c.path), textAt(root, c.hash, c.path)])
      if (fixUndone(before, after, now)) undone.add(c.hash)
    }))
  }
  return { commits: commits.map((c) => (c.fix && undone.has(c.hash) ? { ...c, fix: { ...c.fix, reverted: true } } : c)) }
}

/** 그 커밋 때의 파일 글. 없던 파일이면 '' */
export async function textAt(root: string, rev: string, rel: string): Promise<string> {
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

const NO_FILE_CHANGE: FileChange = { added: 0, removed: 0, places: [], more: 0 }
const PLACES = 3
const SNIP = 80

/** 줄마다 그 줄이 든 절(head = 그 줄이 절 제목): 절 제목(Markdown #, LaTeX \section), 파일 머리의 속성(--- 사이), 첫 제목 앞. 코드 울타리 안의 #은 제목이 아니다 */
function sectionsOf(text: string, tex: boolean): { where: FileChangePlace['where']; section: string; head?: true }[] {
  const lines = text.split('\n')
  const out: { where: FileChangePlace['where']; section: string; head?: true }[] = []
  let now: { where: FileChangePlace['where']; section: string } = { where: 'top', section: '' }
  const metaEnd = !tex && lines[0]?.trim() === '---' ? lines.findIndex((l, i) => i > 0 && l.trim() === '---') : -1
  let fence = false
  lines.forEach((l, i) => {
    if (i <= metaEnd) { out.push({ where: 'meta', section: '' }); return }
    if (!tex && /^\s*(```|~~~)/.test(l)) fence = !fence
    const title = fence ? undefined : headingOf(l, tex)
    if (title !== undefined) now = { where: 'section', section: title }
    out.push(title !== undefined ? { ...now, head: true } : now)
  })
  return out
}

/** 절 제목 줄이면 그 제목, 아니면 undefined */
function headingOf(line: string, tex: boolean): string | undefined {
  const m = tex ? /\\(?:sub)*section\*?\{(.+)\}/.exec(line) : /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
  return m ? m[1]!.trim() : undefined
}

/** 카드에 보일 한 줄: 목록 · 인용 기호를 떼고 앞부분만 */
const snippet = (line: string) => {
  const chars = [...line.replace(/^\s*(?:[-*+]|\d+[.)]|>)\s+/, '').trim()]
  return chars.length > SNIP ? `${chars.slice(0, SNIP).join('')}…` : chars.join('')
}

/**
 * 커밋 하나의 diff(-U0)와 그 커밋 뒤의 글에서: 늘고 준 줄 수, 바뀐 곳을 절마다 한 줄로(파일 차례, 앞의 셋).
 * 절은 덩어리에서 처음 더한 글 줄의 자리로 정한다(지우기만 했으면 지운 제목, 없으면 지운 자리). 한 절의 덩어리가 더하기뿐이면 add, 지우기뿐이면 del, 그 밖은 edit
 */
export function changedPlaces(diff: string, after: string, tex = false): FileChange {
  const where = sectionsOf(after, tex)
  const at = (line: number) => where[Math.min(Math.max(line, 1), where.length) - 1] ?? { where: 'top' as const, section: '' }
  const places: FileChangePlace[] = []
  let added = 0, removed = 0
  let hunk: { start: number; plus: string[]; minus: string[] } | null = null
  const close = () => {
    if (!hunk) return
    const { start, plus, minus } = hunk
    hunk = null
    if (!plus.length && !minus.length) return
    const firstText = plus.findIndex((l) => l.trim())
    const gone = minus.map((l) => headingOf(l, tex)).find((x) => x !== undefined)
    const spot = plus.length ? at(start + Math.max(firstText, 0)) : gone !== undefined ? { where: 'section' as const, section: gone } : at(start)
    const kind = !minus.length ? 'add' : !plus.length ? 'del' : 'edit'
    // 보일 글은 제목이 아닌 첫 줄: 더한 줄은 그 줄의 자리로(코드 울타리 안의 #은 글이다), 지운 줄은 모양으로 가린다
    const text = snippet(plus.length ? plus.find((l, i) => l.trim() && !at(start + i).head) ?? '' : minus.find((l) => l.trim() && headingOf(l, tex) === undefined) ?? '')
    const same = places.find((p) => p.where === spot.where && p.section === spot.section)
    if (same) { if (same.kind !== kind) same.kind = 'edit'; if (!same.text) same.text = text }
    else places.push({ ...spot, kind, text })
  }
  for (const line of diff.split('\n')) {
    const head = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
    if (head) { close(); hunk = { start: Number(head[1]), plus: [], minus: [] }; continue }
    if (line.startsWith('diff --git')) { close(); continue }
    if (!hunk) continue
    if (line.startsWith('+')) { added++; hunk.plus.push(line.slice(1)) }
    else if (line.startsWith('-')) { removed++; hunk.minus.push(line.slice(1)) }
  }
  close()
  return { added, removed, places: places.slice(0, PLACES), more: Math.max(0, places.length - PLACES) }
}

/** 지난 커밋은 바뀌지 않는다: 한 번 계산한 것은 둔다 (오래된 것부터 버림) */
const changeCache = new Map<string, Promise<FileChange>>()
const CHANGE_CACHE = 500

/**
 * 커밋 하나가 이 파일에서 바꾼 것 (12/1 이력 카드 본문줄). rel은 그 커밋 때의 경로(FileCommit.path).
 * git 둘(그 커밋의 -U0 diff, 그 커밋 뒤의 글)만 읽는다. 목록의 모든 커밋이 아니라 화면에 보이는 카드만 부른다
 */
export function fileChange(root: string, rel: string, hash: string): Promise<FileChange> {
  const key = `${root}\0${rel}\0${hash}`
  const hit = changeCache.get(key)
  if (hit) return hit
  const o = { timeout: GIT_TIMEOUT.remote }
  const job = Promise.all([
    git(root, ['log', '-1', '--follow', '-p', '-U0', '--no-ext-diff', '--no-color', '--format=', hash, '--', rel], o),
    textAt(root, hash, rel),
  ]).then(([diff, after]) => changedPlaces(diff, after, /\.tex$/i.test(rel)))
  changeCache.set(key, job)
  if (changeCache.size > CHANGE_CACHE) changeCache.delete(changeCache.keys().next().value!)
  // 읽지 못한 것(git 밖 · 시간 넘김)은 두지 않는다: 다음에 다시 읽는다
  return job.catch(() => { changeCache.delete(key); return NO_FILE_CHANGE })
}
