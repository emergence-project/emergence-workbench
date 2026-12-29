import { isUtf8 } from 'node:buffer'
import fs from 'node:fs'
import { mergeJournalText } from '@rw/core'
import os from 'node:os'
import path from 'node:path'
import { git as gitAt, gitBuffer, gitRun, innerIn, withoutInner } from './git.js'
import { withRepoLock } from './repoLock.js'
import { t } from './i18n.js'
import { writeAtomic } from './fsutil.js'

/**
 * 이 컴퓨터에서 남긴 사용자 기록(앱 피드백, 연구의 코멘트 등)만 GitHub에 올려 클라우드의 Claude가 읽게 한다.
 * 정한 경로 밖은 절대 올리지 않고, 작업 트리·HEAD도 바꾸지 않는다(원고와 다른 에이전트의 작업을 건드리지 않는다).
 *
 * 1. 정한 경로의 변경만 이 컴퓨터에 커밋한다.
 * 2. GitHub가 이 컴퓨터보다 앞서 있거나, 이 컴퓨터에 경로 밖을 바꾼 커밋이 있으면(뒤에서 되돌렸어도), GitHub 최신 커밋 위에
 *    정한 경로의 파일만 얹은 커밋을 따로 만들어 올린다. 이 컴퓨터의 커밋은 다음 git pull·앱 업데이트 때 합쳐진다
 *    (같은 내용이라 충돌 없이 사라진다).
 * 3. GitHub에서도 그 파일이 이 컴퓨터가 모르는 내용으로 바뀌었으면 아무것도 올리지 않고 멈춘다.
 *    합쳐 올린 다른 곳의 고침이 이 컴퓨터의 글에서 통째로 빠졌으면(옛 글이 다시 저장됨, lostMerge) 그 파일만 빼고 올린 뒤 알린다 (12/29).
 *
 * 연구 저장소의 기록(코멘트)은 두 가지를 더 켠다 (opts, 10/15):
 * - merge: 3의 경우 파일마다 `git merge-file`로 세 갈래 합치기를 해 본다(공통 조상 · 이 컴퓨터 · GitHub). 모두 깨끗이 합쳐지면
 *   합친 글을 작업 트리에 쓰고 커밋한 뒤 2처럼 GitHub 위에 올린다. 하나라도 부딪히면 아무것도 바꾸지 않고 멈춘다.
 * - adopt: 2로 올린 뒤, 이 컴퓨터에만 있는 커밋이 모두 정한 경로 안이면 `git reset --keep <올린 커밋>`으로 이 컴퓨터의 브랜치를
 *   올린 커밋으로 옮긴다(앞선 커밋 0개). 그래야 저절로 받기(gitsync.ts autoPull)가 막히지 않는다. 내용은 올린 커밋에 그대로 있다.
 *   경로 밖에서 바뀌는 파일이 이 컴퓨터에서 고쳐져 있거나(--keep이 거절) git이 추적하지 않는 파일(무시한 파일 포함)과 이름이 같으면
 *   옮기지 않고 그대로 둔다(다음 받기 때 합친다). 앱 피드백은 켜지 않는다(개인 저장소는 pullPersonal이 따로 받는다).
 */
export interface PathPublishResult {
  /** 이번에 이 컴퓨터에 만든 커밋 (짧은 해시). 바뀐 것이 없었으면 null */
  commit: string | null
  pushed: boolean
  /** GitHub에 올린 파일 */
  files: string[]
  message: string
  /** adopt: 이 컴퓨터의 브랜치를 올린 커밋으로 옮겼는지 */
  adopted?: boolean
  /** merge: GitHub의 글과 합친 파일 */
  merged?: string[]
}

export interface PathPublishOptions {
  message: string
  /** GitHub 위에 따로 올린 뒤 이 컴퓨터의 브랜치를 그 커밋으로 옮긴다 (이 컴퓨터의 커밋이 모두 정한 경로 안일 때만) */
  adopt?: boolean
  /** GitHub에서도 바뀐 파일을 세 갈래로 합쳐 본다 (부딪히면 멈춘다) */
  merge?: boolean
  /** merge: 파일마다 줄 단위(git merge-file) 대신 쓸 합치기 (없으면 줄 단위. 앱 피드백은 항목 단위, feedbackMerge.ts) */
  mergeText?: (file: string) => ((base: string, ours: string, theirs: string) => string | null) | undefined
  /** GitHub와 주고받는(fetch · push) 시간 한도. 큰 파일(논문 PDF)을 올릴 때 (기본 GIT_TIMEOUT.remote) */
  timeout?: number
  /** 커밋의 작성자 (없으면 이 저장소의 git 사용자). 에이전트 저장을 에이전트 이름으로 (agentCommit.ts) */
  author?: { name: string; email: string }
  /**
   * 1의 커밋을 작업 트리 대신 이것이 만든다 (저장소 줄 안에서 부른다). 에이전트 저장이 그 요청이 쓴 내용만 커밋하게 (agentCommit.ts · exactCommit.ts).
   * 돌려준 경로만 올린다. null이면 커밋할 것이 없어 올리지도 않는다
   */
  ownCommit?: (author: Record<string, string>) => Promise<{ commit: string; paths: string[]; message: string } | null>
}

export class PathSyncError extends Error {
  constructor(message: string, readonly commit: string | null = null) { super(message) }
}

const firstLine = (e: unknown) => String((e as { stderr?: string }).stderr || (e as Error).message || e).split('\n').find((l) => l.trim()) ?? t('알 수 없는 오류', 'Unknown error')

const git = (root: string, args: string[], extraEnv: Record<string, string> = {}) => gitAt(root, args, { env: extraEnv })
const lines = (s: string) => s.split('\n').filter(Boolean)
/** 파일 이름은 -z 출력으로 읽는다: 줄 단위 출력은 따옴표 · 탭 · 줄바꿈 · 역슬래시가 든 이름을 감싸서 그 파일을 찾지 못한다 */
const names = (s: string) => s.split('\0').filter(Boolean)
/** 작업 트리 파일이 앞서 읽은 바이트와 같은가. 기다리지 않고 바로 본다 */
function sameBytes(file: string, before: Buffer | undefined): boolean {
  try { return !!before && fs.readFileSync(file).equals(before) } catch { return false }
}

const blobOf = (root: string, rev: string, file: string) => git(root, ['rev-parse', '--verify', '--quiet', `${rev}:${file}`]).catch(() => null)

