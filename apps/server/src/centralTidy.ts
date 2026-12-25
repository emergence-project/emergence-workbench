/**
 * 중앙 대화의 정리 도구가 하는 일 (12/1 사용자 결정 「중앙은 읽고 나누고 전하기만」, MCP repos_tidy · repos_pull, routes/centralTidy.ts).
 * 중앙의 셸에서 git 쓰기를 뺀 대신(agentPolicy.ts) 서버가 확인하고 대신 한다: 합쳐진 작업 사본(worktree)과 그 브랜치 치우기, 작업 폴더의 main 받기(빨리감기만).
 *
 * 지우는 코드라 좁게 둔다 (고위험 영역 「파일이나 브랜치를 저절로 지우는 코드」):
 * - 쓰는 곳은 따로 둔 작업 폴더(workFolder.ts) 하나다. 앱 폴더와 그 저장소(앱 폴더의 작업 사본들), 등록한 연구 저장소 · 지식 라이브러리에는 쓰지 않는다.
 *   앱 폴더에 닿는지는 중앙의 git 판정과 같은 판정으로 본다(agentAppTree.ts 의 appFolderTouch). 앱 고치기 대화의 작업 폴더는 앱 폴더의 작업 사본이라 여기 오지 않는다(앱이 스스로 치운다, appWorktreeTidy.ts).
 * - 지우기 전에 서버가 셋을 모두 확인한다: 깨끗함(바뀐 · 추적 안 된 파일 없음) · 올라감 · 기본 브랜치에 합쳐짐. 올라감과 합쳐짐은 한 번에 본다:
 *   끝 커밋이 origin 의 기본 브랜치에 있거나(원격에서 받은 ref), 그 커밋으로 끝난(또는 그 커밋을 품은) PR이 기본 브랜치에 합쳐졌다(squash 합치기: 커밋이 main 의 조상이 아니다).
 *   appWorktreeTidy.ts 의 pushed 와 같은 견주기이되 더 좁다: 닫히기만 한 PR(합쳐지지 않음)은 지우지 않는다.
 * - 하나라도 맞지 않거나 알 수 없으면(gh 를 못 씀 · 폴더가 없음 · 링크) 지우지 않고 까닭을 돌려준다. 「전부」 지우기는 없다: 이름을 받은 것만, 지우기 직전에 다시 확인하고 지운다.
 * - 폴더와 함께 사라지는 것도 본다 (12/1 독립 검토: 무시된 폴더 안에 놓인 다른 작업 사본이 커밋 안 된 고침째 사라졌다): 그 폴더 안에 다른 작업 사본이나
 *   다른 git 저장소(.git)가 있으면 지우지 않고, 무시된 파일은 다시 만들 수 있다고 알려진 것(REGENERABLE: node_modules · 빌드 산출물)만 있을 때에만 지운다.
 * - origin 에서 받지 못하면 지우지 않는다 (낡은 origin/main 을 믿지 않는다). 미리보기는 마지막으로 받은 것과 견주어 보이고 그렇다고 알린다.
 * - git worktree remove 를 --force 없이 부른다: git 도 한 번 더 본다(바뀐 파일 · 잠금). 브랜치는 확인한 그 커밋에 그대로 있을 때만 지운다. 원격 브랜치는 손대지 않는다.
 * - 지운 것은 서버 로그와 답에 남긴다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import type { CentralPull, CentralTidy, TidyResult, TidyRow, TidyStop, TidyWhy } from '@rw/core/contract/centralTidy'
import { appFolderTouch, fold } from './agentAppTree.js'
import { isInside } from './fsutil.js'
import { git, GIT_TIMEOUT, gitlinksIn } from './git.js'
import type { RepoGh } from './repoStatus.js'
import { workFolderOf } from './workFolder.js'

export interface TidyDeps {
  /** 도는 앱의 저장소 폴더 (앱 폴더). 없으면 하지 않는다 */
  appRoot?: string
  /** 설정에 적은 작업 폴더 (적힌 그대로) */
  workFolder?: string
  /** 쓰지 않는 곳: 등록한 연구 저장소 · 지식 라이브러리 폴더 */
  protect: readonly string[]
  gh: RepoGh
  /** 한 일을 서버 로그에 */
  log: (line: string) => void
  /** 이 시간 안에 손댄 작업 사본은 쓰는 중일 수 있어 지우지 않는다 (기본 1시간. 시험은 0) */
  idleMs?: number
}

