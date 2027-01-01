/**
 * 앱 고치기 대화의 작업 폴더를 앱 저장소에서 떼어 낸 clone으로 만든다 (12/22 명세 58 PR 3).
 * 전에는 앱 저장소의 worktree였다: `.git`을 함께 써서, 한 대화의 명령이 다른 대화의 브랜치와 도는 앱의 main까지 바꿀 수 있었다.
 * - 객체는 따로 복사한다. 하드 링크 · alternates(`clone --local` · `--shared`)는 쓰지 않는다: 하드 링크는 같은 파일이라 clone 안에서 쓰면 앱 저장소의 객체가 망가진다(12/22 시험).
 * - origin은 앱 저장소의 origin(GitHub)이다. 올리기 · PR은 전처럼 서버가 이 폴더에서 한다.
 * - clone을 지우면 그 안의 커밋도 사라진다. 그래서 다른 곳에 없는 커밋은 지우기 전에 앱 저장소의 브랜치로 옮긴다(handOver).
 */
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { git, GIT_TIMEOUT, sendBoxed } from './git.js'

/** 되돌리기 전의 모습을 남기는 ref (appWorktree.ts의 worktreeRestore) */
export const REWOUND = 'refs/rewound'
/**
 * 폴더를 만들 때 GitHub의 그 브랜치에 이미 있던 끝 커밋 (1/2). 이어받은 것을 에이전트가 없앴거나 끝난 PR의 브랜치가 남아 있을 때, app_sync가 그 커밋을 남이 새로 올린 것으로 보고 되살리지 않게 한다.
 * refs/pushed에 적지 않는다: 그러면 되돌린 뒤의 올리기(rewoundLease)가 남의 커밋을 덮을 수 있다
 */
export const START = 'refs/start'

/** 이 폴더가 제 `.git` 폴더를 가진 clone인가 (12/22 전에 만든 worktree는 `.git`이 파일이다) */
export function isClone(dir: string): boolean {
  try { return fs.lstatSync(path.join(dir, '.git')).isDirectory() } catch { return false }
}

/** 앱 저장소의 설정 가운데 커밋 · 주고받기에 쓰는 것만 옮긴다 (worktree일 때는 저절로 함께 썼다) */
const CARRIED = /^(user|credential|http|url|gpg|commit)\.|^core\.(sshcommand|autocrlf)$|^remote\.origin\.(pushurl|gh-resolved)$/i

/**
 * root의 origin/main에서 branch를 연 clone을 dir에 만든다. 다 만든 뒤에 제 이름으로 옮겨, 멈춰도 반쯤 된 폴더가 남지 않는다.
 * from = GitHub에 이미 있는 브랜치에서 시작한다 (이어받기, 명세 133 PR 4): 앱 저장소가 받아 둔 옛 것이 아니라 지금 것을 받는다. 없으면 main에서 시작하고, 같은 이름의 브랜치가 GitHub에 있으면 그 끝만 적어 둔다 (START)
 */