function checkPaths(paths: string[]): void {
  if (!paths.length) throw new PathSyncError(t('올릴 경로가 없습니다', 'No paths to push'))
  for (const p of paths) {
    if (!p || p === '.' || path.isAbsolute(p) || p.split(/[\\/]/).includes('..')) throw new PathSyncError(t(`저장소 안의 상대 경로만 올립니다: ${p}`, `Only relative paths inside the repository are pushed: ${p}`))
  }
}

/** 폴더가 든 git 저장소의 맨 위와, 그 안에서 폴더의 상대 경로 */
export async function locate(dir: string): Promise<{ top: string; rel: string }> {
  let top: string
  try { top = await git(dir, ['rev-parse', '--show-toplevel']) } catch { throw new PathSyncError(t(`git 저장소 안에 있지 않습니다: ${dir}`, `Not inside a git repository: ${dir}`)) }
  return { top, rel: path.relative(fs.realpathSync.native(top), fs.realpathSync.native(dir)).split(path.sep).join('/') }
}

/**
 * base(프로젝트의 workbench · 라이브러리)가 든 저장소와, 그 안에서 파일의 상대 경로.
 * base와 파일 사이에 다른 저장소가 있거나 파일이 base 밖이면 null: 대화가 만들었을 수 있는 저장소에서는 git을 돌리지 않는다 (명세 138)
 */
export async function locateFile(base: string, abs: string): Promise<{ top: string; rel: string } | null> {
  try {
    const from = fs.realpathSync.native(base), dir = fs.realpathSync.native(path.dirname(abs)), down = path.relative(from, dir)
    if (down.split(path.sep)[0] === '..' || path.isAbsolute(down)) return null
    for (let d = dir; d !== from; d = path.dirname(d)) if (fs.lstatSync(path.join(d, '.git'), { throwIfNoEntry: false })) return null
    const at = await locate(from)
    return { top: at.top, rel: [at.rel, ...down.split(path.sep), path.basename(abs)].filter(Boolean).join('/') }
  } catch { return null }
}

/** 지금 체크아웃된 브랜치 이름. 분리된 HEAD면 '' */
export async function currentBranch(root: string): Promise<string> {
  return git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => '')
}

async function upstreamOf(root: string): Promise<{ remote: string; ref: string }> {
  const branch = await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => '')
  const [remote, ref] = branch ? (await git(root, ['for-each-ref', '--format=%(upstream:remotename)%00%(upstream:remoteref)', `refs/heads/${branch}`])).split('\0') : []
  if (!remote || !ref) throw new PathSyncError(t('이 브랜치가 GitHub 브랜치를 추적하지 않습니다. 터미널에서 git push -u로 한 번 연결해 주세요', 'This branch does not track a GitHub branch. Link it once with git push -u in a terminal'))
  return { remote, ref }
}

/**
 * base 뒤에 고쳤다가 base의 글로 되돌렸는데(넣었다 뺀 글, 만들었다 지운 파일), GitHub에는 되돌리기 전의 판이 남은 파일.
 * 따로 얹어 올린 뒤 브랜치를 옮기지 못하면(adoptPushed) base가 옛 커밋에 머물러, base와 HEAD만 견주면 「안 바꿈」으로 보인다 (12/28).
 * own: GitHub에서 그 파일을 바꾼 커밋이 모두 이 컴퓨터가 올린 것이다(PUSHED_LOG). 이 컴퓨터의 지금 글을 올리면 된다.
 * clash: 다른 곳에서도 그 파일을 고쳤거나, 누가 올렸는지 기록이 없다. 되돌리지 않고, 합치거나(merge) 알린다.
 * 이 컴퓨터의 판이 GitHub에 간 적이 없거나 마지막으로 함께 가진 판이 지금 글이면 올릴 것이 없다.
 * nowOf = 이 컴퓨터의 지금 글 (올릴 때는 HEAD, 올릴 것을 셀 때는 작업 트리)
 */
async function undoneSince(root: string, base: string, up: string, paths: string[], nowOf: (f: string) => Promise<string | null>): Promise<{ own: string[]; clash: Set<string> }> {
  const touched = new Set(names(await git(root, ['log', '--format=', '--name-only', '--no-renames', '--full-history', '-z', `${base}..HEAD`, '--', ...paths])))
  const own: string[] = [], clash = new Set<string>()
  for (const f of touched) {
    const now = await nowOf(f)
    if (now !== await blobOf(root, base, f) || now === await blobOf(root, up, f)) continue
    if (await onlyOwnPushes(root, base, up, f)) { own.push(f); continue }
    const mine = await versionsOf(root, base, 'HEAD', f)
    const shared = (await versionsOf(root, base, up, f)).filter((v) => v === now || mine.includes(v)).at(-1)
    if (shared !== undefined && shared !== now) clash.add(f)
  }
  return { own, clash }
}

/** base 뒤에 to까지 그 파일의 판 (옛 것부터, 지웠으면 null) */
async function versionsOf(root: string, base: string, to: string, f: string): Promise<(string | null)[]> {
  const out: (string | null)[] = []
  for (const c of lines(await git(root, ['rev-list', '--reverse', '--topo-order', '--full-history', `${base}..${to}`, '--', f]))) {
    const v = await blobOf(root, c, f)
    if (!out.length || v !== out.at(-1)) out.push(v) // 합치기 커밋은 앞 판을 한 번 더 내놓는다
  }
  return out
}

/**
 * 이 저장소에서 GitHub 위에 따로 얹어 올린 커밋(2-b)과 그 글을 가져온 HEAD의 해시, 한 줄에 한 번. git 폴더 안에 두어 이 컴퓨터에만 있다.
 * 글이 같은 것만으로는 이 컴퓨터가 올린 판인지 알 수 없다: 다른 컴퓨터도 같은 글을 쓰거나 같은 파일을 지운다 (12/28 독립 검토)
 */
const PUSHED_LOG = 'rw-pushed'
/** 오래된 줄은 버린다. 버린 것은 기록이 없는 것과 같아 덮지 않고 멈춘다 */
const PUSHED_KEEP = 5000

const pushedLog = async (root: string) => path.resolve(root, await git(root, ['rev-parse', '--git-common-dir']), PUSHED_LOG)
const readPushed = (file: string) => (fs.existsSync(file) ? lines(fs.readFileSync(file, 'utf8')) : [])

