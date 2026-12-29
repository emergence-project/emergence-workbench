// 한 요청이 쓴 내용만 그대로 커밋한다 (에이전트 저장 · 받은 제안, agentCommit.ts).
// 작업 트리의 파일을 add하면 커밋이 저장소 줄(repoLock.ts)을 기다리는 사이 사람이 쓴 문단까지 에이전트 것으로 들어간다.
// 그래서 쓴 순간의 내용(writeLog.ts)만 임시 작업 폴더에 놓고, git에게 그 폴더를 작업 트리로 주어 그 파일만 커밋하게 한다(commit --only).
// 줄 끝 변환 · 필터, 스테이징해 둔 다른 파일, index 잠금, HEAD가 그사이 옮겨졌는지는 git이 늘 하던 대로 맡는다. 진짜 작업 트리는 건드리지 않는다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git, gitRun } from './git.js'
import { locate } from './pathsync.js'
import { sameSnap, type FileSnap, type FileWrite } from './writeLog.js'

type Own = FileWrite & { rel: string }

/** 이 저장소(top)의 파일만, 저장소 기준 경로와 함께. 저장소 밖 · 하위 저장소 · 링크를 타고 나간 것은 뺀다 */
async function inRepo(top: string, writes: FileWrite[]): Promise<Own[]> {
  const real = fs.realpathSync.native(top)
  const dirs = new Map<string, string | null>()
  const out: Own[] = []
  for (const w of writes) {
    // 옮기거나 지워 폴더가 없어졌으면 남아 있는 윗폴더에서 본다
    let dir = path.dirname(w.file)
    while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir)
    let at = dirs.get(dir)
    if (at === undefined) {
      try { const l = await locate(dir); at = fs.realpathSync.native(l.top) === real ? l.rel : null } catch { at = null }
      dirs.set(dir, at)
    }
    if (at !== null) out.push({ ...w, rel: path.posix.join(at, path.relative(dir, w.file).split(path.sep).join('/')) })
  }
  return out
}

