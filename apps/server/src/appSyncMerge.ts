/**
 * app_sync가 main을 작업 폴더의 브랜치에 병합한다 (12/26 피드백 「app_sync」).
 * 전에는 받기만 하고 병합은 에이전트의 셸이 했다. 격리 안의 셸은 `.claude/` · `.agents/skills/`에 쓰지 못해, main에서 그 파일이 바뀌면 병합이 중간에 실패하고 파일만 남았다.
 * 앱은 격리 밖에서 돌므로, 이 길로 에이전트가 쓰지 못하는 파일의 글을 바꾸지 못하게 한다:
 * - 병합은 앱 저장소의 객체로 계산한다 (작업 폴더의 객체 · 설정은 에이전트가 고칠 수 있다). 앱 저장소의 브랜치와 파일은 바꾸지 않고, 잠깐 쓰는 ref만 두었다 지운다.
 * - 보호하는 파일(GUARDED)은 병합한 결과가 main의 것과 같을 때만, 앱 저장소의 글을 그대로 쓴다. 다르면 아무것도 바꾸지 않고 알린다.
 * - 나머지 파일은 작업 폴더의 git이 쓴다 (격리에 든 폴더면 gitBox.ts의 좁은 격리 안에서).
 * 충돌하면 `git merge`가 멈춘 것과 같은 모습(충돌 표시 · MERGE_HEAD)으로 두어 에이전트가 풀고 커밋한다. 쓰다가 실패하면 처음 모습으로 되돌린다.
 */
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { isClone } from './appClone.js'
import { git, gitBuffer, GIT_TIMEOUT, sendBoxed } from './git.js'
import { readIn, removeIn, writeIn } from './gitBox.js'
import { newCommits, remoteSide } from './appWorktreeRewind.js'

/**
 * - merged: 병합해 커밋했다 · already: 이미 main을 품고 있다
 * - conflict: files가 충돌했다. 에이전트가 풀고 커밋한다
 * - open: 앞의 병합이 아직 열려 있다. files는 풀지 않은 파일
 * - dirty: 커밋하지 않은 고침이 있거나(edited: 그 이름. 비어 있으면 그사이 커밋이 바뀌었다), 병합이 커밋에 없는 것(files: 무시된 파일 · 시안)을 덮거나 지우게 되어 병합하지 않았다 · manual: 옛 worktree라 병합하지 않는다
 * - guarded: 보호하는 파일이 main과 다르게 합쳐지거나(files) 링크 · 하위 저장소라(links) 병합하지 않았다
 * fresh = 앞 PR이 합쳐져 병합 커밋 없이 main에서 새로 시작했다 · restored = 병합하기 전에 main의 글로 맞춘 보호 파일 · kept = 커밋하지 않은 고침으로 보고 둔 보호 파일 (restoreOld) · missing = kept 가운데 폴더에 없는 것 (checkout이 만들지 못했을 수도, 지웠을 수도 있다)
 * theirs = GitHub의 제 브랜치에 다른 곳에서 올린 커밋. merged: 병합했고 state는 main의 결과다 · stopped: 그 커밋을 병합하다 멈췄고 state는 그 까닭이다 · later: main과 부딪혀 아직 받지 않았고 state는 main의 결과다 · undone: 없앤 커밋이 되살아나게 되어 병합하지 않았다 (remoteSide)
 */
export interface Merged { theirs?: { state: 'merged' | 'stopped' | 'later' | 'undone'; commits: string[] }; state: 'merged' | 'already' | 'conflict' | 'open' | 'dirty' | 'guarded' | 'manual'; files: string[]; links?: string[]; edited?: string[]; fresh?: boolean; restored?: string[]; kept?: string[]; missing?: string[] }

/** 격리 안의 셸이 쓰지 못하는 자리 (agentSandbox.ts와 Claude Code가 스스로 막는 곳). 넓게 잡아도 main의 글은 그대로 들어온다. 맥의 파일 이름은 대소문자를 가리지 않는다 */
const GUARDED = /^(?:\.claude|\.agents\/skills|\.codex|\.gemini|\.vscode|\.idea)(?:\/|$)|(?:^|\/)(?:\.mcp\.json|\.gitmodules|\.gitconfig|\.ripgreprc|\.(?:bash|zsh)rc|\.(?:bash_|z)?profile)$/iu
const MAIN = 'refs/remotes/origin/main', TEMP = 'refs/rw-sync'
const NONE = '000000', RUN = '100755', LINK = '120000', SUB = '160000'
const modeOf = (m: string): '644' | '755' => (m === RUN ? '755' : '644')

