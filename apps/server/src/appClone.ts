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
import { git, GIT_TIMEOUT } from './git.js'

/** 되돌리기 전의 모습을 남기는 ref (appWorktree.ts의 worktreeRestore) */
export const REWOUND = 'refs/rewound'

/** 이 폴더가 제 `.git` 폴더를 가진 clone인가 (12/22 전에 만든 worktree는 `.git`이 파일이다) */
export function isClone(dir: string): boolean {
  try { return fs.lstatSync(path.join(dir, '.git')).isDirectory() } catch { return false }
}

/** 앱 저장소의 설정 가운데 커밋 · 주고받기에 쓰는 것만 옮긴다 (worktree일 때는 저절로 함께 썼다) */
const CARRIED = /^(user|credential|http|url|gpg|commit)\.|^core\.(sshcommand|autocrlf)$|^remote\.origin\.pushurl$/i

/** root의 origin/main에서 branch를 연 clone을 dir에 만든다. 다 만든 뒤에 제 이름으로 옮겨, 멈춰도 반쯤 된 폴더가 남지 않는다 */
export async function makeClone(root: string, dir: string, branch: string): Promise<void> {
  const url = (await git(root, ['remote', 'get-url', 'origin'], { timeout: GIT_TIMEOUT.read })).trim()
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
    // main만 받는다: 앱 저장소의 다른 브랜치 · 다른 대화의 커밋은 딸려 오지 않는다
    await git(tmp, ['fetch', '--quiet', '--no-tags', '--update-shallow', root, '+refs/remotes/origin/main:refs/remotes/origin/main'], { timeout: GIT_TIMEOUT.clone })
    await git(tmp, ['checkout', '--quiet', '-B', branch, 'origin/main'])
    fs.renameSync(tmp, dir)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

/** clone의 브랜치 · stash 가운데 GitHub에서 받은 ref에도 except에도 없는 커밋을 가진 것 (지우면 잃는 것) */
export async function onlyHere(dir: string, except: string[] = []): Promise<string[]> {
  const refs = (await git(dir, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/stash'])).split('\n').filter(Boolean)
  const out: string[] = []
  for (const ref of refs) if ((await git(dir, ['rev-list', '--count', ref, '--not', '--remotes=origin', ...except])).trim() !== '0') out.push(ref)
  return out
}

/** 지우기 전에: 다른 곳에 없는 커밋을 앱 저장소의 브랜치로 옮긴다 (대화의 브랜치는 제 이름으로, 나머지는 `<브랜치>--<이름>`). 옮기지 못하면 던진다 (부르는 쪽은 지우지 않는다) */
export async function handOver(root: string, dir: string, branch: string): Promise<void> {
  const specs = (await onlyHere(dir)).map((ref) => {
    const name = ref.replace(/^refs\/(heads\/)?/, '')
    return `+${ref}:refs/heads/${name === branch ? branch : `${branch}--${name.replace(/\//g, '-')}`}`
  })
  if (specs.length) await git(root, ['fetch', '--quiet', '--no-tags', dir, ...specs], { timeout: GIT_TIMEOUT.clone })
}