export async function makeClone(root: string, dir: string, branch: string, from?: string): Promise<void> {
  const own = (await git(root, ['remote', 'get-url', 'origin'], { timeout: GIT_TIMEOUT.read })).trim()
  const url = /^\.\.?\//.test(own) ? path.resolve(root, own) : own // 상대 경로는 앱 저장소에서 본 것이다
  const tmp = path.join(path.dirname(dir), `.clone-${path.basename(dir)}-${randomBytes(4).toString('hex')}`)
  try {
    fs.mkdirSync(tmp, { recursive: true })
    await git(tmp, ['init', '--quiet', '--template='])
    await git(tmp, ['remote', 'add', 'origin', url])
    const settings = await git(root, ['config', '--local', '--list', '-z'], { timeout: GIT_TIMEOUT.read })
    for (const one of settings.split('\0').filter(Boolean)) {
      const at = one.indexOf('\n'), key = at < 0 ? one : one.slice(0, at)
      if (CARRIED.test(key)) await git(tmp, ['config', '--local', '--add', key, at < 0 ? 'true' : one.slice(at + 1)])
    }
    // 격리 안의 명령은 .git/config에 쓰지 못한다 (명세 58): 브랜치를 열 때 따라갈 브랜치를 적지 않게 한다. 적으려다 실패하면 옮겨 가던 git이 반쯤 멈춘다
    await git(tmp, ['config', '--local', 'branch.autoSetupMerge', 'false'])
    // main만 받는다: 앱 저장소의 다른 브랜치 · 다른 대화의 커밋은 딸려 오지 않는다
    await git(tmp, ['fetch', '--quiet', '--no-tags', '--update-shallow', root, '+refs/remotes/origin/main:refs/remotes/origin/main'], { timeout: GIT_TIMEOUT.clone })
    if (from) await git(tmp, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${from}:refs/remotes/origin/${from}`], { timeout: GIT_TIMEOUT.clone })
    if (from) await git(tmp, ['update-ref', `${START}/${branch}`, `refs/remotes/origin/${from}`])
    // 물어보지 못하면 폴더를 만들지 않고 던진다: 부르는 곳(prepare · openTaken)이 바로 앞에서 이미 GitHub의 main을 받아야 지나오므로 막히는 경우가 늘지 않고, 모르는 채 만들면 app_sync가 옛 커밋을 되살릴 수 있다
    else if (await git(tmp, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`])) await git(tmp, ['fetch', '--quiet', '--no-tags', '--refmap=', 'origin', `+refs/heads/${branch}:${START}/${branch}`], { timeout: GIT_TIMEOUT.clone })
    await git(tmp, ['checkout', '--quiet', '-B', branch, `refs/remotes/origin/${from ?? 'main'}`])
    // 지우다 멈춰 .git 없이 남은 것은 지우지 않고 비켜 둔다
    if (fs.existsSync(dir)) fs.renameSync(dir, path.join(path.dirname(dir), `.left-${path.basename(dir)}-${randomBytes(4).toString('hex')}`))
    fs.renameSync(tmp, dir)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

/** 지우면 잃는 커밋 하나와, 앱 저장소에서 가질 이름 */
interface Left { sha: string; to: string }

/**
 * clone을 지우면 잃는 커밋: 브랜치 · 태그 · stash(쌓인 것 모두) · 되돌리기 전의 모습(refs/rewound) · 브랜치 밖의 HEAD 가운데 origin/main에도 except에도 없는 것.
 * origin의 다른 브랜치에 있는 것은 믿지 않는다: GitHub에서 지워졌어도 여기에는 받은 때의 ref가 남는다
 */