/** 올리기 바로 전에 적는다: 올린 뒤 적지 못하면 내가 올린 것을 모르게 된다. 적고 올리지 못한 커밋은 GitHub에 없으니 해가 없다. from = 그 글을 가져온 이 컴퓨터의 HEAD */
async function notePushed(root: string, commit: string, from: string): Promise<void> {
  const file = await pushedLog(root)
  writeAtomic(file, `${[...readPushed(file), `${commit} ${from}`].slice(-PUSHED_KEEP).join('\n')}\n`)
}

/**
 * base 뒤에 GitHub에서 그 파일을 바꾼 커밋 가운데 이 브랜치가 올린 것. all = 모두 그렇다, last = 마지막으로 올린 판 (지웠으면 null, 올린 것이 없으면 undefined).
 * 올린 글을 가져온 커밋이 지금 HEAD의 이력에 있어야 이 브랜치의 것이다: 기록은 작업 폴더들이 함께 쓰고, HEAD는 뒤로 갈 수 있다
 */
async function ownPushes(root: string, base: string, up: string, f: string, guess = false): Promise<OwnPushes> {
  const theirs = lines(await git(root, ['rev-list', '--reverse', '--topo-order', '--full-history', '--no-merges', `${base}..${up}`, '--', f]))
  const pushed = new Map(readPushed(await pushedLog(root)).map((l) => l.split(' ') as [string, string]))
  const own: string[] = [], logged = new Set<string>()
  for (const c of theirs) {
    const from = pushed.get(c)
    if (from && await git(root, ['merge-base', '--is-ancestor', from, 'HEAD']).then(() => true, () => false)) logged.add(c)
  }
  const mine = guess && logged.size < theirs.length ? await cardsOf(root, '--reverse', '--topo-order', `${base}..HEAD`, '--', f) : []
  let seen = -1 // 이 컴퓨터의 커밋 가운데 여기까지는 이미 올렸다: 그 앞의 판과 같은 것은 다른 곳이 되돌린 것이다
  for (const c of theirs) {
    if (logged.has(c)) {
      own.push(c)
      if (mine.length) { const sent = await blobOf(root, c, f); for (let i = mine.length - 1; i > seen; i--) if (await blobOf(root, mine[i]!.sha, f) === sent) { seen = i; break } }
      continue
    }
    const at = guess ? await looksOwn(root, c, f, mine, seen) : -1
    if (at >= 0) { own.push(c); seen = at }
  }
  if (!own.length) return { all: false, last: undefined, own }
  const last = await blobOf(root, own.at(-1)!, f)
  // 합치기 커밋은 세지 않으므로, 거기서 바뀐 것은 지금 글이 마지막으로 올린 판과 다른 것으로 안다
  return { all: own.length === theirs.length && last === await blobOf(root, up, f), last, own }
}

/**
 * 올린 기록(PUSHED_LOG)에 없는 커밋이 이 컴퓨터가 올린 것으로 보이는가: 이 컴퓨터의 커밋 가운데 그 파일의 글 · 작성자 · 제목이 같고 바로 앞(10분 안)에 쓴 것이 있다.
 * 기록이 생기기 전(12/28)에 올린 것과, 올린 뒤 이 컴퓨터의 커밋을 다시 쓴 것(rebase는 쓴 시각을 둔다)이다. 글만 같으면 다른 곳의 것일 수 있다.
 * mine에서 그 커밋의 자리, 없으면 -1. after까지는 보지 않는다
 */
async function looksOwn(root: string, c: string, f: string, mine: Card[], after: number): Promise<number> {
  const [there] = await cardsOf(root, '-1', c), blob = await blobOf(root, c, f)
  for (let i = after + 1; there && i < mine.length; i++) {
    const m = mine[i]!, wait = there.at - m.at
    if (wait >= 0 && wait <= 600 && m.who === there.who && m.subject.replace(MERGED_NOTE, '') === there.subject && await blobOf(root, m.sha, f) === blob) return i
  }
  return -1
}

interface OwnPushes { all: boolean; last: string | null | undefined; own: string[] }
interface Card { sha: string; at: number; who: string; subject: string }
const cardsOf = async (root: string, ...args: string[]): Promise<Card[]> =>
  lines(await git(root, ['log', '--format=%H%x00%at%x00%an <%ae>%x00%s', ...args])).map((l) => { const [sha = '', at, who = '', subject = ''] = l.split('\0'); return { sha, at: Number(at), who, subject } })

/** 합친 글의 커밋 제목 끝에 붙는 말 */
const MERGED_NOTE = ' (merged with GitHub)'

/**
 * 다른 곳의 고침과 합쳐 올린 뒤, 이 컴퓨터의 글(HEAD)이 합치기 전 글을 다시 저장한 것인가 (12/29).
 * 이 컴퓨터의 합치기 커밋이 바꾼 것이 곧 다른 곳의 고침이다. 그 고침이 지금 글에서 되돌려졌으면(undoes) 그렇게 본다.
 * 일부러 모두 뺀 것과는 가릴 수 없으므로, 부르는 곳은 올리지 않고 알린다. GitHub의 지금 글에서도 되돌려졌으면 잃을 것이 없다.
 * 파일을 지운 것은 옛 글의 저장이 아니다
 */
export async function lostMerge(root: string, base: string, up: string, f: string): Promise<boolean> {
  const now = await blobOf(root, 'HEAD', f)
  if (!now) return false
  for (const c of await cardsOf(root, `${base}..HEAD`, '--', f)) {
    if (!c.subject.endsWith(MERGED_NOTE)) continue
    const before = await blobOf(root, `${c.sha}^`, f), merged = await blobOf(root, c.sha, f), there = await blobOf(root, up, f)
    if (!before || !merged || (there && await undoes(root, before, merged, there))) continue
    const older = [await blobOf(root, base, f), ...await versionsOf(root, base, `${c.sha}^`, f)].includes(now)
    if (await undoes(root, before, merged, now, older)) return true
  }
  return false
}