/** 한 번에 보는 작업 사본 수 */
const MAX_ROWS = 40
const DEFAULTS = ['main', 'master']
/** 막 만든 작업 사본은 고침도 커밋도 없어 「합쳐진 것」과 구별되지 않는다: 얼마 동안은 쓰는 중으로 본다 */
const IDLE_MS = 60 * 60_000
const IN_PROGRESS = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'rebase-merge', 'rebase-apply']

const read = (dir: string, args: string[]) => git(dir, args, { timeout: GIT_TIMEOUT.read, env: { GIT_OPTIONAL_LOCKS: '0' } })
const quiet = (dir: string, args: string[]) => read(dir, args).catch(() => undefined)
/** 큰 작업 사본을 훑는 읽기(status · ls-files): 짧은 한도에 걸려 「깨끗하지 않음」으로 잘못 읽히지 않게 길게 */
const scan = (dir: string, args: string[]) => git(dir, args, { timeout: GIT_TIMEOUT.remote, env: { GIT_OPTIONAL_LOCKS: '0' } }).catch(() => undefined)
const real = (p: string): string | undefined => { try { return fs.realpathSync(p) } catch { return undefined } }
/** 두 폴더가 닿는가: 같거나 한쪽이 다른 쪽 안. 대소문자 · 자모 합침을 가리지 않는 파일 시스템(맥 · 윈도우)에서는 접어서 본다 (agentAppTree.ts 의 fold) */
const touch = (a: string, b: string) => isInside(fold(a), fold(b)) || isInside(fold(b), fold(a))
/**
 * 무시된 것 가운데 다시 만들 수 있다고 알려진 이름 (마지막 마디로 본다): 의존성과 빌드 산출물뿐인 좁은 목록이다.
 * 여기 없는 무시된 파일(.env.local · .sandbox/ · shots/ · mockups/ · *.log …)이 하나라도 있으면 지우지 않는다
 */
const REGENERABLE = /^(node_modules|dist|dist-next|dist-old|\.build|\.vite|\.turbo|\.DS_Store|[^/]+\.tsbuildinfo)$/
const lastName = (p: string) => p.replace(/\/+$/, '').split('/').pop() ?? ''
/** 이름 몇 개만 (더 있으면 끝에 수를 적는다: 판정은 줄이기 전의 목록으로 한다) */
const some = (names: string[], n = 8) => (names.length > n ? [...names.slice(0, n), `… +${names.length - n} more`] : names)
/** dir 아래(깊이 4, 폴더 3000개까지)에 .git 이라는 이름이 있는가: 다시 만들 수 있는 폴더 안에 놓인 다른 저장소 · 작업 사본. 링크는 따라가지 않는다 */
function holdsGit(dirs: string[]): boolean {
  let left = 3000
  const walk = (dir: string, depth: number): boolean => {
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return false }
    if (entries.some((e) => e.name === '.git')) return true
    if (depth >= 4) return false
    for (const e of entries) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue
      if (--left < 0) return false
      if (walk(path.join(dir, e.name), depth + 1)) return true
    }
    return false
  }
  return dirs.some((d) => { try { return fs.lstatSync(d).isDirectory() && walk(d, 1) } catch { return false } })
}
const lines = (s: string) => (s ? s.split('\n') : [])
/** git 이 실패하며 한 말 */
const errText = (e: unknown): string => (e && typeof e === 'object' && 'stderr' in e && typeof e.stderr === 'string' && e.stderr.trim() ? e.stderr : e instanceof Error ? e.message : String(e)).trim()
/** 그 말의 첫 줄만, 경로는 이름으로 줄여서 */
const noteOf = (e: unknown, dir: string): string => {
  const text = errText(e).split('\n')
  return (text.find((l) => /^(fatal|error):/.test(l)) ?? text[0] ?? '').split(dir).join(path.basename(dir)).slice(0, 200)
}

