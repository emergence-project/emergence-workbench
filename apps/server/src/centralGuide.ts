/**
 * 중앙 대화에 주는 git · gh 안내 한 표 (12/1 중앙 판정 점검: 안내문은 checkout · merge · pull · stash · restore 를 「막힌다」고 적었는데
 * 판정은 사용자에게 물었다. 허락하면 실사용 앱의 파일이 바뀐다). 안내문 두 곳(중앙의 첫 안내 centralBrief.ts, 막힌 도구에 돌려주는 말 agentPolicy.ts)의
 * git 부분은 이 표에서 만든다. 줄마다 그 줄이 말하는 판정(verdict)과 보기 명령을 함께 적고, 시험(centralGuide.test.ts)이 보기를 실제 판정에 넣어
 * 표와 판정이 어긋나면 실패한다. 작업 트리를 바꾸는 하위 명령 목록은 판정이 쓰는 목록(core 의 TREE_GIT · TREE_GH) 그대로다.
 * 이 표는 안내일 뿐 판정이 아니다: 막는 것은 agentPolicy.ts 와 core 의 chat-*.ts 가 한다
 */
import { TREE_GH, TREE_GIT } from '@rw/core'

/** 중앙의 정리 도구 (mcpCentralTidy.ts): 합쳐진 작업 사본 치우기 · main 받기. 셸의 git 쓰기 대신 쓴다 (12/1) */
export const TIDY_TOOL = 'repos_tidy'
export const PULL_TOOL = 'repos_pull'
/** 중앙의 gh 읽기 도구 (mcpCentralRead.ts, 12/2): 중앙의 셸은 OS 격리 안이라 gh 가 로그인 파일을 읽지 못한다. 서버가 정해 둔 읽기만 대신 돌린다 */
export const GH_TOOL = 'gh_read'

export interface GitGuideRow {
  /** 이 줄의 명령을 판정이 어떻게 하는가: allow 묻지 않고 돌림 · ask 사용자에게 물음 · deny 허락으로도 풀지 않음 */
  verdict: 'allow' | 'ask' | 'deny'
  /** 중앙에게 주는 말 */
  en: string
  /** 이 줄에 드는 명령의 보기 (앱 폴더에서 돌릴 때의 판정이 verdict 와 같아야 한다) */
  examples: string[]
}

/** 하위 명령마다 작업 트리를 바꾸는 꼴의 보기 (그냥 `git <하위 명령> x` 로는 읽기만 하는 것들만 따로) */
const TREE_FORM: Record<string, string> = { stash: 'git stash', submodule: 'git submodule update', bisect: 'git bisect start', 'sparse-checkout': 'git sparse-checkout set x', 'symbolic-ref': 'git symbolic-ref HEAD refs/heads/x', pull: 'git pull', clean: 'git clean -fd' }
export const treeExample = (sub: string): string => TREE_FORM[sub] ?? `git ${sub} x`

export const CENTRAL_GIT: readonly GitGuideRow[] = [
  {
    verdict: 'allow',
    en: `Your shell normally runs inside an OS sandbox: it cannot write any folder, run gh or connect to this computer. Read GitHub (pull requests, checks, workflow runs, failed logs) with ${GH_TOOL}. A plain git fetch (a remote name and branch names, no refspec, no unusual options) runs without asking only in a conversation started without the sandbox; when the sandbox is set it is refused.`,
    examples: ['git fetch', 'git fetch origin', 'git fetch --prune origin main', 'git -C /w/other fetch origin', 'git fetch --all --tags'],
  },
  {
    verdict: 'ask',
    en: `Any other fetch asks. You do not commit or push, in any repository: git add/commit/branch/tag/push, git worktree add/remove/prune and every other git or gh command that changes something ask the user each time, also with git -C <dir>, and in the sandbox fail even when allowed. Do not use them. To remove merged work copies (worktrees) and their branches call ${TIDY_TOOL} (no arguments = preview of what can go and why not; remove: [names] removes only those the app verified as clean, pushed and merged); to bring the work folder's main up to date call ${PULL_TOOL} (fast-forward only). Everything else that changes a repository goes to the sub-conversation that owns it (chat_open or chat_send): when work in one project needs a change in another, that conversation asks you and you pass it on.`,
    examples: [
      'git add -A', 'git commit -m x', 'git -C /w/other commit -m x', 'git branch x', 'git branch -d old', 'git tag v1', 'git push origin fix', 'git push -u origin claude/x', 'git -C /w/other push origin fix',
      'git worktree remove ../x', 'git worktree prune', 'gh pr create --title t --body b', 'gh pr edit 3 --title t', 'gh pr ready 3', 'gh pr merge 3 --squash',
      'git push origin main', 'git push origin HEAD:main', 'git push', 'gh pr comment 3 --body ok', 'git branch -D old', 'git push origin --delete old',
      'git fetch origin x:victim', 'git fetch origin x --refmap=+refs/heads/x:refs/heads/victim', 'git fetch . side', 'git fetch origin --stdin', 'git fetch --force origin', 'for f in +x:victim; do git fetch . $f; done',
    ],
  },
  {
    verdict: 'deny',
    en: `Refused even with the user's permission: force pushes, git reset --hard, deleting main, and commands that change the work tree or the checked-out branch of the running app's folder (git ${TREE_GIT.join(', ')}; gh ${TREE_GH.join(', gh ')}), whether you run them in your own folder, aim at that folder with git -C <dir> or cd <dir> && …, or the text does not name the folder: the app is served from that folder and updates itself there. Do not reach the same result another way (an alias, a wrapper, a script, another tool): a form the check does not recognize is not refused, it asks the user, and you do not ask for it.`,
    examples: ['git push --force origin x', 'git push origin +x', 'git reset --hard', 'git branch -D main', 'git push origin --delete main', ...TREE_GIT.map(treeExample), 'gh pr checkout 3', 'gh repo sync', 'gh pr merge 3 --squash --delete-branch'],
  },
]