/**
 * before → merged의 고침이 text에서 되돌려졌는가. 줄이 글 어딘가에 있는지가 아니라 merged의 그 자리에 남았는지를 본다: 기록에는 같은 줄(「상태」)이 많다.
 * 한 자리라도 남았으면(더한 줄의 반 이상, 또는 뺀 줄이 그대로 빠져 있음) 합친 글을 보고 쓴 것이다.
 * 남은 자리가 없으면, 뺀 줄이 돌아왔거나 더하기만 한 줄이 사라진 자리가 있을 때 되돌린 것이다. 다음은 그렇게 세지 않는다:
 * - 다른 곳이 바꾼 줄을 다시 바꿈 (옛 글에서 바로 그 줄을 고친 것도 이렇게 보여 가리지 못한다)
 * - 더한 줄이 앞뒤 줄과 한 덩어리로 빠짐 (답이 달린 기록을 통째로 지우거나 보관으로 옮김). older = text가 합치기 전의 판 그대로면 이것도 센다
 * 알려진 한계: 다른 곳이 고친 자리가 여럿일 때 하나라도 남으면 나머지가 지워진 것을 알리지 않는다.
 * 다른 곳이 더한 줄이 바로 옆 줄과 함께 지워지면 기록을 일부러 지운 것으로 보고 올린다
 */
async function undoes(root: string, before: string, merged: string, text: string, older = false): Promise<boolean> {
  const edits = await hunksOf(root, before, merged), later = await hunksOf(root, merged, text)
  const common = new Set((await gitBuffer(root, ['cat-file', 'blob', before])).toString('latin1').split('\n'))
  let undone = false
  for (const e of edits) {
    const at = later.filter((h) => h.from <= e.to + e.plus.length && e.to <= h.from + h.minus.length) // merged에서 닿는 자리
    const back = new Set(at.flatMap((h) => h.plus)), was = e.minus.filter((l) => l.trim())
    const lines = e.plus.map((l, i) => ({ l, n: e.to + i })).filter(({ l }) => l.trim())
    if (!lines.length && !was.length) continue
    if (!lines.length) { if (!was.some((l) => back.has(l))) return false; undone = true; continue }
    const own = lines.filter(({ l }) => !common.has(l)), count = own.length ? own : lines // 이미 있던 줄은 새 기록의 같은 줄과 맞춰지기 쉽다
    const gone = count.filter(({ n }) => at.some((h) => h.from <= n && n < h.from + h.minus.length))
    if ((count.length - gone.length) * 2 >= count.length) return false
    const block = !older && at.every((h) => !h.plus.some((l) => l.trim())) && at.some((h) => h.minus.some((l, i) => l.trim() && (h.from + i < e.to || h.from + i >= e.to + e.plus.length)))
    if (was.length ? was.some((l) => back.has(l)) : !block) undone = true
  }
  return undone
}

/** 두 판의 다른 자리 (0부터 세는 줄). from = 앞 판, to = 뒤 판에서 시작하는 자리. 글이 아니면 없다 */
async function hunksOf(root: string, a: string, b: string): Promise<{ from: number; to: number; minus: string[]; plus: string[] }[]> {
  if (a === b) return []
  const out = (await gitBuffer(root, ['diff', '-U0', '--no-ext-diff', '--no-textconv', '--no-color', a, b])).toString('latin1')
  return out.split(/^(?=@@ )/m).slice(1).map((h) => {
    const [head = '', ...body] = h.split('\n'), m = /^@@ -(\d+)(,0)?\S* \+(\d+)(,0)?/.exec(head)
    const side = (sign: string) => body.filter((l) => l.startsWith(sign)).map((l) => l.slice(1))
    return { from: Number(m?.[1]) - (m?.[2] ? 0 : 1), to: Number(m?.[3]) - (m?.[4] ? 0 : 1), minus: side('-'), plus: side('+') }
  })
}


/** base 뒤에 GitHub에서 그 파일을 바꾼 것이 모두 이 컴퓨터가 올린 것인가: 그러면 이 컴퓨터의 지금 글이 GitHub의 글 다음 판이다. 기록이 없으면 아니라고 본다 */
export async function onlyOwnPushes(root: string, base: string, up: string, f: string): Promise<boolean> {
  return (await ownPushes(root, base, up, f)).all
}

/**
 * 세 갈래 합치기의 조상: 이 컴퓨터가 마지막으로 올린 판, 올린 적이 없으면 base의 판.
 * base를 조상으로 합치면, 올렸다가 이 컴퓨터가 뺀 글이 「GitHub가 더한 글」로 보여 되살아난다.
 * 올린 기록은 없는데 같은 판이 양쪽에 있으면 어느 것이 조상인지 가릴 수 없다. 이 컴퓨터가 덧붙이기만 했으면 되살아날 글이 없으니 base를 쓰고,
 * 뺀 글이 있거나 모르면 undefined (합치지 않고 멈춘다)
 */
async function ancestorOf(root: string, base: string, up: string, f: string): Promise<string | null | undefined> {
  const { last } = await ownPushes(root, base, up, f)
  if (last !== undefined) return last
  const from = await blobOf(root, base, f), mine = await versionsOf(root, base, 'HEAD', f)
  if (!(await versionsOf(root, base, up, f)).some((v) => mine.includes(v))) return from
  return await onlyAdded(root, [from, ...mine, await blobOf(root, 'HEAD', f)]) ? from : undefined
}

/** 판이 바뀔 때마다 줄을 덧붙이기만 했는가 (고친 줄도 뺀 것으로 센다). 지운 판이 있거나 글이 아니면 아니다 */
async function onlyAdded(root: string, versions: (string | null)[]): Promise<boolean> {
  for (const [i, to] of versions.entries()) {
    const from = versions[i - 1]
    if (i && !to) return false
    if (from && to && from !== to && (await git(root, ['diff', '--numstat', from, to])).split('\t')[1] !== '0') return false
  }
  return true
}

/** 이 파일들의 HEAD 글만 GitHub 최신 커밋 위에 얹어 올린다. 새로 커밋하지 않고 작업 트리도 바꾸지 않는다. 저장소 잠금 안에서 부른다 (gitsync.ts mergeDiverged) */
export async function publishHeadLocked(root: string, paths: string[], message: string): Promise<PathPublishResult> {
  const commit = await git(root, ['rev-parse', '--short', 'HEAD'])
  return publishPathsNow(root, [], { message, ownCommit: async () => ({ commit, paths, message }) })
}

