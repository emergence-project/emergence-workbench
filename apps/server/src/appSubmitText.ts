/**
 * app_submit의 답 글 (mcpChats.ts에서 나눔, 12/25 피드백 「app_submit」): 이미 있는 PR에 올렸을 때 「Updated PR」이라고만 해
 * 제목과 설명도 바뀐 것으로 읽혔다. 이제 바꿨는지, 바꾸지 못했으면 그 까닭(kept)을 적는다
 */
import { AppSubmitted, type AppSynced } from '@rw/core/contract/agentChats'

/** 커밋하지 않은 고침은 이만큼만 이름을 적는다 */
const NAMES = 10

/** app_sync의 답 가운데 main을 병합한 결과 (12/26) */
export function mergedText(m: AppSynced['merge']): string {
  // 병합하지 않은 때에도 맞춘 파일은 바뀌었다: 결과보다 먼저 알린다. 둔 파일은 「커밋하라」는 말 뒤에 조심할 것으로 적는다
  return [
    ...(m.restored?.length ? [`A git checkout could not write these protected files and left their old text, so the app set them right: ${m.restored.join(', ')}.`] : []),
    ...theirsText(m.theirs),
    // 멈춘 곳이 제 브랜치의 커밋이면 아래 글의 main은 그 커밋이다
    m.theirs?.state === 'stopped' ? stateText(m, 'The branch on GitHub') : stateText(m),
    ...(m.kept?.length ? [`These protected files have changes that are not committed, and the app left them as they are: ${m.kept.join(', ')}. Commit one (git add -- <file>, git commit) only if you or the user meant that change; if you do not know where it came from, tell the user.`] : []),
    ...(m.missing?.length ? [missingText(m.missing)] : []),
  ].join(' ')
}

/** GitHub의 제 브랜치에 다른 곳에서 올린 커밋 (1/2 피드백 「app_submit」) */
function theirsText(x: AppSynced['merge']['theirs']): string[] {
  if (!x) return []
  const list = x.commits.join('; ')
  switch (x.state) {
    case 'merged': return [`Someone else had pushed commits to your branch on GitHub, and they are now merged into your branch: ${list}. Look at what they change.`]
    case 'stopped': return [`Someone else pushed commits to your branch on GitHub: ${list}. They are not merged yet.`]
    case 'later': return [`Someone else pushed commits to your branch on GitHub: ${list}. They are not merged yet, because main comes first: settle main as told below, then call app_sync again to bring them in.`]
    case 'undone': return [`Your branch on GitHub has commits that your branch here does not, and some of them were removed here (rewind, amend or reset): ${list}. They were NOT merged, because that would bring the removed commits back, and app_submit will be refused. Tell the user and ask what to do. If the user wants them back, first settle main as told below, then run git merge origin/<your branch>.`]
  }
}

/** 폴더에 없는 보호 파일: 격리 안의 셸은 다시 만들지 못한다 (git restore도). 파일 쓰기 도구는 격리 밖에서 돌고 사용자에게 묻는다 */
export const missingText = (files: string[]): string =>
  `Missing protected files: ${files.join(', ')}. Either they were deleted on purpose, or a git checkout in your sandboxed shell could not create them; the app cannot tell which. If the deletion is not meant, do not commit it: read each text with git show HEAD:<file> and write it back with the Write tool (the user may be asked). Your shell cannot create these files, so git restore and git checkout do not work for them. If a file must be executable or is not text, tell the user instead. If the deletion is meant, run git rm --cached -- <file>.`

/** 커밋하지 않은 고침에 보호 파일이 섞였을 때: 한꺼번에 담으라고 하지 않는다 */
function dirtyKept(what: string, edited: string[], kept: string[]): string {
  // 새 폴더는 폴더 이름 하나로 온다
  const own = edited.filter((f) => !kept.some((k) => k === f || (f.endsWith('/') && k.startsWith(f))))
  return [`${what} was NOT merged, because the folder has uncommitted changes, and some are in protected files (named below). Do not stage everything at once.`,
    ...(own.length ? [`Commit your own files by name: git add -- ${own.slice(0, NAMES).join(' ')}, then git commit.${own.length > NAMES ? ` ${own.length - NAMES} more are listed by git status; add them by name too.` : ''}`] : []),
    'Settle the protected files as told below, then call app_sync again.'].join(' ')
}

/** what = 병합한 것의 이름 (문장의 첫머리에 온다) */
function stateText({ state, files, links = [], edited = [], fresh, kept = [] }: AppSynced['merge'], what = 'main'): string {
  const list = files.join(', ')
  switch (state) {
    case 'merged': return fresh ? 'Your earlier pull request is merged, so your branch now starts from the latest main.' : 'main is merged into your branch and committed.'
    case 'already': return 'Your branch already contains main.'
    case 'conflict': return `${what} conflicts with your branch in: ${list}. The merge is open in your folder with conflict markers: resolve these files, run git add -A and git commit --no-edit, then call app_sync again for ${what === 'main' ? '' : 'main and '}the packages.`
    case 'open': return files.length
      ? `Nothing was merged now, because an earlier merge is still open with unresolved conflicts in: ${list}. Do not commit yet: first resolve these files and remove the conflict markers, then run git add -A and git commit --no-edit, and call app_sync again.`
      : 'Nothing was merged now, because an earlier merge is still open. No file is marked as unresolved: check that no conflict markers (<<<<<<<) are left in the files, then run git add -A and git commit --no-edit, and call app_sync again.'
    case 'dirty': return files.length
      ? `${what} was NOT merged, because it would overwrite or delete work in your folder that is not committed (git may ignore it, or it is in mockups/): ${list}. Look at each one. If git tracks it (git ls-files names it), commit it. If git ignores it or it is a new file, move it out of the way. Then call app_sync again.`
      : kept.length ? dirtyKept(what, edited, kept) : edited.length
        ? `${what} was NOT merged, because the folder has uncommitted changes: ${edited.slice(0, NAMES).join(', ')}${edited.length > NAMES ? ` and ${edited.length - NAMES} more (git status lists them)` : ''}. Commit them (git add -A, git commit), then call app_sync again.`
        : `${what} was NOT merged, because the folder has uncommitted changes or the branch changed during the merge. Run git status, commit what it lists, then call app_sync again.`
    case 'guarded': return [`${what} was NOT merged, and the merge changed nothing in your folder.`,
      ...(files.length ? [`These protected files differ from main after the merge, and the app writes them only as they are in main: ${list}.`] : []),
      ...(links.length ? [`These protected paths are, or were, a symbolic link or a submodule, which the app does not write: ${links.join(', ')}.`] : []),
      'Tell the user which files these are; the user has to merge them.'].join(' ')
    case 'manual': return 'main was NOT merged, because this is an older work folder: run git merge origin/main.'
  }
}

export function submittedText(body: unknown): string {
  const b = AppSubmitted.parse(body)
  const head = b.created ? `Opened PR #${b.number}`
    : b.kept ? `Pushed to PR #${b.number}, but its title and body were NOT changed (${b.kept})`
      : `Pushed to PR #${b.number} and replaced its title and body with these`
  const notes = b.notes?.length ? `\n\nThe checks did not block, but ask you to look:\n${b.notes.map((n) => `- ${n}`).join('\n')}\nIf one applies, fix it and call app_submit again; otherwise carry on.` : ''
  return `${head}: ${b.url}. CI runs now (about 3 minutes); call app_checks to read the result.${notes}`
}
