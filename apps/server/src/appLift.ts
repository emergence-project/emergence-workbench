/**
 * 하던 앱 고치기 작업을 클라우드에 넘기고 돌려받는 git과 PR (명세 167). appWorktree.ts가 부르고, 대화에 적는 일은 agentLift.ts가 한다.
 * - 넘기기: 커밋하지 않은 고침까지 모두 그 대화의 브랜치에 올리고 초안 PR에 정리한 글을 적는다. 끝나지 않은 코드라 올리기 전 검사는 돌리지 않는다.
 * - 저장소가 공개라, 새로 공개될 코드와 커밋 글과 정리한 글을 먼저 본다. 걸리면 아무것도 올리지 않는다.
 * - 작업 폴더는 지우지 않는다. 돌려받을 때는 빨리 감기만 한다: 안 되면 아무것도 바꾸지 않고 멈춘다.
 */
import { missingText } from './appSubmitText.js'
import { missingGuarded } from './appSyncMerge.js'
import { takenRecord, writeTaken } from './appTake.js'
import type { Gh } from './appWorktreeTidy.js'
import { markPushed, markTheirs, pushWork } from './appWorktreeRewind.js'
import { withSpecLine } from '@rw/core/contract/agentWork'
import { withoutNews } from './cloudNews.js'
import { prView } from './ghRest.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { z } from 'zod'

export interface LiftAsk {
  title: string
  /** 「## 진행」 칸으로 시작하는 정리한 글 */
  body: string
  /** 공개하면 안 되는 것이 글에 있으면 그 이름 (cloudLink.ts privateIn) */
  found(text: string): string | undefined
}
type PrRef = { number: number; url: string }
/** head = 올린 끝 커밋: 이보다 새 커밋이 와야 클라우드가 일한 것이다 */
export type Lifted = PrRef & { head: string }
interface Place { gh: Gh; at: string; prOf(): Promise<PrRef | undefined> }

/** diff에서 새로 들어가는 줄만. 「+++ 」 머리의 파일 이름도 새로 공개되므로 넣는다 */
const addedIn = (diff: string): string[] => diff.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1))
/** 시험과 문서에 쓰는 가짜 주소와 받는 사람이 없는 주소(커밋의 Co-Authored-By 줄)는 개인정보가 아니다 */
const EXAMPLE = /(?:[\w.+-]+@(?:[\w-]+\.)*(?:example\.(?:com|org|net)|users\.noreply\.github\.com)|(?<![\w.+-])no-?reply@[\w-]+(?:\.[\w-]+)+)\b/gi