/** 이 컴퓨터에서 바꿨지만 아직 GitHub(마지막으로 확인한 상태)에 없는 파일. 원격은 확인하지 않는다 */
export async function pendingPaths(root: string, paths: string[]): Promise<string[]> {
  checkPaths(paths)
  let base: string
  try { base = await git(root, ['merge-base', 'HEAD', '@{upstream}']) } catch { return [] }
  const onDisk = async (f: string) => (fs.existsSync(path.join(root, f)) ? await git(root, ['hash-object', '--', f]) : null)
  const undone = await undoneSince(root, base, '@{upstream}', paths, onDisk)
  const touched = new Set([
    ...names(await git(root, ['diff', '--name-only', '--no-renames', '-z', base, '--', ...paths])),
    ...names(await git(root, ['ls-files', '-z', '--others', '--exclude-standard', '--', ...paths])),
    ...undone.own, ...undone.clash,
  ])
  const out: string[] = []
  for (const f of touched) {
    if (await blobOf(root, '@{upstream}', f) !== await onDisk(f)) out.push(f)
  }
  return out.sort()
}

/** 추적 중인 원격 브랜치에 있는 그 파일의 글 (없으면 null) */
export async function upstreamText(root: string, file: string): Promise<string | null> {
  try { return await gitRun(['-C', root, 'show', `@{upstream}:${file}`]) } catch { return null }
}

/** 커밋은 하되 GitHub에 올리지 않을 저장소인가 (라이브러리의 노트와 기록을 「이 컴퓨터만」으로 정함, 명세 172). 앱마다 하나씩 더하고, 닫을 때 뺀다 */
const holds = new Set<(root: string) => boolean>()
export function holdPushes(held: (root: string) => boolean): () => void { holds.add(held); return () => { holds.delete(held) } }
const isHeld = (root: string): boolean => [...holds].some((held) => held(root))

export function publishPaths(root: string, paths: string[], opts: PathPublishOptions): Promise<PathPublishResult> {
  return withRepoLock(root, async () => {
    const r = await publishPathsNow(root, paths, opts), left = opts.ownCommit ? '' : await innerNote(root, paths)
    return left ? { ...r, message: `${r.message}. ${left}` } : r
  })
}

/** 하위 저장소는 가리키는 커밋만 올라간다. 안에 파일이 있으면 그 파일은 올라가지 않았다고 알리는 글, 없으면 '' */
export async function innerNote(root: string, paths: string[]): Promise<string> {
  const held = (p: string) => { try { return fs.readdirSync(path.join(root, p)).length > 0 } catch { return false } }
  const inner = (paths.length ? await innerIn(root, paths) : []).filter(held)
  return inner.length ? t(`다른 git 저장소인 폴더 안의 파일은 올리지 않습니다: ${inner.join(', ')}`, `Files inside a folder that is its own git repository are not uploaded: ${inner.join(', ')}`) : ''
}

const inPaths = (paths: string[], f: string) => paths.some((p) => f === p || f.startsWith(`${p.replace(/\/$/, '')}/`))

/** 일지 파일(workbench/log/YYYY-MM-DD.md): 줄 단위로 부딪히면 항목 단위로 다시 합쳐 본다 */
const JOURNAL_FILE = /(^|\/)log\/\d{4}-\d{2}-\d{2}\.md$/

/**
 * 세 갈래 합치기: 합친 파일의 바이트, 부딪히면 null. 한쪽에서 지운 파일은 합치지 않는다.
 * 글로 읽었다 쓰면 UTF-8이 아닌 파일(EUC-KR 등)은 고치지 않은 줄까지 깨진다: git의 출력은 바이트로 받고, 글로 합치는 것은 셋 다 UTF-8일 때만 한다
 */
async function mergeFile(root: string, tmp: string, file: string, base: string | null, ours: string | null, theirs: string | null, custom?: PathPublishOptions['mergeText']): Promise<Buffer | null> {
  if (!ours || !theirs) return null
  const write = async (name: string, blob: string | null) => {
    const file = path.join(tmp, name)
    fs.writeFileSync(file, blob ? await gitBuffer(root, ['cat-file', 'blob', blob]) : '')
    return file
  }
  const [o, b, th] = [await write('ours', ours), await write('base', base), await write('theirs', theirs)]
  const asText = (merge: (base: string, ours: string, theirs: string) => string | null): Buffer | null => {
    const [bb, ob, tb] = [fs.readFileSync(b), fs.readFileSync(o), fs.readFileSync(th)]
    const text = [bb, ob, tb].every((x) => isUtf8(x)) ? merge(bb.toString('utf8'), ob.toString('utf8'), tb.toString('utf8')) : null
    return text === null ? null : Buffer.from(text)
  }
  const merger = custom?.(file)
  if (merger) return asText(merger)
  try {
    return await gitBuffer(tmp, ['merge-file', '-p', o, b, th])
  } catch { // 0보다 큰 끝 값 = 부딪힌 곳 수, 음수 = 오류
    return JOURNAL_FILE.test(file) ? asText(mergeJournalText) : null
  }
}

/**
 * 합친 blob의 바이트를 이 컴퓨터의 파일에 쓸 바이트로. git이 꺼낼 때 바꾸는 파일(working-tree-encoding · 줄 끝)은 git으로 똑같이 바꾼다:
 * 그대로 쓰면 고치지 않은 줄까지 git 안의 꼴(UTF-8 · LF)이 된다. 바꾸지 않는 것은 지금 글(ours)을 바꾼 꼴이 디스크와 다르고 디스크가 blob 그대로일 때뿐이다
 * (autocrlf를 켰지만 LF로 둔 파일). 디스크가 blob과 같은 것만으로는 모른다: 지금 ASCII뿐이거나 줄바꿈이 없는 파일도 같다.
 * 쓸 바이트를 git에 다시 넣어 합친 blob이 되지 않으면 null (git은 그 인코딩에 없는 글자를 오류 없이 바꾸지 않은 채 내놓는다)
 */
async function forDisk(root: string, tmp: string, file: string, merged: Buffer, ours: { blob: string; bytes: Buffer; disk: Buffer }): Promise<Buffer | null> {
  const at = path.join(tmp, 'merged')
  const checkout = (blob: string) => gitBuffer(root, ['cat-file', '--filters', `--path=${file}`, blob])
  try {
    fs.writeFileSync(at, merged)
    const blob = await git(root, ['hash-object', '-w', '--no-filters', '--', at])
    const asIs = ours.disk.equals(ours.bytes) && !ours.disk.equals(await checkout(ours.blob))
    const next = asIs ? merged : await checkout(blob)
    fs.writeFileSync(at, next)
    // -w: 없으면 git이 바꾸지 못한 글자를 오류로 알리지 않고 그대로 센다
    return await git(root, ['hash-object', '-w', `--path=${file}`, '--', at]) === blob ? next : null
  } catch { return null }
}