export async function leftIn(dir: string, branch: string, except: string[] = []): Promise<Left[]> {
  const flat = (name: string) => name.replace(/\//g, '-') // `a`와 `a/b`는 브랜치 이름으로 함께 있을 수 없다
  const lines = async (...a: string[]) => (await git(dir, a)).split('\n').filter(Boolean)
  // 주석 달린 태그는 태그가 가리키는 커밋으로 (태그 객체는 브랜치로 받을 수 없다). 커밋이 아닌 것을 가리키면 뺀다
  const all: Left[] = (await lines('for-each-ref', '--format=%(objecttype) %(objectname) %(*objecttype) %(*objectname) %(refname)', 'refs/heads', 'refs/tags', REWOUND)).flatMap((l) => {
    const [type = '', own = '', inner = '', peeled = '', ref = ''] = l.split(' ')
    const sha = type === 'commit' ? own : inner === 'commit' ? peeled : ''
    if (!sha) return []
    if (ref.startsWith(`${REWOUND}/`)) return { sha, to: `${REWOUND}/${branch}/${ref.slice(REWOUND.length + 1)}` }
    if (ref.startsWith('refs/tags/')) return { sha, to: `refs/heads/${branch}--tag-${flat(ref.slice('refs/tags/'.length))}` }
    const name = ref.slice('refs/heads/'.length)
    return { sha, to: `refs/heads/${name === branch ? branch : `${branch}--${flat(name)}`}` }
  })
  if ((await lines('for-each-ref', '--format=%(refname)', 'refs/stash')).length) for (const sha of await lines('rev-list', '-g', 'refs/stash')) all.push({ sha, to: `refs/heads/${branch}--stash-${sha.slice(0, 8)}` })
  // 브랜치 밖이면(rebase 도중 등) HEAD에만 있는 커밋
  if (!(await git(dir, ['symbolic-ref', '-q', 'HEAD']).catch(() => ''))) { const [sha] = await lines('rev-parse', 'HEAD'); if (sha) all.push({ sha, to: `refs/heads/${branch}--detached-${sha.slice(0, 8)}` }) }
  // origin을 뺀 폴더면 견줄 main이 없다: 모두 옮긴다
  const main = await lines('for-each-ref', '--format=%(refname)', 'refs/remotes/origin/main')
  const out: Left[] = [], names = new Set<string>()
  for (const one of all) {
    if ((await git(dir, ['rev-list', '--count', one.sha, '--not', ...main, ...except])).trim() === '0') continue
    const to = names.has(one.to) ? `${one.to}-${one.sha.slice(0, 8)}` : one.to
    names.add(to)
    out.push({ sha: one.sha, to })
  }
  return out
}

/**
 * 지우기 전에: 잃을 커밋을 앱 저장소로 옮긴다 (대화의 브랜치는 제 이름으로, 나머지는 `<브랜치>--<이름>`, 되돌리기 전의 모습은 refs/rewound/<브랜치>/…).
 * 앱 저장소에 같은 이름의 다른 커밋이 있으면 덮지 않고 이름 뒤에 커밋을 붙인다. 옮기지 못하면 던진다 (부르는 쪽은 지우지 않는다)
 */
export async function handOver(root: string, dir: string, branch: string, except: string[] = []): Promise<void> {
  const specs: string[] = []
  for (const { sha, to } of await leftIn(dir, branch, except)) {
    const there = await git(root, ['rev-parse', '--verify', '-q', to]).catch(() => '')
    if (there === sha) continue
    const ahead = !there || await git(dir, ['merge-base', '--is-ancestor', there, sha]).then(() => true, () => false)
    specs.push(`${sha}:${ahead ? to : `${to}-${sha.slice(0, 8)}`}`)
  }
  if (specs.length) await git(root, ['-c', 'protocol.version=2', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', ...sendBoxed(dir), dir, ...specs], { timeout: GIT_TIMEOUT.clone })
}

/** clone을 지운다: 먼저 이름을 바꿔, 지우다 멈춰도 반쯤 된 폴더가 대화의 자리에 남지 않는다 */
export function dropClone(dir: string): void {
  const gone = path.join(path.dirname(dir), `.gone-${path.basename(dir)}-${randomBytes(4).toString('hex')}`)
  fs.renameSync(dir, gone)
  // 쓰기를 막은 폴더가 들어 있으면 다 지우지 못한다: 커밋은 이미 옮겼으니 넘어가고, 다음에 sweepHalves가 다시 해 본다
  try { fs.rmSync(gone, { recursive: true, force: true }) } catch (e) { console.warn(`작업 폴더를 다 지우지 못함: ${gone}`, String(e)) }
}

/** 만들거나 지우다 멈춘 우리 임시 폴더(.clone-… · .gone-… · appInstall.ts의 .install-…)를 치운다. 지금 만드는 것과 겹치지 않게 하루 지난 것만 */
export function sweepHalves(base: string, now = Date.now()): void {
  for (const n of fs.readdirSync(base)) {
    if (!/^\.(clone|gone|install)-.+-[0-9a-f]{8}$/.test(n)) continue
    const p = path.join(base, n)
    try { if (now - fs.lstatSync(p).mtimeMs > 86_400_000) fs.rmSync(p, { recursive: true, force: true }) } catch { /* 하나를 못 지워도 새 작업 폴더 만들기를 막지 않는다 */ }
  }
}