interface Change { path: string; was: string; now: string }

/** 두 커밋 사이에 바뀐 파일과 그 모드 */
async function changesOf(root: string, from: string, to: string): Promise<Change[]> {
  const parts = (await git(root, ['diff-tree', '-r', '-z', '--raw', '--no-renames', from, to])).split('\0')
  const out: Change[] = []
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const [was = '', now = ''] = parts[i]!.replace(/^:/, '').split(' ')
    out.push({ path: parts[i + 1]!, was, now })
  }
  return out
}

/** 병합한 tree와, 충돌한 파일의 세 갈래 줄("모드 객체 단계\t경로"). 파일을 바꾸지 않는다 */
async function mergeTree(root: string, head: string, from: string): Promise<{ tree: string; stages: string[] }> {
  const out = await git(root, ['merge-tree', '--write-tree', '-z', '--no-messages', head, from]).catch((e: unknown) => {
    // 1 = 충돌이 있다: 결과는 그대로 낸다
    if (e && typeof e === 'object' && Reflect.get(e, 'code') === 1) return String(Reflect.get(e, 'stdout'))
    throw e
  })
  const [tree = '', ...stages] = out.split('\0').filter(Boolean)
  if (!/^[0-9a-f]{40,64}$/.test(tree)) throw new Error('git merge-tree gave no tree')
  return { tree, stages }
}

/**
 * 커밋하지 않은 고침의 이름 (새 폴더는 폴더 이름 하나). 무시하는 파일은 세지 않는다: 폴더를 지워도 되는지 보는 clean()은 세므로 여기 쓰면 Claude Code가 늘 만드는 `.claude/.cc-writes/` 때문에 병합하지 못한다 (12/27).
 * 그 임시 폴더는 무시 설정이 없는 컴퓨터에서도 세지 않는다. 세지 않는 것 가운데 병합이 덮거나 지울 것은 covered()가 막는다
 */
