import fs from 'node:fs'
import path from 'node:path'
import { git, GIT_TIMEOUT } from './git.js'

/** Read-only commands shared by the home API (gitsync.ts) and the agent summary (localSyncState). */
export const syncCommands = {
  top: ['rev-parse', '--show-toplevel'],
  branch: ['rev-parse', '--abbrev-ref', 'HEAD'],
  upstream: ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}'],
  counts: ['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'],
  status: ['status', '--porcelain=v1', '-z', '--untracked-files=no'],
  // Disable rename detection so both the old and new paths are checked.
  incoming: ['diff', '--name-only', '--no-renames', '-z', 'HEAD', '@{upstream}'],
  added: ['diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', 'HEAD', '@{upstream}'],
  untracked: ['ls-files', '--others', '--exclude-standard', '-z'],
} satisfies Record<string, string[]>

const paths = (raw: string) => raw.split('\0').filter(Boolean)

/** -z porcelain has an extra source path for renames/copies, not another dirty entry. */
export function workingChanges(raw: string): { dirty: number; paths: Set<string> } {
  const entries = paths(raw)
  const changed = new Set<string>()
  let dirty = 0
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!
    dirty++
    changed.add(entry.slice(3))
    if (/[RC]/.test(entry.slice(0, 2))) changed.add(entries[++i]!)
  }
  return { dirty, paths: changed }
}

/** 커밋 안 한 글이 받을 커밋에 이미 있는 파일: 지금 글의 모드와 blob */
export interface ReceivedFile { path: string; mode: string; blob: string }

/**
 * 커밋 안 한 변경 수와, 그 변경이 받을 커밋과 겹치는 파일. 읽기만 한다.
 * 겹쳐도 지금 글이 받을 커밋 가운데 하나의 그 파일과 같으면 conflicts가 아니라 received다 (1/2 사용자 결정): 글이 GitHub 이력에 있어 받아도 잃지 않는다.
 * 이 컴퓨터에도 새 커밋이 있으면(ahead) 그대로 겹침이다: received를 받는 길은 빨리 감기뿐이고, 「합치기」는 그 파일이 있으면 멈춘다
 */
export async function syncChanges(root: string, run: (args: string[]) => Promise<string>, { ahead, behind }: { ahead: number; behind: number }) {
  const status = await run(syncCommands.status)
  const local = workingChanges(status)
  if (!behind) return { dirty: local.dirty, conflicts: [], conflictCount: 0, received: [], up: '' }
  // 견준 커밋을 함께 돌려준다: 그 사이 다른 fetch가 @{upstream}을 옮겨도 견주지 않은 커밋을 받지 않게
  const up = (await run(['rev-parse', '@{upstream}^{commit}'])).trim()
  const [incoming, added, untracked] = await Promise.all([run(syncCommands.incoming), run(syncCommands.added), run(syncCommands.untracked)])
  const remotePaths = new Set(paths(incoming))
  const addedPaths = new Set(paths(added))
  const fresh = paths(untracked).filter((p) => addedPaths.has(p))
  const overlap = [...new Set([...[...local.paths].filter((p) => remotePaths.has(p)), ...fresh])].sort()
  // 지운 것 · 이름 바꾼 것 · 일부만 스테이징한 것은 글 하나로 견줄 수 없어 겹침으로 둔다
  const whole = new Set([...paths(status).filter((e) => /^( M|M |A ) /.test(e)).map((e) => e.slice(3)), ...fresh.filter((p) => !local.paths.has(p))])
  const received = ahead ? [] : await receivedFiles(root, run, up, overlap.filter((p) => whole.has(p))).catch(() => [])
  const safe = new Set(received.map((f) => f.path))
  const conflicts = overlap.filter((p) => !safe.has(p))
  return { dirty: local.dirty, conflicts: conflicts.slice(0, 20), conflictCount: conflicts.length, received, up }
}

/**
 * 이 파일들 가운데 지금 글이 받을 커밋(HEAD..up) 하나의 그 파일과 바이트까지 같은 것.
 * 최신 글하고만 견주지 않는다: 백업해 올린 글을 GitHub에서 더 고쳤으면 중간 커밋과만 같다.
 * 줄 끝 변환 · 필터를 거쳐야 같은 글은 세지 않고(필터가 지우는 내용이 이 컴퓨터에만 있을 수 있다), GitHub가 나중에 지운 파일도 세지 않는다
 */
