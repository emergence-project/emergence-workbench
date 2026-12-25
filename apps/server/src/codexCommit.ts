/**
 * 격리된 Codex 연구 대화의 커밋 (명세 138 PR 4, MCP commit_files). Codex의 격리는 .git을 읽기만 하게 두어, 고른 파일만 앱이 대신 커밋한다. 올리지 않는다.
 * 작업 폴더는 에이전트가 쓰는 곳이라 git을 좁은 격리(gitBox.ts gitProfile) 안에서 부른다: git 말고 다른 프로그램을 띄우지 못하고, 이 저장소 밖에 쓰지 못한다.
 * 그래서 저장소의 훅은 돌지 않는다. 에이전트에게 그렇다고 알린다.
 */
import { execFile } from 'node:child_process'
import path from 'node:path'
import { agentAuthor } from './agentCommit.js'
import { gitDirsOf } from './agentSandbox.js'
import { git, gitIdentityEnv } from './git.js'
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

export async function commitInBox(repo: string, configDir: string, files: string[], message: string): Promise<{ commit: string }> {
  const bad = files.filter((f) => !commitable(repo, f))
  if (bad.length) throw new WorkbenchError(400, t(`커밋할 수 없는 경로입니다: ${bad.join(', ')}`, `These paths cannot be committed: ${bad.join(', ')}`))
  if (!files.length) throw new WorkbenchError(400, t('커밋할 파일을 적으세요', 'Name the files to commit'))
  const top = await git(repo, ['rev-parse', '--show-toplevel']).catch(() => '')
  if (!top) throw new WorkbenchError(409, t('git 저장소가 아닙니다', 'This is not a git repository'))
  const { commonDir } = gitDirsOf(repo), also = commonDir && !isInside(repo, commonDir) ? commonDir : undefined
  // 이 서버가 이미 격리 안이면(에이전트가 돌리는 시험) 겹쳐 띄울 수 없다. 자식도 그 안이다
  const wrap = process.platform === 'darwin' && process.env.SANDBOX_RUNTIME !== '1' ? { file: '/usr/bin/sandbox-exec', args: ['-p', gitProfile(repo, configDir, { ...(also && { also }) }), gitHere().git] } : { file: gitHere().git, args: [] }
  const who = agentAuthor('codex'), paths = files.map((f) => path.normalize(f))
  const run = (args: string[]) => new Promise<void>((ok, no) => {
    execFile(wrap.file, [...wrap.args, ...QUIET, '-C', repo, ...args], { cwd: '/', timeout: 120_000, env: { ...process.env, ...gitIdentityEnv(), GIT_LITERAL_PATHSPECS: '1' } }, (e, _out, err) => (e ? no(new WorkbenchError(409, `${t('커밋하지 못했습니다', 'Could not commit')}: ${(err || e.message).trim().slice(-500)}`)) : ok()))
  })
  return withRepoLock(top, async () => {
    await run(['add', '--', ...paths])
    await run(['commit', '--quiet', '--only', `--author=${who.name} <${who.email}>`, '-m', message, '--', ...paths])
    return { commit: await git(repo, ['rev-parse', '--short', 'HEAD']) }
  })
}