let stamp = 0
function put(dir: string, rel: string, s: FileSnap): void {
  const file = path.join(dir, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (s.kind === 'link') { fs.symlinkSync(s.data.toString(), file); return }
  fs.writeFileSync(file, s.data, { mode: s.kind === 'exec' ? 0o755 : 0o644 })
  // 진짜 파일의 시각과도, 앞 커밋이 index에 적은 시각과도 겹치지 않게: 겹치면 git이 내용을 견주지 않고 그대로라고 볼 수 있다
  // (글자 수가 같은 고침을 1초 안에 잇달아 커밋하면 뒤의 것이 「바뀐 것 없음」이 되던 일, 12/29)
  stamp++
  fs.utimesSync(file, stamp, stamp)
}

const nul = (s: string) => s.split('\0').filter(Boolean)
/** 맥은 한글 이름을 풀어 쓴 글자로 주기도 한다. git의 이름과 견줄 때만 모은다 */
const key = (rel: string) => rel.normalize('NFC')

/** 이 저장소의 hook을 진짜 작업 폴더에서 돌린다: 임시 폴더에서 돌면 package.json 같은 파일을 찾지 못해 실패한다 */
async function hookWrappers(top: string, dir: string): Promise<Record<string, string>> {
  const hooks = path.resolve(top, await git(top, ['rev-parse', '--git-path', 'hooks']))
  fs.mkdirSync(dir)
  let names: string[] = []
  try { names = fs.readdirSync(hooks).filter((n) => !n.includes('.') && fs.statSync(path.join(hooks, n)).isFile()) } catch { /* hook 없음 */ }
  for (const n of names) {
    try { fs.accessSync(path.join(hooks, n), fs.constants.X_OK) } catch { continue }
    fs.writeFileSync(path.join(dir, n), `#!/bin/sh\ncd "$RW_HOOK_TOP" || exit 1\nunset GIT_WORK_TREE GIT_LITERAL_PATHSPECS\nexec "$RW_HOOK_DIR/${n}" "$@"\n`, { mode: 0o755 })
  }
  return { RW_HOOK_TOP: top, RW_HOOK_DIR: hooks }
}

/**
 * writes 가운데 커밋해도 되는 것만 커밋하고 짧은 해시와 경로를 돌려준다. 커밋할 것이 없으면 null. 저장소 줄(withRepoLock) 안에서 부른다.
 * 빼는 것: 쓰기 전 내용이 지금 HEAD와 다른 파일(사람이 커밋하지 않은 고침이 섞였거나 그사이 다른 커밋이 고쳤다), 사람이 스테이징해 둔 파일,
 * git이 무시하는 파일, 이 요청이 쓴 것이라고 할 수 없는 파일. 앞선 에이전트 저장이 줄에서 먼저 커밋되면 그 위의 저장도 HEAD와 같아져 이어서 커밋된다
 */
export async function commitExact(top: string, writes: FileWrite[], messageOf: (rels: string[]) => string, who: Record<string, string> = {}): Promise<{ commit: string; paths: string[]; message: string } | null> {
  const own = (await inRepo(top, writes)).filter((w) => w.unsure || w.move || !sameSnap(w.before, w.after))
  if (!own.length) return null
  // 하나도 무시하지 않으면 끝 값이 1이다
  const ignored = new Set(nul(await gitRun(['-C', top, 'check-ignore', '-z', '--stdin'], { input: own.map((w) => w.rel).join('\0') })
    .catch((e: { code?: unknown }) => { if (e.code === 1) return ''; throw e })).map(key))
  const seen = own.filter((w) => !ignored.has(key(w.rel)))
  if (!seen.length) return null

  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'rw-exact-'))
  try {
    const gitDir = await git(top, ['rev-parse', '--absolute-git-dir'])
    const born = await git(top, ['rev-parse', '--verify', '--quiet', 'HEAD']).then(() => true, () => false)
    const headIndex = { GIT_INDEX_FILE: path.join(tmp, 'index') }
    await git(top, ['read-tree', ...(born ? ['HEAD'] : ['--empty'])], { env: headIndex })
    /** dir을 작업 트리로 본 git (경로는 글자 그대로: 이름의 [ ] * 를 무늬로 읽지 않게) */
    const at = (dir: string, args: string[], env: Record<string, string> = {}, input?: string) =>
      gitRun(['-C', dir, '-c', 'core.fsmonitor=false', ...args], { input, env: { GIT_DIR: gitDir, GIT_WORK_TREE: dir, GIT_LITERAL_PATHSPECS: '1', ...env } })
    /** 그 내용이 HEAD와 다른 파일들. 줄 끝 변환 · 필터를 거쳐 견준다 */
    const unlikeHead = async (name: string, of: (w: Own) => FileSnap | null): Promise<Set<string>> => {
      const dir = path.join(tmp, name)
      fs.mkdirSync(dir)
      for (const w of seen) { const s = of(w); if (s) put(dir, w.rel, s) }
      return new Set(nul(await at(dir, ['status', '--porcelain', '-z', '--untracked-files=all', '--ignored', '--no-renames'], headIndex)).map((e) => key(e.slice(3))))
    }
    const mixed = await unlikeHead('before', (w) => w.before)
    for (const f of nul(await git(top, ['diff', '--cached', '--name-only', '--no-renames', '-z']))) mixed.add(key(f))
    const bad = (w: Own) => w.unsure || mixed.has(key(w.rel))
    const stuck = new Set(seen.filter(bad).flatMap((w) => w.move ?? []))
    const clean = seen.filter((w) => !bad(w) && !(w.move && stuck.has(w.move)))

    const dir = path.join(tmp, 'after')
    const changed = await unlikeHead('after', (w) => w.after)
    const mine = clean.filter((w) => changed.has(key(w.rel)))
    if (!mine.length) return null
    const paths = mine.map((w) => w.rel).sort()
    const message = messageOf(paths)
    const list = (ws: string[]) => ws.join('\0')
    // git commit은 모르는 새 파일을 받지 않으므로 새 파일만 먼저 올린다. 실패하면 도로 내린다
    const fresh = mine.filter((w) => !w.before).map((w) => w.rel)
    const from = ['--pathspec-from-file=-', '--pathspec-file-nul']
    const hooks = path.join(tmp, 'hooks')
    const hookEnv = await hookWrappers(top, hooks)
    try {
      if (fresh.length) await at(dir, ['add', '--force', ...from], {}, list(fresh))
      await at(dir, ['-c', `core.hooksPath=${hooks}`, 'commit', '--quiet', '--only', '-m', message, ...from], { ...who, ...hookEnv }, list(paths))
    } catch (e) {
      if (fresh.length) await at(dir, ['rm', '--cached', '--quiet', '--force', '--ignore-unmatch', ...from], {}, list(fresh)).catch(() => undefined)
      throw e
    }
    const commit = await git(top, ['rev-parse', '--short', 'HEAD'])
    // index에는 임시 파일의 시각이 적혔다. 진짜 작업 트리의 것으로 맞춘다 (고친 파일이 남아 있으면 끝 값이 1이다)
    await git(top, ['update-index', '-q', '--refresh']).catch(() => undefined)
    return { commit, paths, message }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}
