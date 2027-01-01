/**
 * 격리 안의 앱 고치기 대화에 main과 꾸러미를 넣어 준다 (명세 58 PR 4). 격리 안에서는 `pnpm install`이 돌지 않는다(12/22 시험: pnpm 저장소의 잠금을 열지 못한다).
 * 앱은 격리 밖에서 돌므로, 에이전트가 고친 것을 읽지 않는다: 앱 저장소의 main에 있는 잠금 파일 · 꾸러미 목록만 따로 만든 폴더에 꺼내 깔고, 다 된 node_modules만 옮긴다.
 * 새 의존성은 깔지 않는다: 사용자가 정할 일이다.
 */
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { mergeMain, type Merged } from './appSyncMerge.js'
import { isInside } from './fsutil.js'
import { git, GIT_TIMEOUT } from './git.js'
import { moveIn } from './gitBox.js'

const exec = promisify(execFile)
/** 깔 때 읽는 파일: 잠금 파일 · 꾸러미 목록 · pnpm 설정 */
const MANIFEST = /^(?:pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|package\.json|(?:apps|packages)\/[\w-]+\/package\.json)$/
const STAMP = '.rw-installed'

type Install = (stage: string) => Promise<unknown>
const pnpmInstall: Install = (stage) => exec('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts', '--package-import-method=clone-or-copy'], { cwd: stage, timeout: 5 * 60_000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, CI: '1', NO_COLOR: '1' } })

export interface Synced {
  /** 이 대화의 브랜치가 갈라져 나온 main의 커밋 */
  base: string
  installed: boolean
  /** 꾸러미 목록이 main과 다른 파일: 앱이 깔지 않은 것이 있다 */
  changed: string[]
  /** main을 브랜치에 병합한 결과 (appSyncMerge.ts) */
  merge: Merged
}

/** clone의 origin/main을 앱 저장소의 것으로 맞춰 브랜치에 병합하고(12/26), 브랜치가 갈라진 main 커밋의 꾸러미를 깐다. 앱 저장소의 main은 부르는 쪽이 받아 둔다. landed = 합쳐진 앞 PR의 끝 커밋, branch = GitHub에서도 받을 이 대화의 브랜치 (mergeMain) */
export async function syncClone(root: string, dir: string, install: Install = pnpmInstall, landed?: string, branch?: string): Promise<Synced> {
  await git(dir, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', root, '+refs/remotes/origin/main:refs/remotes/origin/main'], { timeout: GIT_TIMEOUT.clone })
  const merge = await mergeMain(root, dir, landed, branch)
  // 충돌로 병합이 열려 있으면 HEAD는 옛것이지만 폴더에는 main이 들어와 있다: 병합하는 커밋까지 품은 것으로 보고 견준다
  const open = (await git(dir, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).catch(() => '')).trim()
  const base = (await git(dir, ['merge-base', 'refs/remotes/origin/main', 'HEAD', ...(open ? [open] : [])])).trim()
  // clone의 git은 에이전트가 고칠 수 있다: 앱 저장소의 main에 있는 커밋인지 앱 저장소에서 확인한다
  if (!/^[0-9a-f]{40,64}$/.test(base)) throw new Error('no common commit with main')
  await git(root, ['merge-base', '--is-ancestor', base, 'refs/remotes/origin/main'])
  const files = (await git(root, ['ls-tree', '-r', '--name-only', '-z', base])).split('\0').filter((f) => MANIFEST.test(f))
  const text = new Map<string, string>()
  for (const f of files) text.set(f, await git(root, ['cat-file', 'blob', `${base}:${f}`]))
  // 충돌한 파일은 git diff가 두 번 적는다
  const changed = files.length ? [...new Set((await git(dir, ['diff', '--name-only', '--no-ext-diff', '-z', base, '--', ...files])).split('\0').filter(Boolean))] : []
  const lock = text.has('pnpm-lock.yaml') ? (await git(root, ['rev-parse', `${base}:pnpm-lock.yaml`])).trim() : ''
  if (!lock || !text.has('package.json') || installedLock(dir) === lock) return { base, installed: false, changed, merge }
  const stage = path.join(path.dirname(dir), `.install-${path.basename(dir)}-${randomBytes(4).toString('hex')}`)
  try {
    for (const [f, t] of text) { fs.mkdirSync(path.join(stage, path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(stage, f), `${t}\n`) }
    await install(stage)
    fs.writeFileSync(path.join(stage, 'node_modules', STAMP), lock)
    const places = files.filter((f) => path.basename(f) === 'package.json').map((f) => path.dirname(f)).filter((d) => fs.existsSync(path.join(stage, d, 'node_modules')))
    // 뿌리의 것(표시가 든 곳)을 맨 뒤에: 중간에 멈추면 다음에 다시 깐다
    for (const d of places.sort((a, b) => b.length - a.length)) {
      const at = path.join(dir, d)
      // 링크로 바꿔 놓은 폴더면 작업 폴더 밖에 쓰게 된다
      if (!fs.existsSync(at) || !isInside(fs.realpathSync(dir), fs.realpathSync(at))) continue
      const to = path.join(at, 'node_modules')
      if (fs.lstatSync(to, { throwIfNoEntry: false })) await moveIn(dir, stage, to, path.join(stage, d, 'old_modules'))
      await moveIn(dir, stage, path.join(stage, d, 'node_modules'), to)
    }
  } finally { fs.rmSync(stage, { recursive: true, force: true }) }
  return { base, installed: true, changed, merge }
}

function installedLock(dir: string): string {
  try { return fs.readFileSync(path.join(dir, 'node_modules', STAMP), 'utf8').trim() } catch { return '' }
}