/** 아직 GitHub에 없는 커밋(글과 코드)과 색인에서 새로 공개될 것 가운데 공개하면 안 되는 것의 이름과 자리. 그림 같은 이진 파일은 이름만 본다 */
async function leaked(dir: string, found: LiftAsk['found']): Promise<string | undefined> {
  const read = { timeout: GIT_TIMEOUT.read }, plain = ['--no-ext-diff', '--no-textconv', '--no-color', '--no-renames'], fresh = ['HEAD', '--not', '--remotes=origin']
  const words = await git(dir, ['log', '--format=%B', ...fresh], read)
  // --cc: main을 병합한 커밋은 손으로 고친 줄만 (main의 글은 이미 공개다)
  const diffs = [await git(dir, ['log', '--cc', '--format=', ...plain, ...fresh], read), await git(dir, ['diff', '--cached', ...plain, 'HEAD'], read)]
  const names = await git(dir, ['diff', '--cached', '--name-only', 'origin/main'], read)
  let file = ''
  for (const l of [...words.split('\n'), ...names.split('\n'), ...diffs.flatMap(addedIn)]) {
    if (l.startsWith('++ ')) file = l.slice(3).replace(/^b\//, '')
    const what = found(l.replace(EXAMPLE, ''))
    if (what) return file ? `${what} (${file})` : what
  }
  return undefined
}

const Draft = z.object({ body: z.string(), isDraft: z.boolean() })

/** 하던 것을 모두 올리고 초안 PR에 정리한 글을 적는다. 올리기 전에 실패하면 커밋과 색인을 그대로 되돌린다 */
export async function liftWork(x: Place, dir: string, branch: string, o: LiftAsk): Promise<Lifted> {
  const had = takenRecord(dir)
  if (had?.taken || had?.theirs) throw new WorkbenchError(409, t('이어받은 브랜치의 대화는 클라우드로 올리지 않습니다', 'A conversation that took over a branch does not move to the cloud'))
  const missing = await missingGuarded(dir)
  if (missing.length) throw new WorkbenchError(409, `${t('보호하는 파일이 작업 폴더에 없어 올리지 않았습니다', 'Nothing was pushed, because protected files are missing from the work folder')}. ${missingText(missing)}`)
  const head = await git(dir, ['rev-parse', 'HEAD'])
  let pushed = false
  try {
    await git(dir, ['add', '-A'])
    const what = o.found(o.title) ?? o.found(o.body.replace(EXAMPLE, '')) ?? await leaked(dir, o.found)
    if (what) throw new WorkbenchError(400, t(`${what}이(가) 있어 아무것도 올리지 않았습니다. 저장소가 공개라 올리면 공개됩니다. 빼고 다시 올리세요`, `Nothing was pushed: it has ${what}, and the repository is public. Remove it and try again`))
    const staged = (await git(dir, ['diff', '--cached', '--name-only'])).trim(), ahead = await git(dir, ['rev-list', '--count', 'origin/main..HEAD'])
    // 바뀐 것이 없으면 빈 커밋 하나: GitHub은 커밋이 없는 브랜치의 PR을 받지 않고, 정리한 글을 적을 곳은 PR뿐이다
    if (staged || ahead === '0') await git(dir, ['commit', '--quiet', '--allow-empty', '-m', `하던 일을 클라우드로 올림: ${o.title}`])
    await markTheirs(dir, branch)
    await pushWork(dir, branch)
    pushed = true
    await markPushed(dir, branch)
  } catch (e) {
    if (!pushed) await git(dir, ['reset', '--quiet', head]).catch(() => undefined)
    throw e
  }
  const [mine, theirs] = [await git(dir, ['rev-parse', 'HEAD']), (await git(dir, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`])).split('\t')[0]]
  if (mine !== theirs) throw new WorkbenchError(502, t('올린 커밋이 GitHub에 있는지 확인하지 못했습니다', 'Could not confirm the pushed commit on GitHub'))
  const body = had?.link ? withSpecLine(o.body, had.link) : o.body
  let pr = await x.prOf(), hold: number | undefined
  if (pr) {
    const now = Draft.parse(await prView(x.gh, x.at, pr.number, 'body,isDraft')), old = had?.claim ? '' : withoutNews(now.body)
    await x.gh(x.at, ['api', '-X', 'PATCH', `repos/{owner}/{repo}/pulls/${pr.number}`, '-f', `body=${old ? `${body}\n\n${old}` : body}`])
    // 사용자가 초안으로 두라고 한 PR이면 그 표시를 잇는다. 사용자가 그 뒤 초안을 풀었으면 여기서 돌린 초안은 앱의 것이다
    if (now.isDraft) { if (had?.hold === pr.number) hold = pr.number } else await x.gh(x.at, ['pr', 'ready', String(pr.number), '--undo'])
  } else {
    await x.gh(x.at, ['pr', 'create', '--draft', '--base', 'main', '--head', branch, '--title', o.title, '--body', body])
    pr = await x.prOf()
    if (!pr) throw new WorkbenchError(500, t('PR을 열었는지 확인하지 못했습니다', 'Could not confirm the PR was opened'))
  }
  // lifted: 돌아온 뒤 이 폴더에서 확인한 커밋만 합친다. 초안은 합칠 때 푼다 (appTake.ts readyToMerge)
  writeTaken(dir, { branch, taken: false, pr: pr.number, lifted: true, ...(hold !== undefined && { hold }), ...(had?.link && { link: had.link }), ...(had?.install && { install: true }) })
  return { ...pr, head: mine }
}

/** 클라우드의 커밋을 있던 작업 폴더로 빨리 감기로 받는다 */
export async function takeBack(dir: string, branch: string): Promise<void> {
  const stop = (why: string) => new WorkbenchError(409, `${why} ${t('작업 폴더는 그대로 두었습니다', 'The work folder was left as it is')}`)
  if (await git(dir, ['status', '--porcelain'])) throw stop(t('작업 폴더에 올린 뒤 고친 것이 있어 클라우드의 커밋을 받지 않았습니다.', 'The work folder changed after it moved to the cloud, so the cloud commits were not brought in.'))
  await git(dir, ['fetch', '--quiet', '--no-tags', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`])
  await git(dir, ['merge', '--ff-only', '--quiet', `refs/remotes/origin/${branch}`]).catch(() => { throw stop(t('클라우드가 올린 커밋에서 이어지지 않는 커밋을 올려 빨리 감기로 받을 수 없습니다.', 'The cloud pushed commits that do not continue from the work folder, so they cannot be fast-forwarded.')) })
  if (await git(dir, ['status', '--porcelain'])) throw new WorkbenchError(409, t('클라우드의 커밋을 받았지만 쓰지 못한 파일이 있습니다. 작업 폴더에서 git status를 보세요', 'The cloud commits came in, but some files could not be written. See git status in the work folder'))
  const r = takenRecord(dir)
  // 꾸러미 목록이 바뀌었을 수 있다: 다음 차례 앞에 다시 깐다
  if (r) writeTaken(dir, { ...r, install: true })
}
