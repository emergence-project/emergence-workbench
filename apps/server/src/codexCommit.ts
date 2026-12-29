/**
 * 격리된 Codex 연구 대화의 커밋 (명세 138 PR 4, MCP file_commit). Codex의 격리는 .git을 읽기만 하게 두어, 고른 파일만 앱이 대신 커밋한다. 올리지 않는다.
 * 작업 폴더는 에이전트가 쓰는 곳이라 git을 좁은 격리(gitBox.ts gitProfile) 안에서 부른다: git 말고 다른 프로그램을 띄우지 못하고, 이 저장소 밖에 쓰지 못한다.
 * 읽는 곳도 이 대화의 벽과 같다: 고른 파일을 링크로 바꿔 놓아도 대화가 읽지 못하는 것은 커밋에 들어가지 않는다.
 * 그래서 저장소의 훅은 돌지 않는다. 에이전트에게 그렇다고 알린다.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { agentAuthor } from './agentCommit.js'
import { ownGitDirs } from './agentSandbox.js'
import { git, gitIdentityEnv } from './git.js'
import type { Wall } from './envFolders.js'
import { gitHere, gitProfile, QUIET } from './gitBox.js'
import { isInside } from './fsutil.js'
import { t } from './i18n.js'
import { withRepoLock } from './repoLock.js'
import { WorkbenchError } from './workbench.js'

/** 커밋할 수 있는 이름인가: 저장소 기준 경로만. .git과 앱의 기록(workbench/)은 뺀다 (맥의 파일 이름은 대소문자를 가리지 않는다) */
export function commitable(repo: string, file: string): boolean {
  const rel = path.normalize(file), parts = rel.toLowerCase().split(path.sep)
  return !path.isAbsolute(file) && rel !== '.' && isInside(repo, path.join(repo, rel)) && !parts.includes('.git') && parts[0] !== 'workbench'
}

/** wall = 이 대화의 벽. held = 그 파일을 지금 고치는 다른 대화의 제목 */
export async function commitInBox(repo: string, configDir: string, files: string[], message: string, wall: Pick<Wall, 'closed' | 'opened'>, held: (file: string) => string | undefined = () => undefined): Promise<{ commit: string }> {
  const bad = files.filter((f) => !commitable(repo, f))
  if (bad.length) throw new WorkbenchError(400, t(`커밋할 수 없는 경로입니다: ${bad.join(', ')}`, `These paths cannot be committed: ${bad.join(', ')}`))
  if (!files.length) throw new WorkbenchError(400, t('커밋할 파일을 적으세요', 'Name the files to commit'))
  // 꾸민 .git 파일이 가리키는 다른 저장소에 커밋하지 않게: git을 부르기 전에, 밖의 git 폴더가 이 폴더를 되가리키는지 본다
  const { gitDir, commonDir, foreign } = ownGitDirs(repo), body = gitDir && commonDir && !isInside(fs.realpathSync.native(repo), commonDir) ? { gitDir, commonDir } : undefined
  if (foreign) throw new WorkbenchError(409, t('작업 폴더의 .git이 가리키는 git 폴더에 이 작업 폴더의 기록이 없어 커밋하지 않았습니다. worktree를 옮겼으면 git worktree repair를, git 폴더를 따로 두었으면 그 설정의 core.worktree에 이 작업 폴더를 적으세요', 'Nothing was committed: the git folder that .git points to has no record of this work folder. If the worktree was moved, run git worktree repair; if the git folder is kept elsewhere, set core.worktree in its config to this work folder'))
  const top = await git(repo, ['rev-parse', '--show-toplevel']).catch(() => '')
  if (!top) throw new WorkbenchError(409, t('git 저장소가 아닙니다', 'This is not a git repository'))
  const paths = files.map((f) => path.normalize(f)), dirs: string[] = []
  for (const p of paths) {
    const st = fs.lstatSync(path.join(repo, p), { throwIfNoEntry: false })
    // 지운 파일은 이름이 그대로 git에 있어야 한다: 지운 폴더의 이름이면 그 안의 것이 모두 나온다
    if (p.endsWith(path.sep) || st?.isDirectory() || (!st && (await git(repo, ['ls-files', '-z', '--', `:(literal)${p}`])).split('\0').filter(Boolean).join('\0') !== p)) dirs.push(p)
  }
  if (dirs.length) throw new WorkbenchError(400, t(`폴더가 아니라 파일을 하나씩 적으세요 (없는 파일도 받지 않습니다): ${dirs.join(', ')}`, `Name files one by one, not folders (a file that does not exist is not taken either): ${dirs.join(', ')}`))
  const taken = paths.flatMap((p) => { const by = held(p); return by === undefined ? [] : [`${p} (${by})`] })
  if (taken.length) throw new WorkbenchError(409, t(`다른 대화가 고치는 중인 파일이라 커밋하지 않았습니다: ${taken.join(', ')}`, `Nothing was committed: another conversation is editing these files: ${taken.join(', ')}`))
  // 이 서버가 이미 격리 안이면(에이전트가 돌리는 시험) 겹쳐 띄울 수 없다. 자식도 그 안이다
  const wrap = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1' ? { file: '/usr/bin/sandbox-exec', args: ['-p', gitProfile(repo, configDir, { wall, ...(body && { body }) }), gitHere().git] } : { file: gitHere().git, args: [] }
  const who = agentAuthor('codex')
  const run = (args: string[], input = '') => new Promise<void>((ok, no) => {
    execFile(wrap.file, [...wrap.args, ...QUIET, '-c', 'rerere.enabled=false' /* 커밋한 뒤 본체에 rr-cache를 만들다 막히면 된 커밋을 실패로 알린다 */, '-C', repo, ...args], { cwd: '/', timeout: 120_000, env: { ...process.env, ...gitIdentityEnv(repo), GIT_LITERAL_PATHSPECS: '1' } }, (e, _out, err) => (e ? no(new WorkbenchError(409, `${t('커밋하지 못했습니다', 'Could not commit')}: ${(err || e.message).trim().slice(-500)}`)) : ok())).stdin?.on('error', () => undefined).end(input)
  })
  return withRepoLock(top, async () => {
    // 이 경로들의 인덱스 칸(모드 · 글 · 단계 · 저장소 기준 이름). 맥에서는 대소문자가 다른 이름도 같은 파일이다
    const listed = () => git(repo, ['ls-files', '-s', '-z', '--full-name', '--', ...paths.map((p) => `:(literal,icase)${p}`)]), before = await listed()
    try {
      await run(['add', '--', ...paths])
      await run(['commit', '--quiet', '--only', `--author=${who.name} <${who.email}>`, '-m', message, '--', ...paths])
    } catch (e) {
      // 커밋하지 못했으면 앱이 올린 것만 되돌린다: 이 경로들의 칸을 비우고 전의 칸을 다시 적는다. 전부터 올라 있던 것과 다른 파일은 그대로다
      const after = await listed().catch(() => before)
      if (after !== before) await run(['update-index', '-z', '--index-info'], `${after.split('\0').filter(Boolean).map((l) => `0 ${l.split(' ')[1]}${l.slice(l.indexOf('\t'))}\0`).join('')}${before}`).catch(() => undefined)
      throw e
    }
    return { commit: await git(repo, ['rev-parse', '--short', 'HEAD']) }
  })
}
