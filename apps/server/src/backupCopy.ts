// 백업 사본(설정 폴더의 개인 저장소 사본)과 그 기준(지난번 맞춘 상태)을 다루는 git. 무엇을 맞출지는 backup.ts가 정한다
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { readServerConfig, SERVER_FILE } from './deviceServer.js'
import { git as gitAt, gitBuffer, GIT_TIMEOUT } from './git.js'

/** 지난번 맞춘 상태 */
export const SYNCED = 'refs/rw/synced'
const git = (dir: string, args: string[], o: { input?: string; env?: Record<string, string> } = {}) => gitAt(dir, args, { timeout: GIT_TIMEOUT.backup, ...o })
const read = (file: string) => { try { return fs.readFileSync(file) } catch { return null } }

/** 이 사본에 든 git 이력의 크기 (바이트). GitHub의 저장소 크기와 거의 같다 */
export async function repoBytes(dir: string): Promise<number> {
  const out = await git(dir, ['count-objects', '-v']).catch(() => '')
  return [...out.matchAll(/^size(?:-pack)?: (\d+)$/gm)].reduce((n, m) => n + Number(m[1]), 0) * 1024
}

/** git 한 번의 시간 한도(2분)보다 훨씬 오래된 잠금은 앱이 꺼지며 남긴 것이다 */
const STALE_LOCK_MS = 10 * 60_000
function dropStaleLock(dir: string): void {
  const lock = path.join(dir, '.git', 'index.lock')
  try { if (Date.now() - fs.statSync(lock).mtimeMs > STALE_LOCK_MS) fs.rmSync(lock) } catch { /* 잠금이 없다 */ }
}

/**
 * 사본을 GitHub의 최신으로 놓는다. 지난 맞추기가 복사 도중에 끊겨 남은 파일은 버린다: 사본의 파일은 맞출 때마다 원본에서 다시 옮긴다.
 * 앱이 사본에 바로 쓰는 server.yaml만은 원본이 없어, 아직 GitHub에 없는 것이면 남긴다 (다른 컴퓨터가 더 늦게 정했으면 그것을 따른다)
 */
export async function resetCopy(dir: string, remoteRef: string): Promise<void> {
  dropStaleLock(dir)
  const file = path.join(dir, SERVER_FILE)
  const known = await git(dir, ['merge-base', 'HEAD', remoteRef])
    .then((base) => gitBuffer(dir, ['cat-file', 'blob', `${base}:${SERVER_FILE}`])).catch(() => null)
  const mine = read(file)
  const mineAt = readServerConfig([dir])?.at ?? ''
  await git(dir, ['checkout', '--quiet', '--force', '-B', 'main', remoteRef])
  if (!mine || known?.equals(mine) || (readServerConfig([dir])?.at ?? '') > mineAt) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, mine)
}

/**
 * 기준을 옮긴다: 이번에 맞춘 경로(paths)만 지금 커밋의 것으로 바꾸고, 맞추지 않은 경로는 전의 기준을 둔다.
 * 맞추지 않은 것까지 옮기면, 빠져 있던 폴더가 옛 내용으로 돌아왔을 때 그 옛 내용을 「여기서 고친 것」으로 보고 다른 컴퓨터의 글을 덮는다
 */
export async function moveBase(dir: string, baseRef: string | null, paths: string[]): Promise<void> {
  const rows = async (ref: string, ...only: string[]) => (await git(dir, ['ls-tree', '-r', '-z', ref, ...only])).split('\0').filter(Boolean)
  const done = (row: string) => { const f = row.slice(row.indexOf('\t') + 1); return paths.some((p) => f === p || f.startsWith(`${p}/`)) }
  const next = [...(baseRef ? (await rows(baseRef)).filter((r) => !done(r)) : []), ...(paths.length ? await rows('HEAD', '--', ...paths) : [])]
  const index = path.join(dir, '.git', `rw-base-${randomBytes(4).toString('hex')}`)
  try {
    const env = { GIT_INDEX_FILE: index }
    if (next.length) await git(dir, ['update-index', '-z', '--index-info'], { env, input: next.join('\0') + '\0' })
    const tree = await git(dir, ['write-tree'], { env })
    await git(dir, ['update-ref', SYNCED, await git(dir, ['-c', 'user.name=research-workspace', '-c', 'user.email=research-workspace@localhost', 'commit-tree', tree, '-m', 'Synced state'])])
  } finally { fs.rmSync(index, { force: true }) }
}
