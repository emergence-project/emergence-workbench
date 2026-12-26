/**
 * 앱 개발 주 대화의 쓰기 제한 (명세 148 PR 1): 명세와 문서만 고치고, 코드는 하위 대화가 쓴다.
 * 두 겹이다. ① 파일 쓰기 도구는 목록 밖이면 거절한다(agentPolicy.ts judgeApp). ② app_submit은 올릴 것에 목록 밖의 파일이 있으면 올리지 않는다(agentChatsAppPr.ts).
 * 셸로 작업 사본의 코드를 고치는 것은 막지 않는다: 밖으로 나가는 길이 app_submit 하나라 앱에 들어가지 못한다.
 */
import { APP_RID } from '@rw/core/contract/agentChats'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { withRepoLock } from './repoLock.js'
import { WorkbenchError } from './workbench.js'

/** 고칠 수 있는 곳 (저장소 기준). 끝이 / 면 그 폴더 아래 전부. 잠긴 글은 이 안에 있어도 전처럼 허락을 받는다 */
export const APP_DEV_PLACES: readonly string[] = ['.agents/specs/', '.agents/notes/', '.agents/todo.md', 'docs/about/']
/** 시안의 자리: 쓰기는 되고, git이 무시하는 곳이라 올리지는 않는다 */
const DRAFTS = 'mockups/'
/** 소개 이력의 조각: app_submit이 스스로 적어 올린다 (에이전트의 도구로는 고치지 못한다) */
const ABOUT_PIECES = 'apps/web/src/about/prs/'

const under = (places: readonly string[], file: string) => places.some((p) => (p.endsWith('/') ? file.startsWith(p) && file.length > p.length : file === p))

/** 앱 개발 주 대화인가 */
export const isAppMain = (c: AppDevCtx): boolean => c.rid === APP_RID && !!c.main

/** 판정이 보는 것 (PolicyCtx의 일부). main = 주 대화인가 */
export interface AppDevCtx { rid: string; main?: boolean }

/**
 * 쓰기 도구의 판정: 앱 개발 주 대화가 목록 밖을 고치면 거절, 아니면 undefined(그 뒤의 판정을 그대로 거친다).
 * at = 적힌 이름과 실제로 써질 자리의 이름 모두 (agentPlaces.ts writePlace): 하나라도 밖이거나 작업 폴더 밖(null)이면 거절한다. shown = 보일 경로
 */
export function judgeAppDev(ctx: AppDevCtx, at: { file: string; all: string[] } | null, shown: string) {
  if (!isAppMain(ctx) || (at && at.all.every((f) => under([...APP_DEV_PLACES, DRAFTS], f)))) return undefined
  const file = at?.file ?? shown
  return {
    kind: 'deny' as const,
    reason: t(`앱 개발 주 대화는 명세와 문서만 고칩니다: ${file}`, `The app development main conversation edits only specs and documents: ${file}`),
    message: `This conversation edits only ${APP_DEV_PLACES.join(', ')} and ${DRAFTS} of the app repository, not ${file}. Code is written by a sub-conversation: hand this change to one. Do not write the file from the shell instead: app_submit refuses files outside these places.`,
  }
}

/** 올릴 파일 가운데 목록 밖의 것. pr = 이 대화의 PR 번호: 소개 이력의 조각은 앱이 적는 그 번호의 것 하나만 안으로 본다 (다른 PR의 조각이나 다른 확장자는 밖) */
export const outsideDocs = (files: readonly string[], pr?: number): string[] => files.filter((f) => !under(APP_DEV_PLACES, f) && (pr === undefined || f !== `${ABOUT_PIECES}${pr}.json`))

/**
 * 브랜치가 갈라져 나온 main의 커밋. root = 앱 저장소. 작업 사본의 git은 에이전트가 고칠 수 있어, 그 커밋이 main에 있는지 앱 저장소에서 확인한다.
 * app_sync(appInstall.ts syncClone)와 같은 값이지만 병합하지 않는다: 올리기가 main을 말없이 병합하거나 충돌 표시를 커밋하면 안 된다
 */
