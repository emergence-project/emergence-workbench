import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { git as gitAt, gitIdentityEnv, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { occupant } from './pathOccupant.js'

/** 작업 폴더를 통째로 꺼내거나 큰 파일을 쓸 수 있어 넉넉히 */
const FAR = GIT_TIMEOUT.clone
const list = (raw: string) => raw.split('\0').filter(Boolean)

/**
 * 이 컴퓨터의 커밋을 upstream 뒤로 옮긴다(rebase). 사용자의 작업 폴더에서는 rebase하지 않는다:
 * --autostash는 커밋 안 한 글을 잠시 치우므로, 그 사이에 앱이 쓴 기록이 사라지거나 앞선 기록이 stash에만 남았다.
 *
 * 1. 임시 작업 폴더에서 rebase한다. 실패해도 사용자의 폴더 · 브랜치는 그대로다.
 * 2. 브랜치를 잠근 채(그 사이 다른 커밋이 끼지 못하게) upstream이 바꾼 파일만 사용자의 폴더에 쓴다.
 *    git이 그 파일마다 고친 것이 없는지 다시 보고, 하나라도 있으면 아무것도 쓰지 않고 거절한다.
 *
 * 멈추면 던지고, 그때는 아무것도 바뀌지 않았다. keepOld를 주면 옮기기 전 커밋을 그 ref에 남긴다.
 */
export async function rebaseAside(root: string, upstream: string, keepOld?: string): Promise<void> {
  const git = (...args: string[]) => gitAt(root, args, { timeout: FAR })
  const branch = await git('symbolic-ref', '--quiet', 'HEAD')
  const old = await git('rev-parse', 'HEAD')
  const up = await git('rev-parse', `${upstream}^{commit}`)
  const next = await rebaseInTemp(root, old, up)

  // 옮긴 결과는 파일마다 이 컴퓨터나 upstream 한쪽이 바꾼 것만 담아야 한다 (rebase는 합치기 커밋에서만 고친 내용을 버린다)
  const base = await git('merge-base', old, up)
  const changed = async (a: string, b: string, ...o: string[]) => list(await git('diff', '--name-only', '--no-renames', '-z', ...o, a, b))
  const [mine, theirs] = await Promise.all([changed(base, old), changed(base, up)])
  const stray = [...(await changed(old, next)).filter((f) => !theirs.includes(f)), ...(await changed(up, next)).filter((f) => !mine.includes(f))]
  if (stray.length) throw new Error(t(`옮긴 커밋이 이 파일의 내용을 담지 못합니다: ${stray.slice(0, 5).join(', ')}`, `The moved commits would lose content in: ${stray.slice(0, 5).join(', ')}`))

  await git('update-index', '-q', '--refresh').catch(() => '') // 고친 파일이 있으면 1로 끝난다. 시각만 바뀐 파일을 고친 것으로 보지 않게
  await withRefs(root, [`update ${branch} ${next} ${old}`, ...(keepOld ? [`update ${keepOld} ${old}`] : [])], async () => {
    if (await git('symbolic-ref', '--quiet', 'HEAD') !== branch) throw new Error(t('그 사이 다른 브랜치로 바뀌었습니다', 'The branch changed in the meantime'))
    // read-tree는 고친 파일 · 새 파일은 덮지 않지만 무시하는(.gitignore) 파일은 덮는다: 그것만 여기서 본다
    const inWay = [...new Set((await changed(old, next, '--diff-filter=A')).flatMap((f) => occupant(root, f) ?? []))]
    const ignored = inWay.length ? list(await gitAt(root, ['check-ignore', '-z', '--stdin'], { input: inWay.join('\0') + '\0' }).catch(() => '')) : []
    // 폴더가 파일로 바뀌면 그 안의 무시하는 파일까지 지운다: 폴더는 안을 본다
    const dirs = inWay.filter((p) => fs.lstatSync(path.join(root, p), { throwIfNoEntry: false })?.isDirectory())
    if (dirs.length) ignored.push(...list(await git('ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...dirs.map((p) => `:(top,literal,icase)${p}`))))
    if (ignored.length) throw new Error(t(`받을 파일의 자리에 git이 무시하는 파일이 있습니다: ${ignored.slice(0, 5).join(', ')}`, `Files that git ignores are in the way: ${ignored.slice(0, 5).join(', ')}`))
    await git('read-tree', '-m', '-u', old, next)
  })
}

/** 임시 작업 폴더에서 old를 up 뒤로 옮긴 커밋. 임시 폴더는 늘 치운다 */
async function rebaseInTemp(root: string, old: string, up: string): Promise<string> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-rebase-'))
  const dir = path.join(tmp, 'tree')
  // 큰 파일(LFS)은 내려받지 않고 가리키는 글만 꺼낸다: 커밋을 옮기는 데는 그것이면 된다
  const o = { timeout: FAR, env: { GIT_EDITOR: 'true', GIT_LFS_SKIP_SMUDGE: '1' } }
  try {
    // 새 작업 폴더를 꺼낼 때 도는 훅(post-checkout의 설치 등)은 부르지 않는다. rebase의 훅은 전처럼 돈다
    await gitAt(root, ['-c', `core.hooksPath=${path.join(tmp, 'no-hooks')}`, 'worktree', 'add', '--quiet', '--detach', dir, old], o)
    await gitAt(dir, ['-c', 'rebase.updateRefs=false', 'rebase', '--quiet', '--no-autostash', up], o)
    return await gitAt(dir, ['rev-parse', 'HEAD'])
  } finally {
    await gitAt(root, ['worktree', 'remove', '--force', dir]).catch(() => undefined)
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

/** ref들을 잠그고(지금 값이 적은 것과 다르면 실패) move를 한 뒤 함께 바꾼다. move가 실패하면 ref는 그대로다 */
async function withRefs(root: string, updates: string[], move: () => Promise<void>): Promise<void> {
  const p = spawn('git', ['-C', root, 'update-ref', '-m', 'workbench: merge', '--stdin'], { env: { ...process.env, ...gitIdentityEnv() } })
  let out = ''
  let err = ''
  p.stdin.on('error', () => undefined) // 먼저 끝난 git에 쓰면 난다. 까닭은 stderr에 있다
  p.stderr.on('data', (d) => { err += String(d) })
  const closed = new Promise<boolean>((resolve) => {
    p.on('error', (e) => { err += e.message; resolve(false) })
    p.on('close', (code) => resolve(code === 0))
  })
  const locked = new Promise<boolean>((resolve) => {
    p.stdout.on('data', (d) => { out += String(d); if (out.includes('prepare: ok')) resolve(true) })
    void closed.then(() => resolve(false))
  })
  p.stdin.write(`start\n${updates.join('\n')}\nprepare\n`)
  if (!await locked) throw new Error(err.trim() || 'git update-ref')
  try { await move() } catch (e) {
    p.stdin.end('abort\n')
    await closed
    throw e
  }
  p.stdin.end('commit\n')
  if (!await closed) throw new Error(err.trim() || 'git update-ref')
}