/** base 뒤의 이 컴퓨터 커밋이 하나하나 모두 정한 경로 안만 바꿨는지 (병합 커밋이 있으면 false). 처음과 끝만 견주면 넣었다 지운 파일이 안 보인다 */
async function commitsInPaths(root: string, paths: string[], base: string): Promise<boolean> {
  if (await git(root, ['rev-list', '--merges', `${base}..HEAD`])) return false
  for (const c of lines(await git(root, ['rev-list', `${base}..HEAD`]))) {
    if (names(await git(root, ['diff-tree', '-z', '-r', '--no-commit-id', '--name-only', c])).some((f) => !inPaths(paths, f))) return false
  }
  return true
}

/**
 * 이 파일들에 author가 아닌 사람이 쓰고 아직 GitHub에 없는 커밋이 있는지. 파일마다 새 커밋부터 거슬러 보고, 그 커밋의 글이 GitHub에 있던 글이면
 * 거기까지는 이미 올라간 것이다 (따로 얹어 올린 뒤 이 컴퓨터의 브랜치를 옮기지 못하면 올린 커밋도 base 뒤에 남는다)
 */
async function othersUnpublished(root: string, base: string, up: string, files: string[], author: { name: string; email: string }): Promise<boolean> {
  for (const f of files) {
    const onGitHub = new Set([await blobOf(root, up, f)])
    for (const c of lines(await git(root, ['rev-list', `${base}..${up}`, '--', f]))) onGitHub.add(await blobOf(root, c, f))
    for (const row of lines(await git(root, ['log', '--format=%H %an <%ae>', `${base}..HEAD`, '--', f]))) {
      const sha = row.slice(0, row.indexOf(' '))
      if (onGitHub.has(await blobOf(root, sha, f))) break
      if (row.slice(sha.length + 1) !== `${author.name} <${author.email}>`) return true
    }
  }
  return false
}

/**
 * 이 컴퓨터의 브랜치를 GitHub에 올린 커밋으로 옮긴다. 올린 커밋은 GitHub 최신 + 이 컴퓨터가 바꾼 정한 경로의 파일이라
 * 이 컴퓨터의 내용을 모두 담는다. 이 컴퓨터에만 있는 커밋(병합 커밋 없이)이 모두 정한 경로 안이고,
 * 바뀌는 파일이 이 컴퓨터에서 고쳐져 있지 않고 추적하지 않는 파일과 겹치지 않을 때만. 옮겼으면 true
 */
async function adoptPushed(root: string, paths: string[], onTop: string): Promise<boolean> {
  if (!await commitsInPaths(root, paths, await git(root, ['merge-base', 'HEAD', onTop]))) return false
  // reset --keep은 git이 무시하는 파일을 덮어쓰므로, 새로 생기는 파일과 이름이 같은 파일이 있으면 옮기지 않는다
  for (const f of names(await git(root, ['diff', '--name-only', '--no-renames', '-z', '--diff-filter=A', 'HEAD', onTop]))) {
    if (fs.existsSync(path.join(root, f))) return false
  }
  try { await git(root, ['reset', '--quiet', '--keep', onTop]); return true } catch { return false }
}