async function editedIn(dir: string): Promise<string[]> {
  const out = await git(dir, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=normal', '--', '.', ':(exclude)mockups', ':(exclude,glob)**/.claude/.cc-writes/**'], { env: { GIT_OPTIONAL_LOCKS: '0' } })
  return out.split('\0').filter(Boolean).map((l) => l.slice(3))
}

/**
 * 병합이 덮거나 지울, 커밋에 없는 것 (되돌릴 수 없다). 무시 규칙으로 짐작하지 않고 병합이 건드리는 자리를 본다:
 * - 바뀌거나 지워질 파일: 커밋과 다르게 고쳐 둔 것
 * - 새로 들어올 파일: 그 자리나 윗자리에 이미 있는 파일 · 링크, 그 자리의 폴더에 든 파일. 이 병합이 지울 파일은 뺀다 (파일과 폴더를 서로 바꾼 때, 대소문자만 바꾼 때)
 */
async function covered(dir: string, changes: Change[]): Promise<string[]> {
  const out = new Set<string>(), at = (f: string) => fs.lstatSync(path.join(dir, f), { throwIfNoEntry: false })
  const loose = new Set((await git(dir, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=no'], { env: { GIT_OPTIONAL_LOCKS: '0' } })).split('\0').map((l) => l.slice(3)))
  for (const c of changes) if (c.was !== NONE && loose.has(c.path)) out.add(c.path)
  const fold = (f: string) => f.normalize('NFC').toLowerCase()
  const going = new Map(changes.filter((c) => c.now === NONE).map((c) => [fold(c.path), c.path]))
  const goes = (f: string): boolean => { const g = going.get(fold(f)); return g !== undefined && (g === f || at(g)?.ino === at(f)?.ino) }
  const holds = (d: string): boolean => fs.readdirSync(path.join(dir, d)).some((n) => { const f = `${d}/${n}`; return at(f)?.isDirectory() ? holds(f) : !goes(f) })
  for (const c of changes) {
    if (c.was !== NONE || c.now === SUB) continue
    const parts = c.path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const f = parts.slice(0, i).join('/'), s = at(f)
      if (!s) break
      if (s.isDirectory()) { if (i === parts.length && holds(f)) out.add(f); continue }
      if (!goes(f)) out.add(f)
      break
    }
  }
  return [...out]
}

const checkout = (dir: string, files: string[]) => (files.length ? git(dir, ['checkout-index', '-f', '-z', '--stdin'], { input: files.map((f) => `${f}\0`).join('') }) : undefined)

/** 그 커밋에 있는 파일의 모드와 객체 이름 ("모드 blob 객체"). 없으면 빈 글 */
const entryOf = async (root: string, commit: string, file: string) => (await git(root, ['ls-tree', commit, '--', `:(literal)${file}`])).split('\t')[0] ?? ''

/** HEAD가 옮겨 간 기록 (새것부터): 옮기기 전과 뒤의 커밋, 때(초), 한 일 */
interface Move { from: string; to: string; at: number; what: string }
const MOVE = /^([0-9a-f]{40,64}) ([0-9a-f]{40,64}) .*> (\d+) [+-]\d{4}\t(.*)$/
const movesOf = (dir: string): Move[] => (readIn(dir, '.git/logs/HEAD')?.toString('utf8') ?? '').split('\n')
  .flatMap((l) => { const m = MOVE.exec(l); return m ? [{ from: m[1]!, to: m[2]!, at: Number(m[3]), what: m[4]! }] : [] }).reverse().slice(0, 50)

/**
 * git checkout이 쓰지 못해 남긴 파일인가. 이 파일을 바꾸는 마지막 옮기기가 checkout이고, 파일의 글이 옮기기 전 커밋의 것이고, 그 옮기기보다 먼저 바뀐 뒤로 그대로일 때만 그렇다.
 * 그 뒤에 일부러 옛 글로 되돌렸거나 다시 만든 파일은 바뀐 때(ctime)가 옮긴 때보다 늦다. 수정 시각(mtime)은 마음대로 적을 수 있어 보지 않는다. 같은 초면 가를 수 없으니 아니라고 본다.
 * 글이 커밋에 있으므로 맞춰도 잃는 글이 없다
 */
async function leftBehind(dir: string, moves: Move[], file: string, now: string): Promise<boolean> {
  const s = fs.lstatSync(path.join(dir, file), { throwIfNoEntry: false }), text = s && readIn(dir, file)
  if (!s || !text) return false
  for (const m of moves) {
    if (Math.floor(s.ctimeMs / 1000) >= m.at) return false
    const [was, to] = await Promise.all([m.from, m.to].map((c) => entryOf(dir, c, file).catch(() => '')))
    if (was === to) continue
    const id = createHash(m.from.length === 64 ? 'sha256' : 'sha1').update(`blob ${text.length}\0`).update(text).digest('hex')
    // 지금 브랜치에 checkout -B를 하면 「branch: Reset to」로 적힌다 (git branch -f는 지금 브랜치를 옮기지 못한다). git reset은 「reset: moving to」라 세지 않는다
    return /^(?:checkout: moving from|branch: Reset to) /.test(m.what) && to === now && was?.split(' ')[2] === id
  }
  return false
}

/**
 * 색인에 올리지 않은, 보호하는 파일의 삭제 (app_submit이 모두 담기 전에 본다). 격리 안의 checkout이 새 파일을 만들지 못한 모습과 일부러 지운 모습이 같다.
 * 일부러 지웠으면 git rm --cached로 올린다: 격리 안에서도 된다
 */
export async function missingGuarded(dir: string): Promise<string[]> {
  return (await git(dir, ['diff', '--name-only', '--no-renames', '--no-ext-diff', '--diff-filter=D', '-z'])).split('\0').filter((f) => GUARDED.test(f))
}

/**
 * 보호하는 파일 가운데 git checkout이 옛 글로 남긴 것을, 브랜치가 갈라진 main 커밋의 글로 맞춘다 (12/28 피드백 「app_sync」).
 * 격리 안의 셸이 `git checkout`으로 커밋을 옮기면 git은 이 파일을 쓰지 못하고도 성공으로 끝나, 옛 글이 고친 파일로 남는다. 그대로 커밋하면 main의 변경을 되돌린다.
 * 격리에 든 대화도 앱의 파일 도구와 되돌리기로 이 파일을 고칠 수 있어, 격리 여부가 아니라 파일마다의 증거(leftBehind)로 가른다. 증거가 없으면 고친 것이다: 두고 이름을 알린다(kept).
 * 없는 파일 · git add로 올린 것 · 브랜치가 커밋으로 바꾼 파일 · 링크 · 하위 저장소도 둔다
 */
async function restoreOld(root: string, dir: string, head: string, main: string): Promise<Pick<Merged, 'restored' | 'kept' | 'missing'>> {
  const seen = await git(dir, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--', '.', ':(exclude,glob)**/.claude/.cc-writes/**'], { env: { GIT_OPTIONAL_LOCKS: '0' } })
  const loose = seen.split('\0').map((l) => ({ code: l.slice(0, 2), f: l.slice(3) })).filter(({ f }) => GUARDED.test(f))
  if (!loose.length) return {}
  const base = await git(root, ['merge-base', main, head]), moves = movesOf(dir), restored: string[] = [], kept = new Set<string>()
  for (const { code, f } of loose) {
    const was = await entryOf(root, base, f), [mode = '', type] = was.split(' ')
    // 색인이 HEAD와 같을 때만: 고쳐진 파일이거나, HEAD에 없는데 남은 파일
    const plain = code === (was ? ' M' : '??') && was === await entryOf(root, head, f) && (!was || (type === 'blob' && mode !== LINK))
    // 윗폴더가 링크면 작업 폴더 밖에 쓰게 된다
    const linked = f.split('/').some((_, i, all) => i > 0 && fs.lstatSync(path.join(dir, ...all.slice(0, i)), { throwIfNoEntry: false })?.isSymbolicLink())
    if (!plain || linked || !(await leftBehind(dir, moves, f, was))) { kept.add(f); continue }
    if (was) await writeIn(dir, f, await gitBuffer(root, ['cat-file', 'blob', `${base}:${f}`]), modeOf(mode))
    else await removeIn(dir, [f])
    restored.push(f)
  }
  const missing = loose.filter(({ code }) => code === ' D').map(({ f }) => f)
  return { ...(restored.length && { restored }), ...(kept.size && { kept: [...kept] }), ...(missing.length && { missing }) }
}

/** GitHub에 있는 이 브랜치의 끝 커밋을 앱 저장소(ref)와 작업 폴더의 origin/<브랜치>에 받는다. 브랜치가 없으면(올리기 전 · 합친 뒤 지움) 빈 글 */
async function fetchTheirs(root: string, dir: string, branch: string, ref: string): Promise<string> {
  if (!(await git(root, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]))) return ''
  // --refmap=: 앱 저장소의 origin/<브랜치>는 만들거나 옮기지 않는다
  await git(root, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--refmap=', 'origin', `+refs/heads/${branch}:${ref}`])
  // 다음 올리기가 남의 커밋이 있음을 안다 (appWorktreeRewind.ts rewoundLease · markTheirs)
  await git(dir, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', root, `+${ref}:refs/remotes/origin/${branch}`], { timeout: GIT_TIMEOUT.clone })
  return git(root, ['rev-parse', ref])
}

/**
 * clone의 origin/main은 부르는 쪽(syncClone)이 앱 저장소의 것으로 맞춰 둔다. 앱 저장소의 잠금 안에서 부른다.
 * landed = main에 합쳐진 앞 PR의 끝 커밋. 브랜치가 아직 그 커밋이면 병합 커밋을 만들지 않고 main에서 새로 시작한다 (squash로 합치면 커밋이 main의 조상이 아니다)
 * branch = 이 대화의 브랜치. GitHub의 그 브랜치에 다른 곳에서 올린 커밋이 있으면 main에 이어 병합한다 (1/2 피드백 「app_submit」).
 * main이 먼저다: 그쪽이 품은 옛 main이 지금 main의 조상이 되어, 보호하는 파일이 지금 main의 글로 합쳐진다. main과도 그 커밋과도 부딪히면 main의 병합만 열고 그 커밋은 다음에 받는다.
 * 두 병합을 모두 계산한 뒤 한 번에 쓴다: 보호하는 파일에 지금 main의 글이 아닌 것을 잠깐도 쓰지 않는다 (1/2 독립 검토)
 */
export async function mergeMain(root: string, dir: string, landed?: string, branch?: string): Promise<Merged> {
  if (!isClone(dir)) return { state: 'manual', files: [] }
  const head = await git(dir, ['rev-parse', 'HEAD']), main = await git(root, ['rev-parse', MAIN])
  if (!/^[0-9a-f]{40,64}$/.test(head)) throw new Error('no commit in the work folder')
  const id = randomBytes(4).toString('hex'), mine = `${TEMP}/${id}/head`, made = `${TEMP}/${id}/to`, other = `${TEMP}/${id}/theirs`
  try {
    // 받으면서 git이 객체의 글과 이름이 맞는지 본다. 보내는 쪽은 그 폴더의 격리 안이다
    await git(root, ['-c', 'protocol.version=2', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', ...sendBoxed(dir), dir, `${head}:${mine}`], { timeout: GIT_TIMEOUT.clone })
    const merging = await git(dir, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).catch(() => '')
    const guard = merging ? {} : await restoreOld(root, dir, head, main)
    const tip = branch ? await fetchTheirs(root, dir, branch, other) : ''
    const side = branch && tip && tip !== landed ? await remoteSide(dir, branch, tip) : 'none'
    const commits = side === 'theirs' || side === 'undone' ? await newCommits(root, head, tip) : []
    if (side === 'theirs') {
      const name = `origin/${branch}`, one = await join(root, head, main, 'origin/main'), same = { at: head, main, made, merging: !!merging }
      const done = (r: Merged, state: NonNullable<Merged['theirs']>['state']): Merged => ({ ...r, ...guard, theirs: { state, commits } })
      if (one.conflicts.length) {
        // 그쪽이 main과의 충돌을 이미 풀어 올렸을 수 있다: 그 커밋이 깨끗이 합쳐지면 그 위에 main을 병합해, 푼 충돌을 다시 열지 않는다
        const two = await join(root, head, tip, name)
        const r = two.conflicts.length ? undefined : await mergeInto(root, dir, { ...same, head: two.to, from: main, name: 'origin/main' })
        if (r && r.state !== 'guarded') return done(r, ['merged', 'already', 'conflict'].includes(r.state) ? 'merged' : 'stopped')
      }
      const r = one.conflicts.length
        ? await mergeInto(root, dir, { ...same, head, from: main, name: 'origin/main' })
        : await mergeInto(root, dir, { ...same, head: one.to, from: tip, name })
      if (r.state === 'guarded') {
        // main이 보호하는 파일에 걸려도 그 커밋만은 받는다: 받지 못하면 올리기가 계속 거절된다
        const only = await mergeInto(root, dir, { ...same, head, from: tip, name })
        if (only.state === 'merged') return done(r, 'merged')
        if (only.state === 'conflict') return done(only, 'stopped')
      }
      if (r.state === 'merged') return done({ ...r, state: one.to === head ? 'already' : 'merged' }, 'merged')
      return done(r, one.conflicts.length ? 'later' : 'stopped')
    }
    const r = await mergeInto(root, dir, { at: head, head, from: main, main, name: 'origin/main', made, merging: !!merging, fresh: landed === head })
    return { ...r, ...guard, ...(side === 'undone' && { theirs: { state: 'undone' as const, commits } }) }
  } finally {
    for (const r of [mine, made, other]) await git(root, ['update-ref', '-d', r]).catch(() => undefined)
    await git(dir, ['update-ref', '-d', TEMP]).catch(() => undefined)
  }
}

/** head에 from을 병합한 커밋을 앱 저장소의 객체로만 만든다 (ref · 파일은 그대로). 한쪽이 다른 쪽을 품고 있으면 병합 커밋 없이 앞선 쪽이다. 부딪히면 to에는 충돌 표시가 든다 */
async function join(root: string, head: string, from: string, name: string, fresh?: boolean): Promise<{ to: string; stages: string[]; conflicts: string[] }> {
  const holds = (a: string, b: string) => git(root, ['merge-base', '--is-ancestor', a, b]).then(() => true, () => false)
  if (await holds(from, head)) return { to: head, stages: [], conflicts: [] }
  // 갈라진 뒤 커밋이 없거나 그 커밋이 모두 합쳐졌으면 병합할 커밋으로 옮기기만 한다
  if (fresh || await holds(head, from)) return { to: from, stages: [], conflicts: [] }
  const { tree, stages } = await mergeTree(root, head, from)
  const to = await git(root, ['commit-tree', tree, '-p', head, '-p', from, '-m', `Merge ${name}`])
  return { to, stages, conflicts: [...new Set(stages.map((s) => s.slice(s.indexOf('\t') + 1)))] }
}

/** at = 작업 폴더의 지금 커밋, head = 그 위에서 병합할 커밋 (남의 커밋 앞에 main을 먼저 병합했으면 at과 다르다), from = 병합할 커밋, name = 병합 커밋의 글에 적을 이름 */
async function mergeInto(root: string, dir: string, { at, head, from, main, name, made, merging, fresh }: { at: string; head: string; from: string; main: string; name: string; made: string; merging: boolean; fresh?: boolean }): Promise<Merged> {
  const { to, stages, conflicts } = await join(root, head, from, name, fresh)
  if (to === at) return { state: 'already', files: [] }
  if (merging) {
    const left = (await git(dir, ['ls-files', '--unmerged', '-z'])).split('\0').filter(Boolean)
    return { state: 'open', files: [...new Set(left.map((s) => s.slice(s.indexOf('\t') + 1)))] }
  }
  const loose = await editedIn(dir)
  if (loose.length) return { state: 'dirty', files: [], edited: loose }

  await git(root, ['update-ref', made, to])
  const changes = await changesOf(root, at, to), guarded = changes.filter((c) => GUARDED.test(c.path))
  const ours = new Set((await changesOf(root, main, to)).map((c) => c.path))
  const links = guarded.filter((c) => [c.was, c.now].some((m) => m === LINK || m === SUB)).map((c) => c.path)
  const differ = [...new Set([...guarded.map((c) => c.path).filter((f) => ours.has(f)), ...conflicts.filter((f) => GUARDED.test(f))])].filter((f) => !links.includes(f))
  if (differ.length || links.length) return { state: 'guarded', files: differ, ...(links.length && { links }) }

  // 글과 함께 모드(실행 파일인가)도 그대로 쓰고, 되돌릴 때도 옛 모드로 둔다
  const texts: { path: string; text: Buffer; mode: '644' | '755' }[] = []
  for (const c of guarded) if (c.now !== NONE) texts.push({ path: c.path, text: await gitBuffer(root, ['cat-file', 'blob', `${main}:${c.path}`]), mode: modeOf(c.now) })
  const before = guarded.map((c) => ({ path: c.path, text: readIn(dir, c.path), mode: modeOf(c.was) }))
  await git(dir, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', root, `+${made}:${TEMP}`], { timeout: GIT_TIMEOUT.clone })
  // 계산하는 사이 에이전트가 커밋하거나 고쳤으면 덮지 않는다
  const late = await editedIn(dir)
  if (await git(dir, ['rev-parse', 'HEAD']) !== at || late.length) return { state: 'dirty', files: [], edited: late }
  const over = await covered(dir, changes)
  if (over.length) return { state: 'dirty', files: over }
  const plain = changes.filter((c) => !GUARDED.test(c.path))
  try {
    await git(dir, ['read-tree', to])
    await removeIn(dir, changes.filter((c) => c.now === NONE && c.was !== SUB).map((c) => c.path))
    await checkout(dir, plain.filter((c) => c.now !== NONE && c.now !== SUB).map((c) => c.path))
    for (const f of texts) await writeIn(dir, f.path, f.text, f.mode)
    if (conflicts.length) {
      const zero = '0'.repeat(head.length)
      await git(dir, ['update-index', '-z', '--index-info'], { input: [...conflicts.map((f) => `0 ${zero}\t${f}`), ...stages].map((l) => `${l}\0`).join('') })
      await writeIn(dir, path.join('.git', 'MERGE_MSG'), `Merge ${name}\n`)
      await writeIn(dir, path.join('.git', 'MERGE_HEAD'), `${from}\n`)
    }
    // 브랜치는 맨 뒤에 옮긴다: 그 앞에서 실패하면 되돌릴 것은 파일뿐이다
    const next = conflicts.length ? head : to
    if (next !== at) await git(dir, ['update-ref', '-m', `app_sync: merge ${name}`, 'HEAD', next, at])
  } catch (e) {
    await removeIn(dir, [path.join('.git', 'MERGE_HEAD'), path.join('.git', 'MERGE_MSG')])
    await git(dir, ['read-tree', at])
    await removeIn(dir, changes.filter((c) => c.was === NONE && c.now !== SUB).map((c) => c.path))
    await checkout(dir, plain.filter((c) => c.was !== NONE && c.was !== SUB).map((c) => c.path))
    for (const f of before) if (f.text) await writeIn(dir, f.path, f.text, f.mode)
    throw e
  }
  // 새로 만든 색인에는 파일 시각이 없다: 다음 git status가 느리지 않게 채운다
  await git(dir, ['update-index', '-q', '--refresh']).catch(() => undefined)
  return { state: conflicts.length ? 'conflict' : 'merged', files: conflicts, ...(fresh && { fresh }) }
}