/** 한 번에 하나씩: 두 호출이 같은 작업 사본을 함께 지우지 않게 */
let chain: Promise<unknown> = Promise.resolve()
function serial<T>(run: () => Promise<T>): Promise<T> {
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  return next
}

interface Root { root: string; name: string; common: string; base?: string; inApp: (raw: string) => boolean }

/** 쓸 수 있는 곳(따로 둔 작업 폴더)인가. 아니면 까닭 */
async function rootOf(d: TidyDeps): Promise<Root | TidyStop> {
  if (!d.appRoot) return 'no-app-repo'
  const w = workFolderOf(d.workFolder, d.appRoot)
  if (!w?.ok) return 'no-work-folder'
  const root = real(w.path)
  if (!root) return 'no-work-folder'
  const inApp = appFolderTouch(d.appRoot)
  if (inApp(root)) return 'touches-app'
  const out = await quiet(root, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir'])
  const [top, commonRaw] = lines(out ?? '')
  const common = commonRaw ? real(commonRaw) : undefined
  if (!top || real(top) !== root || !common) return 'not-git'
  // 작업 폴더가 앱 폴더의 작업 사본이면 그 저장소(.git)는 앱 폴더 안이다: 거기에는 쓰지 않는다
  if (inApp(common)) return 'touches-app'
  if (protectedBy(d, root) || protectedBy(d, common)) return 'touches-research'
  let base: string | undefined
  for (const b of DEFAULTS) if (!base && (await quiet(root, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${b}`]))) base = `origin/${b}`
  return { root, name: path.basename(root), common, ...(base && { base }), inApp }
}

const protectedBy = (d: TidyDeps, at: string) => d.protect.some((p) => touch(path.resolve(p), at) || touch(real(p) ?? path.resolve(p), at))

interface Listed { dir: string; branch?: string; locked: boolean; prunable: boolean; bare: boolean }

/** git worktree list --porcelain → 작업 사본들 (첫째 = 주 작업 사본도 그대로 돌려준다: 부르는 쪽이 뺀다) */
export function parseList(out: string): Listed[] {
  return out.split('\n\n').map((b) => b.split('\n')).filter((l) => l[0]?.startsWith('worktree ')).map((l) => {
    const branch = l.find((x) => x.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length)
    return { dir: l[0]!.slice('worktree '.length), ...(branch && { branch }), locked: l.some((x) => /^locked( |$)/.test(x)), prunable: l.some((x) => /^prunable( |$)/.test(x)), bare: l.includes('bare') }
  })
}

interface Seen { row: TidyRow; dir: string; head?: string }

/** gh pr list --head <브랜치> --state all */
const Prs = z.array(z.object({ number: z.number(), state: z.string(), headRefOid: z.string(), baseRefName: z.string() }).passthrough())

/** 작업 사본 하나를 본다: 지워도 되는가, 아니면 왜 */
async function inspect(d: TidyDeps, r: Root, w: Listed, all: readonly Listed[]): Promise<Seen> {
  const row: TidyRow = { name: path.basename(w.dir), ...(w.branch && { branch: w.branch }), removable: false }
  const no = (...why: TidyWhy[]): Seen => ({ row: { ...row, why }, dir: w.dir })
  let link: boolean
  try { link = fs.lstatSync(w.dir).isSymbolicLink() } catch { return no('missing') }
  if (link) return no('link')
  const at = real(w.dir)
  if (w.prunable || !at || !fs.statSync(at).isDirectory()) return no('missing')
  if (r.inApp(w.dir) || r.inApp(at)) return no('in-app')
  if (protectedBy(d, at) || protectedBy(d, path.resolve(w.dir))) return no('in-research')
  if (isInside(at, r.root)) return no('holds-work-folder')
  // 그 폴더 안에 놓인 다른 작업 사본은 폴더와 함께 사라진다 (git 은 무시된 폴더 안을 보지 않는다)
  if (all.some((o) => o !== w && [path.resolve(o.dir), real(o.dir)].some((x) => x !== undefined && x !== at && isInside(fold(at), fold(x))))) return no('holds-work-copy')
  // 그 자리의 git 이 정말 이 저장소의 작업 사본인가 (다른 저장소가 그 자리에 놓였으면 손대지 않는다)
  const [top, commonRaw, gitDir, head] = lines((await quiet(at, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--absolute-git-dir', 'HEAD'])) ?? '')
  if (!top || real(top) !== at || !commonRaw || real(commonRaw) !== r.common || !gitDir || !head || !/^[0-9a-f]{40,64}$/.test(head)) return no('not-this-repo')
  row.head = head.slice(0, 7)
  const why: TidyWhy[] = []
  if (w.locked) why.push('locked')
  if (IN_PROGRESS.some((f) => fs.existsSync(path.join(gitDir, f)))) why.push('in-progress')
  if (w.branch && DEFAULTS.includes(w.branch)) why.push('default-branch')
  const touched = Math.max(0, ...['HEAD', 'index', 'logs/HEAD'].map((f) => { try { return fs.statSync(path.join(gitDir, f)).mtimeMs } catch { return 0 } }))
  if (Date.now() - touched < (d.idleMs ?? IDLE_MS)) why.push('recent')
  // 깨끗한가: 사용자 설정(status.showUntrackedFiles=no)이 새 파일을 가리지 않게 옵션을 적는다. 읽지 못하면 깨끗하지 않은 것으로
  const status = await scan(at, ['status', '--porcelain', '--untracked-files=normal', '--ignored=matching'])
  const changed = status === undefined ? undefined : lines(status).filter((l) => !l.startsWith('!! '))
  if (!changed || changed.length) { why.push('dirty'); row.dirty = changed?.length ?? 1 }
  // 무시된 것은 「깨끗함」에 들지 않지만 폴더와 함께 사라진다: 다시 만들 수 있다고 알려진 것만 있을 때에만 지운다
  const ignored = lines(status ?? '').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3).replace(/^"(.*)"$/, '$1'))
  const regen = ignored.filter((x) => REGENERABLE.test(lastName(x))), other = ignored.filter((x) => !REGENERABLE.test(lastName(x)))
  if (regen.length) row.ignored = some(regen)
  if (other.length) { why.push('ignored-files'); row.ignoredOther = some(other) }
  if (holdsGit(regen.map((x) => path.join(at, x)))) why.push('holds-git')
  const flags = await scan(at, ['ls-files', '-v'])
  // status는 하위 저장소 안의 고침을 보지 않는다 (git.ts stayOut): 받아 둔 하위 저장소가 있으면 지우지 않는다
  const listed = await scan(at, ['ls-files', '-s', '-z'])
  if (flags === undefined || /^[a-zS] /m.test(flags) || listed === undefined || gitlinksIn(listed).some((p) => fs.existsSync(path.join(at, p, '.git')))) why.push('hidden-changes')
  // 올라갔고 합쳐졌는가
  if (!r.base) why.push('no-default')
  else if (await read(at, ['merge-base', '--is-ancestor', head, r.base]).then(() => true, () => false)) row.how = 'in-default'
  else if (!w.branch) why.push('not-merged')
  else {
    const merged = await mergedPr(d, r, w.branch, head)
    if (typeof merged === 'number') { row.how = 'pr-merged'; row.pr = merged } else why.push(merged)
  }
  if (why.length) { delete row.how; delete row.pr }
  return { row: { ...row, removable: !why.length, ...(why.length && { why }) }, dir: w.dir, head }
}

/** 끝 커밋 head 가 기본 브랜치에 합쳐진 PR에 들어 있으면 그 번호, 아니면 까닭 */
async function mergedPr(d: TidyDeps, r: Root, branch: string, head: string): Promise<number | TidyWhy> {
  if (!/github\.com[:/]/.test((await quiet(r.root, ['remote', 'get-url', 'origin'])) ?? '')) return 'not-merged'
  let prs: z.infer<typeof Prs>
  try { prs = Prs.parse(JSON.parse(await d.gh(r.root, ['pr', 'list', '--head', branch, '--state', 'all', '--limit', '30', '--json', 'number,state,headRefOid,baseRefName']))) } catch { return 'gh-failed' }
  if (prs.some((p) => p.state === 'OPEN')) return 'pr-open'
  const done = prs.filter((p) => p.state === 'MERGED' && `origin/${p.baseRefName}` === r.base)
  for (const p of done) {
    if (p.headRefOid === head) return p.number
    // GitHub에서 main을 받아 PR의 끝이 더 나아갔으면: 폴더의 끝 커밋이 그 안에 있는지
    const inside = await git(r.root, ['fetch', 'origin', `refs/pull/${p.number}/head`])
      .then(() => read(r.root, ['merge-base', '--is-ancestor', head, p.headRefOid])).then(() => true, () => false)
    if (inside) return p.number
  }
  return done.length ? 'newer-commits' : 'not-merged'
}

/** 지울 수 있는 후보: 주 작업 사본(첫째)과 작업 폴더 자신, bare 는 뺀다 */
const listed = async (r: Root): Promise<Listed[]> => parseList((await quiet(r.root, ['worktree', 'list', '--porcelain'])) ?? '')
const candidates = (r: Root, all: readonly Listed[]): Listed[] =>
  all.slice(1).filter((w) => !w.bare && real(w.dir) !== r.root && path.resolve(w.dir) !== r.root)

const fetchOrigin = (root: string) => git(root, ['fetch', 'origin'], { timeout: GIT_TIMEOUT.remote }).then(() => true, () => false)

/** 미리보기(remove 없음) 또는 이름을 받은 작업 사본 지우기 */
export function tidy(d: TidyDeps, remove?: readonly string[], now = new Date()): Promise<CentralTidy> {
  return serial(async () => {
    const at = now.toISOString()
    const r = await rootOf(d)
    if (typeof r === 'string') return { stop: r, at }
    const fetched = await fetchOrigin(r.root)
    const head = { repo: r.name, ...(r.base && { base: r.base }), fetched, at }
    const all = await listed(r)
    const list = candidates(r, all)
    if (!remove) {
      const rows: TidyRow[] = []
      for (const w of list.slice(0, MAX_ROWS)) rows.push((await inspect(d, r, w, all)).row)
      return { ...head, rows, ...(list.length > MAX_ROWS && { more: list.length - MAX_ROWS }) }
    }
    // 받지 못했으면 지우지 않는다: 낡은 origin/main 과 견준 「합쳐짐」을 믿지 않는다
    const results: TidyResult[] = []
    for (const name of [...new Set(remove)]) results.push(fetched ? await removeOne(d, r, name) : { name, removed: false, why: ['fetch-failed'] })
    return { ...head, results }
  })
}

/** 이름 하나: 다시 확인하고, 맞을 때만 지운다 */
async function removeOne(d: TidyDeps, r: Root, name: string): Promise<TidyResult> {
  const no = (...why: TidyWhy[]): TidyResult => ({ name, removed: false, why })
  // 이름은 경로를 만드는 데 쓰지 않는다: git 이 적어 둔 작업 사본의 폴더 이름과 글자 그대로 견주기만 한다
  if (/[/\\\0]/.test(name) || name === '.' || name === '..') return no('bad-name')
  const all = await listed(r)
  const hits = candidates(r, all).filter((w) => path.basename(w.dir) === name)
  if (!hits.length) return no('unknown-name')
  if (hits.length > 1) return no('ambiguous-name')
  const w = hits[0]!
  const seen = await inspect(d, r, w, all)
  const { removable, ...row } = seen.row
  if (!removable || !seen.head) return { ...row, removed: false }
  try {
    // --force 없이: 바뀐 파일 · 잠금이 그사이 생겼으면 git 이 거절한다
    await git(r.root, ['worktree', 'remove', '--', w.dir], { timeout: GIT_TIMEOUT.backup })
  } catch (e) {
    return { ...row, removed: false, why: ['git-refused'], note: noteOf(e, w.dir) }
  }
  let branchDeleted: boolean | undefined
  if (w.branch) {
    // 확인한 그 커밋에 그대로 있을 때만 (그사이 브랜치가 나아갔으면 둔다)
    const tip = await quiet(r.root, ['rev-parse', '--verify', '--quiet', `refs/heads/${w.branch}`])
    branchDeleted = tip === seen.head && !DEFAULTS.includes(w.branch) && await git(r.root, ['branch', '-D', '--', w.branch]).then(() => true, () => false)
  }
  d.log(`central tidy: removed work copy ${w.dir} (${w.branch ? `branch ${w.branch}${branchDeleted ? ' deleted' : ' kept'}` : 'detached'} at ${seen.head}, ${row.how}${row.pr ? ` #${row.pr}` : ''})`)
  return { ...row, removed: true, ...(branchDeleted !== undefined && { branchDeleted }) }
}

/** 작업 폴더의 기본 브랜치를 origin 에서 빨리감기로 받는다. 갈라졌으면 받지 않고 알린다 */
export function pullMain(d: TidyDeps): Promise<CentralPull> {
  return serial(async () => {
    const r = await rootOf(d)
    if (typeof r === 'string') return { stop: r, pulled: false }
    const branch = (await quiet(r.root, ['rev-parse', '--abbrev-ref', 'HEAD'])) ?? ''
    const head = { repo: r.name, branch, ...(r.base && { base: r.base }) }
    if (!r.base) return { ...head, pulled: false, why: 'no-default' }
    if (`origin/${branch}` !== r.base) return { ...head, pulled: false, why: 'not-on-default' }
    const gitDir = await quiet(r.root, ['rev-parse', '--absolute-git-dir'])
    if (!gitDir || IN_PROGRESS.some((f) => fs.existsSync(path.join(gitDir, f)))) return { ...head, pulled: false, why: 'in-progress' }
    if (!(await fetchOrigin(r.root))) return { ...head, pulled: false, why: 'fetch-failed' }
    const [ahead, behind] = ((await quiet(r.root, ['rev-list', '--left-right', '--count', `HEAD...${r.base}`])) ?? '').split(/\s+/).map(Number)
    if (ahead === undefined || behind === undefined || !Number.isFinite(ahead) || !Number.isFinite(behind)) return { ...head, pulled: false, why: 'git-refused' }
    if (behind === 0) return { ...head, pulled: false, why: ahead ? 'ahead' : 'up-to-date', ahead, behind }
    if (ahead > 0) return { ...head, pulled: false, why: 'diverged', ahead, behind }
    const from = await read(r.root, ['rev-parse', 'HEAD'])
    try {
      await git(r.root, ['merge', '--ff-only', r.base])
    } catch (e) {
      return { ...head, pulled: false, why: /overwritten|local changes|untracked working tree/i.test(errText(e)) ? 'local-changes' : 'git-refused', behind, note: noteOf(e, r.root) }
    }
    const to = await read(r.root, ['rev-parse', 'HEAD'])
    d.log(`central tidy: fast-forwarded ${r.root} ${branch} ${from.slice(0, 7)}..${to.slice(0, 7)} (${behind} commits)`)
    return { ...head, pulled: true, from: from.slice(0, 7), to: to.slice(0, 7), commits: behind }
  })
}
