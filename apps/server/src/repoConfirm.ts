/**
 * 확정 카드의 일 (명세 95, 12/23 사용자 승인): 연구 저장소의 브랜치 하나를 GitHub에 올리고 · PR을 열고 · 합친다. 카드는 agentConfirmCard.ts.
 * 「브랜치만 올릴까요?」 카드(only: 'push', 12/31 피드백)는 올리기에서 끝난다.
 * 사용자가 카드에서 고른 뒤에만 runConfirm이 돈다. 카드에 적힌 끝 커밋(head)만 올리고 합친다.
 * - 저장소의 설정 · 훅을 쓰지 않는다: 에이전트가 고친 것이 격리 밖에서 돌 수 있다. 연구 저장소에서 부르는 git은 이름 읽기(rev-parse · symbolic-ref · remote get-url)뿐이고,
 *   나머지(견주기 · 받기 · 올리기)는 앱 폴더에 잠깐 만든 빈 저장소에서 그 저장소의 객체만 빌려(alternates) 한다. 사용자의 저장소에는 아무것도 쓰지 않는다.
 * - 이 컴퓨터의 git이 낸 오류 글은 카드 · 대화에 옮기지 않는다: .git 안의 바로가기가 가리킨 파일의 글이 섞일 수 있다 (12/23 독립 검토).
 * - 강제로 올리지 않는다. 브랜치를 만들거나(원격의 같은 이름 빼고) 지우지 않는다. 기본 브랜치에 바로 올리지 않는다.
 * - 합치기는 merge commit 하나뿐이고 --match-head-commit으로 그 커밋일 때만. 알 수 없으면 합치지 않는다.
 * - 합치기 요청과 바로 뒤의 확인이 함께 실패하면 다음 바퀴에 다시 보낸다 (명세 131).
 * - 답한 일은 앱이 늦게 켜져도 끝까지 한다. 검사를 기다리는 한도(waitMs)는 답한 때가 아니라 기다리기 시작한 때부터 센다 (명세 132).
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { CONFIRM_WAIT_MIN, confirmOpens, type ConfirmAskBody, type ConfirmCard } from '@rw/core/contract/agentConfirm'
import { githubSlug } from './appPush.js'
import { appGithubToken, git, gitRun, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

const exec = promisify(execFile)
/** 연구 저장소에서 이름만 읽는다. 없는 객체를 받으러 가지 않는다: 저장소 설정(uploadpack)의 명령이 돌 수 있다 */
const peekName = (repo: string, args: string[]) => git(repo, args, { timeout: GIT_TIMEOUT.read, env: { GIT_NO_LAZY_FETCH: '1' } })

export interface ConfirmIO {
  /** gh를 정해 둔 인자로 (저장소는 늘 --repo로 준다). 실패하면 던진다 */
  gh(args: string[]): Promise<string>
  /** 연구 저장소의 GitHub 주소. GitHub가 아니면 null */
  remote(repo: string): Promise<{ slug: string; url: string } | null>
  /** 검사를 다시 보는 간격 */
  pollMs: number
  /** PR을 올린 뒤 이만큼은 합치지 않는다: 검사가 아직 GitHub에 걸리지 않아 「검사 없음」으로 보일 수 있다 */
  settleMs: number
  /** 검사가 모두 초록인데도 저장소 규칙이 막고 있으면 이만큼 기다린 뒤 멈춘다 */
  blockedMs: number
  /** 기다리기 시작한 뒤 이만큼 지나도 검사가 끝나지 않으면 멈춘다. 앱을 다시 켜면 새로 센다 */
  waitMs: number
}