async function receivedFiles(root: string, run: (args: string[]) => Promise<string>, up: string, files: string[]): Promise<ReceivedFile[]> {
  const mine = files.flatMap((p) => {
    const st = fs.lstatSync(path.join(root, p), { throwIfNoEntry: false })
    return st?.isFile() ? [{ path: p, mode: st.mode & 0o100 ? '100755' : '100644' }] : []
  })
  if (!mine.length) return []
  const names = mine.map((f) => f.path)
  const [hashes, filtered, tip, log] = await Promise.all([
    run(['hash-object', '--no-filters', '--', ...names]),
    // git은 필터를 거친 글로 고쳤는지 본다: 그 글도 같아야 받을 수 있다
    run(['hash-object', '--', ...names]),
    run(['ls-tree', '-r', '-z', '--full-tree', up, '--', ...names]),
    // 합치기 커밋에서만 생긴 글(-m)과 합치며 버린 쪽의 글(--full-history)도 본다
    run(['log', '-m', '--full-history', '--format=', '--raw', '--no-abbrev', '--no-renames', '-z', `HEAD..${up}`, '--', ...names.map((p) => `:(top,literal)${p}`)]),
  ])
  const blobs = hashes.split('\n')
  const asGit = filtered.split('\n')
  const kept = new Set(paths(tip).filter((l) => l.startsWith('100')).map((l) => l.slice(l.indexOf('\t') + 1)))
  const seen = new Set<string>()
  const raw = log.split('\0')
  raw.forEach((entry, i) => {
    const m = /^\n*:\d+ (\d+) [0-9a-f]+ ([0-9a-f]+) [A-Z]/.exec(entry)
    if (m) seen.add(`${m[1]} ${m[2]} ${raw[i + 1]}`)
  })
  return mine.map((f, i) => ({ ...f, blob: blobs[i] ?? '' })).filter((f, i) => f.blob === asGit[i] && kept.has(f.path) && seen.has(`${f.mode} ${f.blob} ${f.path}`))
}

export interface LocalSyncState { ahead: number; behind: number; conflicts: string[]; conflictCount: number; fetchedAt: Date | null }

/**
 * 지난 결과와 그때 본 git 파일들의 시각. 결과는 HEAD · 브랜치 · 받아 둔 원격 ref · FETCH_HEAD · 설정으로만 정해질 때
 * (뒤처지지 않을 때)만 둔다. 뒤처지면 겹치는 파일이 작업 폴더 변경에 따라 달라지므로 매번 다시 잰다.
 */
const cache = new Map<string, { files: string[]; stamp: string; state: LocalSyncState }>()
const stampOf = (files: string[]) => files.map((f) => { try { return String(fs.statSync(f).mtimeMs) } catch { return '-' } }).join(',')

/** No fetch: consult the last received refs. Not a repository root or any git failure -> skip. */
export async function localSyncState(root: string): Promise<LocalSyncState | null> {
  const hit = cache.get(root)
  if (hit && stampOf(hit.files) === hit.stamp) return hit.state
  const run = (args: string[]) => git(root, args, { timeout: GIT_TIMEOUT.read, maxBuffer: 16 * 1024 * 1024 })
  try {
    const [top, gitDir, common, fetchHead] = (await run(['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-dir', '--git-common-dir', '--git-path', 'FETCH_HEAD'])).split('\n')
    if (!top || !gitDir || !common || !fetchHead || fs.realpathSync.native(top) !== fs.realpathSync.native(root)) return null
    const branch = await run(['rev-parse', '--symbolic-full-name', 'HEAD'])
    const upstream = await run(['rev-parse', '--symbolic-full-name', '@{upstream}'])
    // 시각을 재기 전에 파일 목록을 정해 둔다: git이 도는 사이에 바뀌면 다음에 다시 잰다. ref는 낱 파일 · packed-refs · reftable 어디에 있어도 잡는다
    const files = [path.join(gitDir, 'HEAD'), fetchHead, path.join(common, 'config'), path.join(common, 'packed-refs'), path.join(common, 'reftable', 'tables.list'),
      path.join(common, ...branch.split('/')), path.join(common, ...upstream.split('/'))]
    const stamp = stampOf(files)
    const [ahead, behind] = (await run(syncCommands.counts)).split(/\s+/).map(Number) as [number, number]
    let state: LocalSyncState
    if (!ahead && !behind) state = { ahead, behind, conflicts: [], conflictCount: 0, fetchedAt: null }
    else {
      const { conflicts, conflictCount } = behind > 0 ? await syncChanges(root, run, { ahead, behind }) : { conflicts: [], conflictCount: 0 }
      let fetchedAt: Date | null = null
      try { fetchedAt = fs.statSync(fetchHead).mtime } catch { /* no FETCH_HEAD yet */ }
      state = { ahead, behind, conflicts, conflictCount, fetchedAt }
    }
    if (behind > 0) cache.delete(root)
    else cache.set(root, { files, stamp, state })
    return state
  } catch { return null }
}