async function publishPathsNow(root: string, paths: string[], opts: PathPublishOptions): Promise<PathPublishResult> {
  if (!opts.ownCommit) checkPaths(paths)
  const { remote, ref } = await upstreamOf(root)

  // 1. 정한 경로만 커밋 (스테이징된 다른 변경은 그대로 둔다).
  // 바뀐 것이 있는 경로만 넘긴다: git add · commit은 파일을 하나도 가리키지 않는 경로(빈 폴더, 없는 폴더)를 거절한다 (11/2 점검: 빈 log/로 기록 올리기 실패)
  let commit: string | null = null
  const who: Record<string, string> = opts.author ? { GIT_AUTHOR_NAME: opts.author.name, GIT_AUTHOR_EMAIL: opts.author.email } : {}
  const changed: string[] = [], links = opts.ownCommit ? [] : await innerIn(root, paths)
  if (opts.ownCommit) {
    const own = await opts.ownCommit(who)
    if (!own) return { commit, pushed: false, files: [], message: t('커밋할 것이 없습니다', 'Nothing to commit') }
    commit = own.commit; paths = own.paths; opts = { ...opts, message: own.message }
    checkPaths(paths)
  } else for (const p of paths) if (await git(root, ['status', '--porcelain', '--', p])) changed.push(p)
  if (changed.length) {
    await git(root, ['add', '--', ...changed, ...withoutInner(links)])
    // 하위 저장소가 가리키는 커밋은 따로 적는다: add는 그 안에서 git을 돌린다
    const moved = links.filter((l) => inPaths(changed, l))
    if (moved.length) await git(root, ['update-index', '--remove', '--', ...moved])
    await git(root, ['commit', '--only', '-m', opts.message, '--', ...changed], who)
    commit = await git(root, ['rev-parse', '--short', 'HEAD'])
  }

  if (isHeld(root)) return { commit, pushed: false, files: [], message: t('이 컴퓨터에만 두기로 정해 GitHub에 올리지 않았습니다', 'Set to stay on this computer, so it was not pushed to GitHub') }

  const far = { timeout: opts.timeout }
  try { await gitAt(root, ['fetch', '--quiet', remote], far) } catch (e) {
    throw new PathSyncError(t(`GitHub를 확인하지 못했습니다. ${commit ? '커밋은 이 컴퓨터에 남아 있습니다' : ''}: ${firstLine(e)}`, `Could not check GitHub. ${commit ? 'The commit stays on this computer' : ''}: ${firstLine(e)}`), commit)
  }
  const up = await git(root, ['rev-parse', '@{upstream}'])
  const base = await git(root, ['merge-base', 'HEAD', up])
  let files: string[] = []
  // --no-renames: 옮긴 파일은 새 이름만 나와, 옛 이름을 지운 것이 올라가지 않는다
  for (const f of names(await git(root, ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--', ...paths]))) {
    if (await blobOf(root, 'HEAD', f) !== await blobOf(root, up, f)) files.push(f)
  }
  const undone = await undoneSince(root, base, up, paths, (f) => blobOf(root, 'HEAD', f))
  files.push(...undone.own, ...undone.clash)
  if (!files.length) return { commit, pushed: false, files, message: t('올릴 것이 없습니다. 이미 GitHub에 있습니다', 'Nothing to push. It is already on GitHub') }

  const push = async (rev: string) => {
    try { await gitAt(root, ['push', '--quiet', remote, `${rev}:refs/heads/${ref.replace(/^refs\/heads\//, '')}`], far) } catch (e) {
      throw new PathSyncError(t(`GitHub에 올리지 못했습니다. ${commit ? '커밋은 이 컴퓨터에 남아 있습니다. ' : ''}잠시 뒤 다시 눌러 주세요: ${firstLine(e)}`, `Could not push to GitHub. ${commit ? 'The commit stays on this computer. ' : ''}Try again in a moment: ${firstLine(e)}`), commit)
    }
    await git(root, ['fetch', '--quiet', remote]).catch(() => undefined)
  }

  // 2-a. GitHub가 앞서 있지 않고 이 컴퓨터의 커밋이 모두 정한 경로 안이면 그대로 올린다.
  // 커밋마다 본다: 커밋했다가 지운 초고도 커밋째 올리면 GitHub의 이력에 남는다
  if (base === up && await commitsInPaths(root, paths, up)) {
    await push('HEAD')
    return { commit, pushed: true, files, message: t(`GitHub에 올렸습니다 (${files.length}개 파일)`, `Pushed to GitHub (${files.length} ${files.length === 1 ? 'file' : 'files'})`) }
  }

  // 되돌렸을 뿐인데 GitHub에서 겹친 파일(undone.clash)은 합치지 못하면 left에 담아 그것만 빼고 올린다: 하나 때문에 다른 파일까지 막지 않는다
  // 합치기 전 글이 다시 저장된 파일(lostMerge)도 뺀다: 올리면 다른 곳의 고침이 알림 없이 GitHub에서 빠진다
  const left = new Set<string>(), risky = new Set<string>()
  // base 뒤에 GitHub에서 바뀐 적 없는 파일은 볼 것이 없다 (처음 올리는 큰 폴더에서 파일마다 git을 부르지 않게)
  const moved = new Set(names(await git(root, ['log', '-m', '--format=', '--name-only', '--no-renames', '--full-history', '-z', `${base}..${up}`, '--', ...paths])))
  const pushes = new Map<string, OwnPushes>()
  for (const f of files) {
    if (!moved.has(f) || undone.clash.has(f)) continue
    const p = await ownPushes(root, base, up, f, true)
    pushes.set(f, p)
    if (!p.all && await lostMerge(root, base, up, f)) { left.add(f); risky.add(f) }
  }
  const real = files.filter((f) => !undone.clash.has(f) && !left.has(f))
  // 아래(3 · 2-b)는 이 컴퓨터의 커밋들을 opts.author의 커밋 하나로 묶는다. 다른 사람의 커밋이 섞여 있으면 그 줄이 작성자의 것으로 보이므로 올리지 않는다
  if (opts.author && await othersUnpublished(root, base, up, real, opts.author)) {
    throw new PathSyncError(t(`이 파일에 아직 올리지 않은 다른 사람의 커밋이 있어 묶어 올리지 않았습니다: ${real.join(', ')}. 커밋은 이 컴퓨터에 남아 있습니다. 터미널에서 git pull --rebase로 합친 뒤 올려 주세요`, `Not pushed because these files have someone else's commits that are not on GitHub yet: ${real.join(', ')}. The commits stay on this computer. Merge with git pull --rebase in a terminal, then push`), commit)
  }
  for (const f of undone.clash) if (opts.author && await othersUnpublished(root, base, up, [f], opts.author)) left.add(f)

  // 3. GitHub에서 이 컴퓨터가 모르는 내용으로 바뀐 파일이 있으면 멈춘다. 아는 글은 이 브랜치가 마지막으로 올린 판, 올린 적이 없으면 base의 판뿐이다.
  // 이 컴퓨터의 옛 판과 같아도 다른 곳이 따로 쓰거나 되돌리거나 지운 것일 수 있다: 합쳐 보고, 안 되면 그 파일만 뺀다(risky)
  const conflicts: string[] = []
  for (const f of files) {
    if (left.has(f)) continue
    if (!undone.clash.has(f)) {
      const p = pushes.get(f)
      if (!p || p.all) continue // GitHub에서 바뀐 적이 없거나, 모두 이 브랜치가 올린 것이다
      const there = await blobOf(root, up, f), was = await blobOf(root, base, f), { last } = p
      if (there === (last === undefined ? was : last)) continue
      if (there === was || (await versionsOf(root, base, 'HEAD', f)).includes(there)) risky.add(f)
    }
    conflicts.push(f)
  }
  const soft = (f: string) => undone.clash.has(f) || risky.has(f)
  const merged: string[] = []
  if (conflicts.length && opts.merge) {
    // 3-합치기. 작업 트리 글이 HEAD와 같을 때만 (그사이 새로 쓴 것을 덮지 않게)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pathmerge-'))
    try {
      const out = new Map<string, Buffer>()
      const bytes = new Map<string, Buffer>()
      for (const f of conflicts) {
        const ours = await blobOf(root, 'HEAD', f)
        const from = await ancestorOf(root, base, up, f)
        const both = from === undefined ? null : await mergeFile(root, tmp, f, from, ours, await blobOf(root, up, f), opts.mergeText)
        const disk = path.join(root, f)
        // 견주기 전에 읽어 둔다: 견준 뒤에 읽으면 견주는 사이에 저장한 글을 「견준 글」로 안다
        if (both && fs.existsSync(disk)) bytes.set(f, fs.readFileSync(disk))
        // 합친 글이 이 컴퓨터의 글 그대로면 GitHub의 고침이 하나도 남지 않는다: 일부러 뺐는지 옛 글로 덮어 저장했는지 가릴 수 없다
        const mine = bytes.get(f), blob = both && ours ? await gitBuffer(root, ['cat-file', 'blob', ours]) : null
        const same = !!blob && !!both?.equals(blob)
        const wipes = undone.clash.has(f) && same
        // 이 컴퓨터의 글 그대로면 디스크의 바이트를 그대로 둔다 (바꾸어 쓰면 줄 끝만 달라질 수 있다)
        const next = both && ours && mine && blob ? (same ? mine : await forDisk(root, tmp, f, both, { blob: ours, bytes: blob, disk: mine })) : null
        if (!next || wipes || await git(root, ['hash-object', '--', f]) !== ours) {
          if (soft(f)) { left.add(f); continue }
          out.clear(); break
        }
        out.set(f, next)
      }
      const want = conflicts.filter((f) => !left.has(f)).length
      // 합친 글을 쓰기 바로 전에, 기다리는 사이(git 호출) 누가 그 파일을 고치지 않았는지 다시 본다.
      // 여기서부터 쓰기까지는 await가 없어 끼어들 수 없다 (안정성 검토 #3: 사이에 저장한 글을 덮을 수 있었다)
      // (바이트를 그대로 견준다: 줄 끝 변환 · 필터가 있는 저장소에서도 hash-object와 어긋나지 않게)
      if ([...out.keys()].some((f) => !sameBytes(path.join(root, f), bytes.get(f)))) out.clear()
      if (out.size && out.size === want) {
        // 합친 글이 이 컴퓨터의 글 그대로면(GitHub의 고침이 이미 다 들어 있다) 커밋할 것이 없다: 빈 커밋은 git이 거절한다
        for (const [f, next] of out) if (next !== bytes.get(f)) merged.push(f)
        for (const f of merged) writeAtomic(path.join(root, f), out.get(f)!)
        if (merged.length) {
          await git(root, ['add', '--', ...merged])
          await git(root, ['commit', '--only', '-m', `${opts.message}${MERGED_NOTE}`, '--', ...merged], who)
          commit = await git(root, ['rev-parse', '--short', 'HEAD'])
        }
        conflicts.length = 0
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true })
    }
  }
  for (const f of conflicts.splice(0)) (soft(f) ? left.add(f) : conflicts.push(f))
  if (conflicts.length) {
    throw new PathSyncError(t(`GitHub에서도 같은 파일이 바뀌어 올리지 않았습니다: ${conflicts.join(', ')}. ${commit ? '커밋은 이 컴퓨터에 남아 있습니다. ' : ''}git pull로 합친 뒤 다시 눌러 주세요`, `Not pushed because the same files also changed on GitHub: ${conflicts.join(', ')}. ${commit ? 'The commit stays on this computer. ' : ''}Merge with git pull, then try again`), commit)
  }

  const kept = [...left].filter((f) => !risky.has(f)).join(', '), unsafe = [...left].filter((f) => risky.has(f)).join(', ')
  const unsafeNote = unsafe && t(`GitHub에 있는 다른 곳의 고침을 지울 수 있어 올리지 않았습니다: ${unsafe}. 합치기 전의 옛 글이 이 컴퓨터에 다시 저장됐거나, GitHub의 글을 어디서 올렸는지 가릴 수 없습니다. ${commit ? '커밋은 이 컴퓨터에 남아 있습니다. ' : ''}터미널에서 git pull --no-rebase로 합친 뒤 다시 올려 주세요(--rebase로 합치면 그 고침이 빠집니다). 일부러 뺀 글이면 합친 뒤 다시 빼 주세요`, `Not pushed because it could erase edits made elsewhere that are on GitHub: ${unsafe}. Either older text from before a merge was saved again on this computer, or it is unclear where the text on GitHub was pushed from. ${commit ? 'The commit stays on this computer. ' : ''}Merge with git pull --no-rebase in a terminal, then push again (merging with --rebase drops those edits). If you removed the text on purpose, remove it again after merging`)
  // git pull은 뺀 글을 되살린다(base와 같아 「안 고침」으로 본다): 합친 뒤 다시 빼야 한다고 알린다
  const keptNote = kept && t(`이 컴퓨터에서 뺀 글이 GitHub에 남아 있지만, 다른 곳에서도 그 파일을 고쳤거나 어디서 올렸는지 가릴 수 없어 올리지 않았습니다: ${kept}. ${commit ? '커밋은 이 컴퓨터에 남아 있습니다. ' : ''}git pull로 합치면 뺀 글이 다시 들어올 수 있으니, 합친 뒤 그 파일에서 다시 빼 주세요`, `Text removed on this computer is still on GitHub, but it was not pushed because the same files also changed elsewhere, or it is unclear where they were pushed from: ${kept}. ${commit ? 'The commit stays on this computer. ' : ''}Merging with git pull can bring the removed text back, so remove it again in those files after merging`)
  const note = [keptNote, unsafeNote].filter(Boolean).join('. ')
  files = files.filter((f) => !left.has(f))
  if (!files.length) throw new PathSyncError(note, commit)

  // 2-b. GitHub 최신 커밋 위에 정한 경로의 파일만 얹은 커밋을 따로 만든다 (작업 트리·HEAD는 그대로. adopt면 HEAD를 그 커밋으로 옮긴다)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-pathsync-'))
  let onTop: string
  try {
    const idx = { GIT_INDEX_FILE: path.join(tmp, 'index') }
    const from = await git(root, ['rev-parse', 'HEAD'])
    await git(root, ['read-tree', up], idx)
    for (const f of files) {
      const entry = await git(root, ['ls-tree', from, '--', f])
      if (entry) {
        const [mode, , blob] = entry.split(/\s+/)
        await git(root, ['update-index', '--add', '--cacheinfo', `${mode},${blob},${f}`], idx)
      } else {
        await git(root, ['update-index', '--force-remove', '--', f], idx)
      }
    }
    const tree = await git(root, ['write-tree'], idx)
    onTop = await git(root, ['commit-tree', tree, '-p', up, '-m', opts.message], who)
    await notePushed(root, onTop, from)
    await push(onTop)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  // 나머지는 올렸고 남은 것은 오류로 알린다: 부르는 곳마다 있는 실패 알림이 그대로 보인다. 브랜치는 옮기지 않는다(옮기면 뺀 글이 이 컴퓨터에 되살아난다)
  if (note) throw new PathSyncError(t(`${note}. 나머지 ${files.length}개 파일은 올렸습니다`, `${note}. The other ${files.length} ${files.length === 1 ? 'file was' : 'files were'} pushed`), commit)
  const adopted = opts.adopt ? await adoptPushed(root, paths, onTop).catch(() => false) : undefined
  return {
    commit, pushed: true, files, message: t(`GitHub 최신 버전 위에 올렸습니다 (${files.length}개 파일)`, `Pushed on top of the latest GitHub version (${files.length} ${files.length === 1 ? 'file' : 'files'})`),
    ...(adopted !== undefined && { adopted }), ...(merged.length && { merged }),
  }
}