export const realIO: ConfirmIO = {
  gh: async (args) => {
    const token = appGithubToken()
    return (await exec('gh', args, {
      cwd: os.tmpdir(), timeout: GIT_TIMEOUT.remote, maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1', ...(token && { GH_TOKEN: token }) },
    })).stdout
  },
  remote: async (repo) => {
    const urls = (await peekName(repo, ['remote', 'get-url', '--push', '--all', 'origin']).catch(() => '')).split('\n').filter(Boolean)
    const url = urls.length === 1 ? urls[0]! : ''
    // 주소 꼴은 GitHub의 셋뿐이다: ext:: 같은 다른 꼴은 프로그램을 돌린다
    if (!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)[\w.-]+\/[\w.-]+\/?$/.test(url)) return null
    const slug = githubSlug(url)
    return slug ? { slug, url } : null
  },
  pollMs: 20_000, settleMs: 60_000, blockedMs: 5 * 60_000, waitMs: CONFIRM_WAIT_MIN * 60_000,
}

/** 멈춘 까닭: 카드와 대화에 그대로 보인다 */
class Stop extends Error {}
const refuse = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
/** 명령이 낸 오류의 칸 (execFile: code · stdout · stderr) */
const part = (e: unknown, k: 'code' | 'stdout' | 'stderr'): unknown => (typeof e === 'object' && e !== null ? Reflect.get(e, k) : undefined)
const errText = (e: unknown): string => String(part(e, 'stderr') ?? '').trim() || (e instanceof Error ? e.message : String(e))
/** 까닭에 붙일 한 줄. 주소에 든 로그인 정보는 지운다 */
const lineOf = (e: unknown): string => (errText(e).split('\n').map((l) => l.trim()).filter((l) => l && !/^(To |hint:)/.test(l)).at(0) ?? '').replace(/\/\/[^/@\s]+@/g, '//').slice(0, 200)
/** 올리기 오류에서 GitHub이나 연결이 낸 줄만 (이 컴퓨터의 git이 읽은 파일의 글은 옮기지 않는다) */
const farLine = (e: unknown): string => { const l = errText(e).split('\n').map((x) => x.trim()).find((x) => /^(remote: \S|ssh: |fatal: unable to access )/.test(x)); return l ? `: ${lineOf(l)}` : '' }
const noLogin = (e: unknown): boolean => part(e, 'code') === 'ENOENT' || /gh auth login|not logged in|HTTP 401|Bad credentials|Authentication failed|could not read Username|Permission denied \(publickey/i.test(errText(e))
const LOGIN = () => t('이 컴퓨터가 GitHub에 로그인되어 있지 않음', 'This computer is not logged in to GitHub')
const ghStop = (e: unknown): Stop => new Stop(noLogin(e) ? LOGIN() : t(`GitHub에 묻지 못함: ${lineOf(e)}`, `GitHub did not answer: ${lineOf(e)}`))

// ---------- GitHub의 저장소 ----------

const RepoView = z.object({ full_name: z.string().regex(/^[\w.-]+\/[\w.-]+$/), private: z.boolean(), default_branch: z.string().min(1), archived: z.boolean().optional(), allow_merge_commit: z.boolean().optional(), permissions: z.object({ push: z.boolean() }).passthrough().optional() }).passthrough()
const readRepo = async (io: ConfirmIO, slug: string) => RepoView.parse(JSON.parse(await io.gh(['api', `repos/${slug}`])))

// ---------- 빌린 객체로 보는 빈 저장소 ----------

const QUIET = ['core.hooksPath=/dev/null', 'core.fsmonitor=false', 'push.followTags=false', 'push.gpgSign=false', 'push.recurseSubmodules=no', 'fetch.recurseSubmodules=false', 'gc.auto=0', 'maintenance.auto=false', 'log.showSignature=false', 'core.alternateRefsCommand=true'].flatMap((c) => ['-c', c])

/** 얕은 저장소의 경계 커밋. 바로가기는 따라가지 않고 커밋 이름만 옮긴다: 다른 파일을 가리키면 git의 오류 글에 그 파일의 첫 줄이 든다 */
function shallowOf(common: string): string {
  let fd: number | undefined
  try {
    fd = fs.openSync(path.join(common, 'shallow'), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    return fs.fstatSync(fd).isFile() ? fs.readFileSync(fd, 'utf8').split('\n').filter((l) => /^[0-9a-f]{40,64}$/.test(l)).map((l) => `${l}\n`).join('') : ''
  } catch { return '' } finally { if (fd !== undefined) fs.closeSync(fd) }
}

/** 저장소의 객체만 빌린 빈 저장소에서 f를 돌리고 치운다. 연구 저장소의 설정 · 훅 · 속성은 여기에 없다 */
async function withPeek<T>(repo: string, base: string, f: (g: (args: string[], timeout?: number) => Promise<string>) => Promise<T>): Promise<T> {
  const common = await peekName(repo, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  fs.mkdirSync(base, { recursive: true })
  const dir = fs.mkdtempSync(path.join(base, '.confirm-'))
  try {
    await gitRun(['init', '--quiet', '--bare', '--template=', dir])
    fs.mkdirSync(path.join(dir, 'objects', 'info'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'objects', 'info', 'alternates'), `${path.join(common, 'objects')}\n`)
    const shallow = shallowOf(common)
    if (shallow) fs.writeFileSync(path.join(dir, 'shallow'), shallow)
    return await f(async (args, timeout = GIT_TIMEOUT.remote) => (await gitRun([...QUIET, `--git-dir=${dir}`, ...args], { timeout })).trim())
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** 브랜치의 끝 커밋 (이 컴퓨터에 없으면 undefined). 이름만 읽고, 커밋이 정말 있는지는 빈 저장소의 견주기가 본다 */
const tipOf = (repo: string, branch: string) => peekName(repo, ['rev-parse', '--verify', '--quiet', '--end-of-options', `refs/heads/${branch}`]).then((s) => (/^[0-9a-f]{40,64}$/.test(s) ? s : undefined), () => undefined)

/** 원격의 기본 브랜치 (GitHub에 묻지 못할 때): 이 저장소가 아는 origin/HEAD, 없으면 main · master */
async function knownBase(repo: string): Promise<string | undefined> {
  const head = await peekName(repo, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')
  if (head.startsWith('origin/')) return head.slice('origin/'.length)
  for (const b of ['main', 'master']) if (await peekName(repo, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${b}`]).catch(() => '')) return b
  return undefined
}

/** 카드에 보이고 GitHub에 올라가는 한 줄: 보이지 않는 글자(글 방향 바꾸기 등)로 다르게 보이지 않게 */
const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '')
type Seen = Pick<ConfirmCard, 'repo' | 'branch' | 'base' | 'head' | 'title' | 'items' | 'loose' | 'files' | 'open' | 'opens' | 'only'>

/** 카드의 자료를 읽는다. 아무것도 올리지 않는다. 카드를 열지 못할 까닭이 있으면 던진다. git의 오류 글은 에이전트에게 돌려주지 않는다 */
export const inspectBranch = (io: ConfirmIO, repo: string, tmp: string, b: ConfirmAskBody): Promise<Seen> => inspect(io, repo, tmp, b)
  .catch((e: unknown) => {
    if (e instanceof WorkbenchError) throw e
    console.error('confirm_ask: could not read the repository', e) // 까닭은 서버 로그에만
    throw refuse('저장소를 읽지 못해 카드를 열지 않습니다', 'No card: the app could not read this repository')
  })

async function inspect(io: ConfirmIO, repo: string, tmp: string, b: ConfirmAskBody): Promise<Seen> {
  const remote = await io.remote(repo)
  if (!remote) throw refuse('origin이 GitHub 저장소가 아니라 카드를 열지 않습니다', 'No card: origin of this repository is not one GitHub repository')
  const branch = b.branch
  // refs/ 아래 글자 그대로의 브랜치 이름만 받는다 (@{-1} · HEAD~1 같은 말은 아니다)
  if (/\p{Cf}/u.test(branch) || !(await gitRun(['check-ref-format', `refs/heads/${branch}`]).then(() => true, () => false))) throw refuse(`브랜치 이름이 맞지 않습니다: ${branch}`, `No card: ${branch} is not a branch name`)
  const head = await tipOf(repo, branch)
  if (!head) throw refuse(`이 컴퓨터에 브랜치 ${branch}가 없습니다`, `No card: this computer has no branch ${branch}`)
  const seen = await readRepo(io, remote.slug).catch(() => undefined) // 읽지 못하면 공개로 본다 (답할 때 다시 읽는다)
  const base = seen?.default_branch ?? await knownBase(repo)
  if (!base) throw refuse('GitHub의 기본 브랜치를 알 수 없습니다', 'No card: the default branch on GitHub is unknown')
  if (base === branch) throw refuse(`${branch}는 기본 브랜치입니다. 일은 다른 브랜치에 커밋하고 그 브랜치로 물으세요`, `No card: ${branch} is the default branch. Commit the work on another branch and ask with that branch`)
  const slug = seen?.full_name ?? remote.slug
  // 브랜치만 올릴 때는 받는 브랜치가 무엇이든 이 브랜치의 열린 PR 모두에 커밋이 들어간다
  const opens = seen && b.only ? await openPrs(io, slug, branch).then((l) => l.map((p) => p.number), () => []) : []
  const open = seen && !b.only && (await openPr(io, slug, branch, base).catch(() => undefined))?.number
  return withPeek(repo, tmp, async (g) => {
    // 이 저장소가 아는 origin/<기본 브랜치>로 대신하지 않는다: 에이전트가 고칠 수 있어 올릴 커밋이 적어 보일 수 있다
    const from = await g(['fetch', '--quiet', '--no-tags', '--end-of-options', remote.url, `+refs/heads/${base}:refs/heads/base`]).then(() => g(['rev-parse', '--verify', 'refs/heads/base^{commit}']), () => '')
    if (!from) throw refuse(`GitHub의 ${base}를 받지 못했습니다`, `No card: could not read ${base} from GitHub`)
    // 저장소에 든 .gitattributes 어디에든 LFS가 있으면: 큰 파일은 git만으로 올라가지 않는다. 찾지 못함은 1, 다른 오류는 그대로 던진다
    const lfs = await g(['grep', '-l', '-I', '-e', 'filter=lfs', head, '--', ':(glob)**/.gitattributes']).catch((e: unknown) => { if (part(e, 'code') === 1) return ''; throw e })
    if (lfs) throw refuse('Git LFS를 쓰는 저장소는 아직 이 카드로 올리지 못합니다', 'No card: this repository uses Git LFS, which the card cannot upload yet')
    const commits = (await g(['rev-list', '--topo-order', `${from}..${head}`])).split('\n').filter(Boolean)
    if (!commits.length) throw refuse(`${branch}에 ${base}에 없는 커밋이 없습니다`, `No card: ${branch} has no commit that ${base} lacks`)
    const told = new Set<string>()
    const items = b.items.map((it) => ({
      text: oneLine(it.text),
      commits: [...new Set(it.commits.map((c) => {
        const hit = commits.filter((x) => x.startsWith(c.toLowerCase()))
        if (hit.length !== 1) throw refuse(`근거 커밋 ${c}가 ${branch}에서 올릴 커밋이 아닙니다`, `No card: ${c} is not one of the commits ${branch} adds to ${base}`)
        told.add(hit[0]!)
        return hit[0]!
      }))],
    }))
    const loose = commits.filter((c) => !told.has(c))
    const files = (await g(['diff', '--name-only', '--no-ext-diff', '--no-textconv', '--no-renames', '-z', `${from}...${head}`])).split('\0').filter(Boolean).length
    return { repo: { slug, name: slug.split('/')[1]!, public: seen?.private !== true }, branch, base, head, title: oneLine(b.title), items, ...(b.only && { only: b.only }), ...(opens.length && { opens }), ...(open && { open }), ...(loose.length && { loose: { n: loose.length, shas: loose.slice(0, 10) } }), files }
  })
}

// ---------- 올리기 · PR · 합치기 ----------

/** PR 설명: 카드의 설명 항목 그대로 */
export const prBody = (c: Pick<ConfirmCard, 'items' | 'loose'>): string => [
  ...c.items.map((i) => `- ${i.text} (${i.commits.join(', ')})`),
  ...(c.loose ? ['', t(`설명 없는 커밋 ${c.loose.n}개: `, `${c.loose.n} commits without a description: `) + c.loose.shas.join(', ')] : []),
].join('\n')

const Check = z.object({ status: z.string().nullish(), conclusion: z.string().nullish(), state: z.string().nullish() }).passthrough()
/** 검사 묶음 하나로. 아는 초록(SUCCESS · NEUTRAL · SKIPPED)만 초록이고, 모르는 값은 실패다 */
export function checksOf(checks: readonly z.infer<typeof Check>[]): 'none' | 'pending' | 'passed' | 'failed' {
  if (!checks.length) return 'none'
  const one = (c: z.infer<typeof Check>) => {
    if (c.status && c.status !== 'COMPLETED') return 'pending'
    const v = c.conclusion || c.state
    return v === 'PENDING' || v === 'EXPECTED' ? 'pending' : v === 'SUCCESS' || v === 'NEUTRAL' || v === 'SKIPPED' ? 'passed' : 'failed'
  }
  const all = checks.map(one)
  return all.includes('failed') ? 'failed' : all.includes('pending') ? 'pending' : 'passed'
}
const PrView = z.object({ state: z.string(), headRefOid: z.string(), baseRefName: z.string(), isDraft: z.boolean(), mergeable: z.string(), mergeStateStatus: z.string(), statusCheckRollup: z.array(Check).nullish(), mergeCommit: z.object({ oid: z.string().regex(/^[0-9a-f]{40,64}$/) }).passthrough().nullish() }).passthrough()
const PrList = z.array(z.object({ number: z.number(), url: z.string(), isCrossRepository: z.boolean() }).passthrough())
const Parents = z.object({ parents: z.array(z.object({ sha: z.string() }).passthrough()) }).passthrough()

/** 이 브랜치에서 base로 가는 열린 PR 모두 (fork의 같은 이름은 아니다). base가 없으면 어디로 가는 것이든. 한도는 거르기 전의 fork까지 세므로 gh의 처음 값(30)보다 넉넉히 준다 */
const openPrs = async (io: ConfirmIO, slug: string, branch: string, base?: string) => PrList.parse(JSON.parse(await io.gh(['pr', 'list', '--repo', slug, '--state', 'open', '--head', branch, ...(base ? ['--base', base] : ['--limit', '1000']), '--json', 'number,url,isCrossRepository']))).filter((p) => !p.isCrossRepository)
/** 이 브랜치에서 기본 브랜치로 가는 열린 PR 하나 (확정 카드) */
const openPr = async (io: ConfirmIO, slug: string, branch: string, base: string) => (await openPrs(io, slug, branch, base))[0]

/** 이 브랜치의 열린 PR, 없으면 연다. 있던 PR의 제목과 설명은 사용자의 글일 수 있어 고치지 않는다 (카드가 그렇게 말한다) */
async function pullRequest(io: ConfirmIO, it: ConfirmCard): Promise<{ number: number; url: string }> {
  const list = () => openPr(io, it.repo.slug, it.branch, it.base)
  const open = await list()
  if (open) return { number: open.number, url: open.url }
  const failed = await io.gh(['pr', 'create', '--repo', it.repo.slug, '--head', it.branch, '--base', it.base, '--title', it.title, '--body', prBody(it)]).then(() => undefined, (e: unknown) => ({ e }))
  // 만들었는지는 목록으로 확인한다 (응답만 끊겼을 수 있다)
  const made = await list()
  if (made) return { number: made.number, url: made.url }
  throw failed ? ghStop(failed.e) : new Stop(t('PR을 열었는데 GitHub 목록에 보이지 않음', 'The pull request was opened but GitHub does not list it'))
}

/**
 * 사용자가 고른 일을 끝까지 한다. it을 그 자리에서 고치고 바뀔 때마다 save를 부른다. 앱이 다시 켜지면 같은 카드로 다시 부른다(이미 한 것은 다시 해도 같다).
 * alive가 false면(앱을 닫음 · 대화를 지움) 아무것도 더 하지 않고 돌아온다
 */
export async function runConfirm(io: ConfirmIO, repo: string, tmp: string, it: ConfirmCard, o: { save(): void; alive(): boolean }): Promise<void> {
  const settle = (state: 'merged' | 'pr' | 'pushed' | 'stopped', why?: string) => { it.state = state; if (why) it.why = why; o.save() }
  const sameTip = async () => {
    const tip = await tipOf(repo, it.branch)
    if (tip !== it.head) throw new Stop(tip ? t('카드를 연 뒤 브랜치에 새 커밋이 생김', 'The branch got new commits after the card opened') : t('이 컴퓨터에 브랜치가 없음', 'The branch is no longer on this computer'))
  }
  try {
    if (!it.pr) {
      await sameTip()
      const remote = await io.remote(repo)
      if (!remote) throw new Stop(t('origin이 GitHub 저장소가 아님', 'origin is not one GitHub repository'))
      const seen = await readRepo(io, remote.slug).catch((e: unknown) => { throw ghStop(e) })
      if (seen.full_name.toLowerCase() !== it.repo.slug.toLowerCase()) throw new Stop(t('origin이 카드를 연 뒤 다른 저장소로 바뀜', 'origin points to another repository than when the card opened'))
      if (!seen.private && !it.typed) throw new Stop(t('저장소가 공개로 바뀌어 문장을 쳐야 함', 'The repository became public, so the sentence must be typed'))
      if (seen.default_branch !== it.base || it.branch === it.base) throw new Stop(t(`기본 브랜치가 ${seen.default_branch}로 바뀜`, `The default branch changed to ${seen.default_branch}`))
      if (seen.archived || seen.permissions?.push !== true) throw new Stop(t('이 GitHub 계정에 올릴 권한이 없음', 'This GitHub account may not push to the repository'))
      if (it.answer === 'confirm' && seen.allow_merge_commit === false) throw new Stop(t('저장소가 커밋을 그대로 남기는 합치기(merge commit)를 막음', 'The repository does not allow merge commits'))
      if (it.only) {
        // 카드는 「PR을 열지 않고, 합치지 않음」이라고 말했다: 카드에 없던 열린 PR에 커밋이 들어가게 하지 않는다 (12/31 독립 검토)
        const now = (await openPrs(io, it.repo.slug, it.branch).catch((e: unknown) => { throw ghStop(e) })).map((p) => p.number), shown = confirmOpens(it)
        const more = now.filter((n) => !shown.includes(n)).map((n) => `#${n}`).join(' · ')
        if (more) throw new Stop(t(`카드에 없던 열린 PR ${more}에 커밋이 들어가게 되어 올리지 않음`, `Not pushed: the commits would go into open pull requests that the card did not show: ${more}`))
        it.opens = now // 그사이 닫힌 PR은 뺀다: 결과는 커밋이 들어간 PR만 말한다
      }
      if (!o.alive()) return
      await withPeek(repo, tmp, (g) => g(['push', '--porcelain', '--no-verify', '--end-of-options', remote.url, `${it.head}:refs/heads/${it.branch}`], GIT_TIMEOUT.clone))
        .catch((e: unknown) => { throw new Stop(noLogin(e) ? LOGIN() : /rejected|fetch first|non-fast-forward/i.test(errText(e) + String(part(e, 'stdout') ?? '')) ? t('GitHub의 같은 브랜치에 다른 커밋이 있거나 저장소 규칙이 막아 올리지 못함', 'Not pushed: the branch on GitHub has other commits, or a repository rule refused it') : t(`올리지 못함${farLine(e)}`, `Not pushed${farLine(e)}`)) })
      if (!o.alive()) return
      if (it.only || it.answer === 'push') return settle('pushed') // 브랜치만: PR을 열지 않는다
      it.pr = { ...await pullRequest(io, it).catch((e: unknown) => { throw e instanceof Stop ? e : ghStop(e) }), at: new Date().toISOString() }
      if (it.answer === 'confirm') { it.state = 'checks'; o.save() }
    }
    if (it.answer !== 'confirm') return settle('pr') // 합치기는 「확정」에만
    await mergeWhenGreen(io, it, sameTip, o.alive, settle)
  } catch (e) {
    if (!o.alive()) return
    settle('stopped', e instanceof Stop ? e.message : t(`앱 오류: ${lineOf(e)}`, `App error: ${lineOf(e)}`))
  }
}

/** 기다리는 한도가 지난 뒤 멈추기 전에 더 확인하는 바퀴 수 (20초마다면 1분) */
const LAST_LOOKS = 3

async function mergeWhenGreen(io: ConfirmIO, it: ConfirmCard, sameTip: () => Promise<void>, alive: () => boolean, settle: (state: 'merged') => void): Promise<void> {
  const pr = it.pr!, args = ['--repo', it.repo.slug], since = Date.parse(pr.at), until = Date.now() + io.waitMs
  // sent = 합치기를 보냈고 다시 보내지 않는다. asked = 한 번이라도 보냈다 (기한에 적는 까닭)
  // over = 한도가 지난 뒤에 더 돈 바퀴: 컴퓨터가 자다 깨 첫 확인이 끊기거나, 막 보낸 합치기가 GitHub에 아직 안 보일 수 있어 LAST_LOOKS 바퀴를 더 본다
  let blocked = 0, over = 0, sent = false, asked = false, failed: unknown
  const view = async () => PrView.parse(JSON.parse(await io.gh(['pr', 'view', String(pr.number), ...args, '--json', 'state,headRefOid,baseRefName,isDraft,mergeable,mergeStateStatus,statusCheckRollup,mergeCommit'])))
  // 합쳐짐: 카드의 기본 브랜치에, 카드의 커밋을 그대로 남기는 방식으로 합쳐졌을 때만 「확정함」이다. 아직 알 수 없으면 false
  const keptAsIs = async (v: z.infer<typeof PrView>): Promise<boolean> => {
    if (v.headRefOid !== it.head) throw new Stop(t('PR이 다른 커밋으로 합쳐짐', 'The pull request was merged with another commit'))
    if (v.baseRefName !== it.base) throw new Stop(t(`PR이 앱 밖에서 ${v.baseRefName}에 합쳐짐`, `The pull request was merged into ${v.baseRefName} outside the app`))
    if (!v.mergeCommit) return false
    const { parents } = Parents.parse(JSON.parse(await io.gh(['api', `repos/${it.repo.slug}/commits/${v.mergeCommit.oid}`])))
    if (!parents.some((p) => p.sha === it.head)) throw new Stop(t('PR이 앱 밖에서 다른 방식(squash · rebase)으로 합쳐짐', 'The pull request was merged another way (squash or rebase) outside the app'))
    return true
  }
  for (;; await new Promise<void>((r) => { setTimeout(r, io.pollMs).unref?.() })) {
    if (!alive()) return
    let v: z.infer<typeof PrView> | undefined
    try {
      v = await view()
      failed = undefined
      if (v.state === 'MERGED' && await keptAsIs(v)) return alive() ? settle('merged') : undefined
    } catch (e) { if (e instanceof Stop) throw e; if (noLogin(e)) throw ghStop(e); failed = e } // 잠깐 끊긴 것은 기한까지 다시 묻는다
    if (!alive()) return
    const young = Date.now() - since < io.settleMs
    if (v && v.state !== 'MERGED') {
      if (v.state !== 'OPEN') throw new Stop(t('PR이 합쳐지지 않고 닫힘', 'The pull request was closed without merging'))
      if (v.baseRefName !== it.base) throw new Stop(t(`PR이 받는 브랜치가 ${v.baseRefName}로 바뀜`, `The pull request now targets ${v.baseRefName}`))
      if (v.isDraft) throw new Stop(t('PR이 초안(draft)이라 합치지 않음', 'Not merged: the pull request is a draft'))
      await sameTip()
      // 막 올린 커밋이 PR에 보이기까지 잠깐 걸린다
      if (v.headRefOid !== it.head && !young) throw new Stop(t('카드를 연 뒤 PR에 새 커밋이 생김', 'The pull request got new commits after the card opened'))
      const checks = checksOf(v.statusCheckRollup ?? [])
      if (v.headRefOid === it.head) {
        if (checks === 'failed') throw new Stop(t('GitHub 검사가 실패해 합치지 않음', 'Not merged: a GitHub check failed'))
        if (v.mergeable === 'CONFLICTING') throw new Stop(t(`${it.base}과 부딪혀 합치지 않음`, `Not merged: it conflicts with ${it.base}`))
      }
      const green = v.headRefOid === it.head && !young && checks !== 'pending' && v.mergeable === 'MERGEABLE'
      if (green && v.mergeStateStatus === 'BLOCKED') {
        blocked ||= Date.now()
        if (Date.now() - blocked >= io.blockedMs) throw new Stop(t('저장소 규칙이 합치기를 막음 (승인 검토나 필요한 검사)', 'Not merged: a repository rule blocks it (a required review or check)'))
      } else blocked = 0
      if (green && v.mergeStateStatus !== 'BLOCKED' && !sent) {
        sent = asked = true
        const err = await io.gh(['pr', 'merge', String(pr.number), ...args, '--merge', '--match-head-commit', it.head]).then(() => undefined, (e: unknown) => ({ e }))
        // 합쳐졌는지는 GitHub에 다시 물어 정한다 (응답만 끊겼을 수 있다)
        const after = await view().catch(() => undefined)
        // 요청도 실패했고 확인도 하지 못했다(잠깐 끊김): 갔는지 알 수 없으니 다음 바퀴에 다시 보낸다 (명세 131).
        // 다음 바퀴는 먼저 합쳐졌는지 · 새 커밋이 없는지를 다시 보고, 요청은 그 커밋일 때만 합친다(--match-head-commit)
        if (err && !after) sent = false
        else over = 0 // 보냈다: 보낸 뒤부터 다시 센다 (한 번뿐이다)
        if (err && after && after.state !== 'MERGED') throw new Stop(noLogin(err.e) ? LOGIN() : t(`GitHub이 합치기를 거절함: ${lineOf(err.e)}`, `GitHub refused to merge: ${lineOf(err.e)}`))
        if (after?.state === 'MERGED' && await keptAsIs(after).catch((e: unknown) => { if (e instanceof Stop) throw e; return false })) return settle('merged')
      }
    }
    if (Date.now() >= until && ++over > LAST_LOOKS) throw new Stop(failed ? t(`${CONFIRM_WAIT_MIN}분 동안 GitHub에 묻지 못해 합치지 않음`, `Not merged: GitHub did not answer within ${CONFIRM_WAIT_MIN} minutes`)
      : asked ? t(`합치기를 보냈지만 ${CONFIRM_WAIT_MIN}분 안에 끝나지 않음. PR에서 확인하세요`, `The merge was requested but not finished within ${CONFIRM_WAIT_MIN} minutes. Look at the pull request`)
        : t(`${CONFIRM_WAIT_MIN}분 안에 검사가 끝나지 않아 합치지 않음`, `Not merged: the checks did not finish within ${CONFIRM_WAIT_MIN} minutes`))
  }
}