export async function mainBase(root: string, dir: string): Promise<string> {
  const MAIN = 'refs/remotes/origin/main'
  return withRepoLock(root, async () => {
    await git(root, ['fetch', 'origin', 'main'])
    await git(dir, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', root, `+${MAIN}:${MAIN}`], { timeout: GIT_TIMEOUT.clone })
    // 병합하던 중이면 병합하는 커밋까지 품은 것으로 본다: main에서 들어온 코드는 이 대화가 고친 것이 아니다
    const open = await git(dir, ['rev-parse', '--verify', '--quiet', 'MERGE_HEAD']).catch(() => '')
    const base = await git(dir, ['merge-base', MAIN, 'HEAD', ...(open ? [open] : [])])
    if (!/^[0-9a-f]{40,64}$/.test(base)) throw new Error('no common commit with main')
    await git(root, ['merge-base', '--is-ancestor', base, MAIN])
    return base
  })
}

/** 이 브랜치의 열린 PR 번호를 읽는 것 (없으면 undefined). 소개 이력의 조각이 바뀌었을 때만 묻고, 읽지 못하면 올리지 않는다 */
type OpenPr = () => Promise<number | undefined>

/**
 * app_submit 바로 앞: 올릴 것(커밋할 것과 이미 커밋한 것)이 모두 명세와 문서인지 본다. 아니거나 읽지 못하면 던진다(올리지 않는다).
 * base = 브랜치가 갈라져 나온 main의 커밋을 읽는 것 (mainBase). 앱 저장소를 모르면 없고, 그러면 올리지 않는다.
 * 올리기와 똑같이 git add -A 한 인덱스를 base와 견준다. 옮긴 파일은 옛 이름과 새 이름을 모두 본다(--no-renames)
 * 돌려주는 것 = 견준 base: 커밋한 뒤 푸시 바로 앞에서 checkAppDevCommit이 같은 base로 그 커밋을 다시 본다
 */
export async function checkAppDevSubmit(dir: string, base: (() => Promise<string>) | undefined, openPr?: OpenPr): Promise<string> {
  const { from, files } = await readable(async () => {
    if (!base) throw new Error('no base')
    const from = await base()
    await git(dir, ['add', '-A'])
    return { from, files: await changed(dir, ['--cached', from]) }
  })
  await refuseOutside(files, openPr)
  return from
}

/**
 * 푸시 바로 앞마다: 올릴 커밋 자체를 base와 견준다. 앞의 검사와 커밋 사이에 뒤에서 도는 명령이 바꾼 파일도 여기서 막힌다 (appWorktree.ts submit의 checked).
 * 돌려주는 것 = 지나간 커밋의 해시. 이것을 푸시하므로 검사 뒤에 HEAD가 움직여도 검사받지 않은 커밋은 나가지 않는다
 */
export async function checkAppDevCommit(dir: string, base: string, openPr?: OpenPr): Promise<string> {
  const { commit, files } = await readable(async () => {
    const commit = (await git(dir, ['rev-parse', 'HEAD'])).trim()
    return { commit, files: await changed(dir, [base, commit]) }
  })
  await refuseOutside(files, openPr)
  return commit
}

const changed = async (dir: string, what: string[]) => (await git(dir, ['--no-replace-objects', 'diff', '--name-only', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', '-z', ...what])).split('\0').filter(Boolean)

/** 읽다가 난 오류는 모두 「올리지 않음」이다 */
const readable = <T>(read: () => Promise<T>): Promise<T> => read().catch(() => {
  throw new WorkbenchError(409, t('바뀐 파일을 읽지 못해 올리지 않았습니다. 잠시 뒤 다시 app_submit 하세요', 'The changed files could not be read, so nothing was pushed. Call app_submit again in a moment'))
})

async function refuseOutside(files: readonly string[], openPr?: OpenPr): Promise<void> {
  const pr = files.some((f) => f.startsWith(ABOUT_PIECES)) ? await readable(async () => openPr?.()) : undefined
  const bad = outsideDocs(files, pr)
  if (!bad.length) return
  const shown = bad.slice(0, 20).join('\n') + (bad.length > 20 ? `\n… +${bad.length - 20}` : '')
  throw new WorkbenchError(400, t(
    `앱 개발 주 대화는 명세와 문서만 올립니다. 아래 파일을 main의 모습으로 되돌리고, 코드는 하위 대화에 맡기세요\n\n${shown}`,
    `The app development main conversation submits only specs and documents. Restore these files to their version on main, and hand the code to a sub-conversation\n\n${shown}`,
  ))
}