/** 안내문에 넣는 git 부분 (표의 줄을 차례로) */
export const centralGitGuide = (): string => CENTRAL_GIT.map((r) => r.en).join(' ')
/** 허락으로도 풀지 않는 줄만 (중앙의 첫 안내) */
export const centralGitRefused = (): string => CENTRAL_GIT.filter((r) => r.verdict === 'deny').map((r) => r.en).join(' ')

/**
 * 중앙의 폴더 (12/1, 이슈 #880 「실사용 앱을 작업 폴더와 분리」): 중앙은 앱 폴더에서 시작하거나, 이 컴퓨터에 작업 폴더를 적었으면 거기서 시작한다(workFolder.ts).
 * 어느 쪽이든 중앙은 그 폴더의 파일을 고치지 않는다
 */
export const CENTRAL_FOLDER = 'Your own folder is the running app\'s folder or, on a computer where the user set one, a separate work folder (a development checkout of the app): either way you do not change files in it.'

/** 중앙이 쓰지 못하는 도구 · 명령에 돌려주는 말 (agentPolicy.ts 의 judgeCentral) */
export const centralDenied = (mcp: string): string =>
  `You are the central conversation: you read and orchestrate. Commands that only look at state run directly (ls, cat, grep, find (with -exec only for these read commands), which, vm_stat, git log/status/diff/show, git -C <dir> remote get-url, npm ls, python3 -I -c with read-only code that takes file names from sys.argv, python3 -I -m json.tool <file>), joined with |, && or ; and inside for … in …; do …; done loops over literal words or globs, without writing redirects (> file), heredocs, env-variable prefixes or command-running programs (xargs, sh -c, awk, sed). ${centralGitGuide()} ${CENTRAL_FOLDER} To change anything else, open a sub-conversation with ${mcp}chat_open (role app, project or feedback) or send to an existing one with ${mcp}chat_send.`

/** 파일 쓰기를 막으며 돌려주는 말 (11/24: 파일 쓰기는 허락으로도 풀지 않는다) */
export const centralNoWrites = (mcp: string): string =>
  `Writing files (redirects, heredocs into files, cp/mv/tee, sed -i, scripts that write) is not available to the central conversation, not even with the user's permission, whichever folder you run in (the running app's folder or the user's work folder). Do not try another form of the same write and do not probe the guard. Open a sub-conversation with ${mcp}chat_open (role app for app code, project for research files) or send the work to an existing one with ${mcp}chat_send. For your own scratch notes use files under $TMPDIR.`

/**
 * 커밋 · PR 글을 히어독으로 넣은 줄이 막혔을 때 덧붙이는 말 (2차 검토): 히어독의 본문은 어떤 꼴이든 명령으로 읽으므로, 글 속의 `git checkout …` 줄로 막힌다.
 * (본문을 글로 읽어 주는 예외는 속이는 길이 여럿이라 두지 않는다.) 이 말을 붙일지는 줄의 글만 보고 정하고, 판정은 바꾸지 않는다
 */
const textBodyHint = (cmd: string): string =>
  cmd.includes('<<') && /(^|[\s;&|(])(git\s+(commit|tag)|gh\s+(pr|issue|release))(\s|$)/.test(cmd)
    ? ' If this was a commit or pull request text passed as a heredoc: every heredoc body is read as commands, so a body line that starts with git checkout, git pull and the like blocks the whole command. Put other characters before such a line (for example wrap it in backticks), or write the text to a file under /tmp and pass it with -F <file> or --body-file <file>.'
    : ''

/** 앱 폴더의 작업 트리 · 브랜치를 바꾸는 git 을 막으며 돌려주는 말 (12/1) */
export const appTreeDenied = (sub: string, appRoot: string, mcp: string, cmd = ''): string =>
  `This command (${sub}) would change the work tree or the checked-out branch of the running app's folder (${appRoot}), or the text does not say which folder it runs in. It never runs from the central conversation, even with the user's permission: the app is served from that folder and updates itself there. Do not try it another way. For another repository, name it as a literal path with git -C <dir>; to change the app, open a sub-conversation with ${mcp}chat_open (role app).${textBodyHint(cmd)}`
