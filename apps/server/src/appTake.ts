/**
 * 명세를 맡거나 이미 있는 브랜치를 이어받아 앱 고치기 작업 폴더를 여는 일 (명세 133 PR 4). appWorktree.ts가 부른다.
 * - 맡으면 빈 커밋 하나로 초안 PR을 먼저 연다: 앱 안팎과 다른 컴퓨터가 모두 보는 표시가 이것뿐이다.
 * - 이어받으면 GitHub의 그 브랜치에서 작업 폴더를 만든다. 다른 대화나 작업 폴더가 그 브랜치를 쓰는 중이면 거절한다.
 * - 도중에 실패하면 만든 것(폴더 · 기록 · 새로 올린 브랜치)을 모두 치운다. GitHub이 빈 커밋의 PR을 받지 않아도 반쯤 된 것이 남지 않는다.
 * - 브랜치와 PR은 작업 폴더 밖의 기록(TakenRecord)에 적는다: 대화가 다시 시작해도 같은 브랜치이고, 에이전트의 폴더에 적힌 것을 믿지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { specLinkOf, withSpecLine, type SpecLink } from '@rw/core/contract/agentWork'
import { dropClone, isClone, makeClone, sweepHalves } from './appClone.js'
import { isOurs, markPushed } from './appWorktreeRewind.js'
import type { Gh } from './appWorktreeTidy.js'
import { orRest, prView } from './ghRest.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import { withRepoLock } from './repoLock.js'
import { parseWorktrees } from './repoStatus.js'
import { WorkbenchError } from './workbench.js'

/** branch = 이 대화의 브랜치, taken = 전부터 있던 브랜치를 이어받음, pr = 앱이 열었거나 이어받은 PR, claim = 그 PR의 제목과 설명이 아직 앱이 쓴 자리 표시, install = 첫 차례에 꾸러미를 깐다, theirs = 초안을 여는 사이에 다른 이가 연 PR: 제목과 설명을 바꾸지 않는다, lifted = 하던 것을 클라우드로 올렸다 (명세 167, appLift.ts): 밖에서 커밋이 더해진다, hold = 사용자가 초안으로 두라고 한 PR (app_submit의 draft): 그 초안은 앱이 풀지 않는다 */
const TakenRecord = z.object({
  // git 인자와 올릴 자리로 쓰인다: 적을 때 본 것을 읽을 때도 다시 본다
  branch: z.string().refine((b) => takeable(b)), taken: z.boolean(), pr: z.number().int().optional(), claim: z.boolean().optional(), install: z.boolean().optional(), theirs: z.boolean().optional(), lifted: z.boolean().optional(), hold: z.number().int().optional(),
  link: z.object({ spec: z.string(), unit: z.string().optional() }).optional(),
})
export type TakenRecord = z.infer<typeof TakenRecord>

/** 기록의 자리: 작업 폴더들(<설정 폴더>/agent-worktrees) 옆의 <설정 폴더>/agent-branches/<대화>.json */
const recordFile = (dir: string) => path.join(path.dirname(path.dirname(dir)), 'agent-branches', `${path.basename(dir)}.json`)
/** 없으면 undefined. 있는데 읽지 못하면 던진다: 다른 브랜치로 조용히 시작하지 않게 */
export function takenRecord(dir: string): TakenRecord | undefined {
  const file = recordFile(dir)
  return fs.existsSync(file) ? TakenRecord.parse(JSON.parse(fs.readFileSync(file, 'utf8'))) : undefined
}
export function writeTaken(dir: string, r: TakenRecord): void {
  const file = recordFile(dir)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(r))
  fs.renameSync(`${file}.tmp`, file)
}
export const dropTaken = (dir: string): void => fs.rmSync(recordFile(dir), { force: true })
/** 사용자가 이 PR을 초안으로 두라고 했다 (1/2 피드백 「app_submit」). 앱이 맡지 않은 PR도 적는다: 나중에 클라우드로 올리면 앱이 맡은 PR이 된다 */
export const holdDraft = (dir: string, branch: string, pr: number): void => writeTaken(dir, { ...(takenRecord(dir) ?? { branch, taken: false }), hold: pr })
/** 사용자가 GitHub에서 초안을 풀었다: 표시가 남아, 나중에 앱이 다시 연 초안까지 막지 않게 지운다 */
export function dropHold(dir: string): void {
  const r = takenRecord(dir)
  if (r?.hold === undefined) return
  const { hold: _h, ...rest } = r
  writeTaken(dir, rest)
}

/** 이어받을 수 있는 이름: 에이전트의 브랜치만 (main이나 사람의 브랜치에 올리지 않게). git 인자로도 쓰이므로 글자를 가린다 */
const BRANCH = /^(?:claude|codex|gemini|agy)\/[\w][\w./-]*$/
export const takeable = (branch: string): boolean => BRANCH.test(branch) && !/\.\.|\/\/|\/\.|\.lock(?:\/|$)|[./]$/.test(branch)

const OpenPrs = z.array(z.object({ number: z.number().int(), url: z.string(), title: z.string(), isCrossRepository: z.boolean() }))
/** 이 저장소의 그 브랜치에서 연 열린 PR. fork의 같은 이름 브랜치는 뺀다 (gh의 --head는 이름만 본다) */
const openPr = async (gh: Gh, root: string, branch: string): Promise<{ number: number; url: string; title: string } | undefined> => {
  const one = OpenPrs.parse(JSON.parse(await gh(root, ['pr', 'list', '--state', 'open', '--head', branch, '--json', 'number,url,title,isCrossRepository']))).find((p) => !p.isCrossRepository)
  return one && { number: one.number, url: one.url, title: one.title }
}

const stderrLine = (e: unknown): string => {
  const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
  return (typeof err === 'string' && err.trim() ? err : e instanceof Error ? e.message : String(e)).trim().split('\n')[0]!.slice(0, 200)
}

/** 그 브랜치를 쓰는 곳이 있으면 그 폴더 이름: 저장소의 worktree(앱 폴더 자신도)와 다른 대화의 clone. HEAD를 옮겨 둔 대화도 제 기록의 브랜치를 쓰는 것으로 본다 */
async function heldBy(root: string, base: string, branch: string, own: (dir: string) => string): Promise<string | undefined> {
  const list = await git(root, ['worktree', 'list', '--porcelain'], { timeout: GIT_TIMEOUT.read })
  // parseWorktrees는 첫째 줄(저장소 자신)을 뺀다: 앱 폴더가 그 브랜치에 있어도 쓰는 중이다
  const tree = parseWorktrees(`worktree -\n\n${list}`).find((w) => !w.missing && w.branch === branch)
  if (tree) return path.basename(tree.dir)
  for (const n of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const dir = path.join(base, n)
    if (n.startsWith('.') || !isClone(dir)) continue
    if ((takenRecord(dir)?.branch ?? own(dir)) === branch) return n
    if ((await git(dir, ['symbolic-ref', '--short', '-q', 'HEAD'], { timeout: GIT_TIMEOUT.read }).catch(() => '')) === branch) return n
  }
  return undefined
}

export interface OpenAsk {
  /** 이어받을 브랜치. 없으면 origin/main에서 이 대화의 새 브랜치 */
  branch?: string
  /** 맡을 명세: 열린 PR이 없으면 초안 PR을 연다. title은 PR의 제목 */
  claim?: { link: SpecLink; title: (spec: string) => string; body: string }
}
export interface Opened { dir: string; branch: string; pr?: { number: number; url: string } }

/** 작업 폴더를 연다. use = 다 열린 뒤 대화를 만드는 일: 여기서 던져도 모두 되돌린다 */
export async function openTaken<T>(x: { root: string; base: string; gh: Gh; own: (dir: string) => string }, id: string, o: OpenAsk, use: (at: Opened) => Promise<T>): Promise<T> {
  const { root, base, gh } = x
  const dir = path.join(base, id), taken = o.branch !== undefined, branch = o.branch ?? x.own(dir)
  if (taken && !takeable(branch)) throw new WorkbenchError(400, t(`이어받을 수 없는 브랜치입니다: ${branch}`, `This branch cannot be taken over: ${branch}`))
  await withRepoLock(root, async () => {
    if (fs.existsSync(dir) || takenRecord(dir)) throw new WorkbenchError(409, t('이 대화의 작업 폴더가 이미 있습니다', 'This conversation already has a work folder'))
    fs.mkdirSync(base, { recursive: true })
    sweepHalves(base)
    if (taken) {
      const who = await heldBy(root, base, branch, x.own)
      if (who) throw new WorkbenchError(409, t(`다른 대화나 작업 폴더가 이 브랜치에서 일하는 중이라 열지 않았습니다: ${branch} (${who})`, `Another conversation or work folder is working on this branch, so it was not opened: ${branch} (${who})`))
      if (!(await git(root, ['ls-remote', '--heads', 'origin', `refs/heads/${branch}`]))) throw new WorkbenchError(404, t(`GitHub에 그 브랜치가 없습니다: ${branch}`, `No such branch on GitHub: ${branch}`))
    }
    await git(root, ['fetch', 'origin', 'main'])
    await makeClone(root, dir, branch, taken ? branch : undefined)
    try { writeTaken(dir, { branch, taken, install: true, ...(o.claim && { link: o.claim.link }) }) } catch (e) { dropClone(dir); throw e }
  })
  /** made = 새 브랜치를 올렸다, opened = 이어받은 브랜치에서 초안 PR을 열었다 (되돌릴 것) */
  let made = false, opened: number | undefined
  try {
    let pr: { number: number; url: string } | undefined = taken ? await openPr(gh, root, branch) : undefined
    if (o.claim) {
      const { link } = o.claim, text = await git(dir, ['show', `HEAD:${link.spec}`]).catch(() => undefined)
      if (text === undefined) throw new WorkbenchError(404, t(`그 명세가 없습니다: ${link.spec}`, `No such spec: ${link.spec}`))
      if (!pr) {
        const ahead = await git(dir, ['rev-list', '--count', 'origin/main..HEAD'])
        // 이어받을 것이 없는 브랜치에는 빈 커밋을 올리지 않는다: 거절당하면 남의 브랜치에 남는다
        if (taken && ahead === '0') throw new WorkbenchError(409, t(`이 브랜치에는 이어받을 것이 없습니다. 명세를 새로 맡으세요: ${branch}`, `This branch has nothing to take over. Take the spec anew: ${branch}`))
        const title = o.claim.title(text)
        if (!taken) {
          await git(dir, ['commit', '--quiet', '--allow-empty', '-m', `명세를 맡음: ${title}`])
          await git(dir, ['push', 'origin', `HEAD:refs/heads/${branch}`])
          made = true
        }
        const d = await draftPr(gh, root, branch, title, withSpecLine(o.claim.body, link))
        pr = d.pr
        // 다른 이가 연 PR이면 이어받은 것으로 본다: 되돌릴 때 닫지 않고(브랜치를 지우면 함께 닫힌다) 제목과 설명도 바꾸지 않는다
        if (!d.own) made = false
        else if (taken) opened = pr.number
        writeTaken(dir, { branch, taken, install: true, link, pr: pr.number, ...(d.own ? { claim: true } : { theirs: true }) })
      }
    }
    // 이어받은 PR의 제목과 설명은 앞 에이전트가 쓴 것이라 claim이 아니다
    if (pr && !takenRecord(dir)?.pr) writeTaken(dir, { branch, taken, install: true, pr: pr.number, ...(o.claim && { link: o.claim.link }) })
    if (made) await markPushed(dir, branch)
    return await use({ dir, branch, ...(pr && { pr: { number: pr.number, url: pr.url } }) })
  } catch (e) {
    // 새로 올린 브랜치를 지우면 거기서 연 초안 PR도 GitHub이 닫는다. 이어받은 브랜치는 건드리지 않는다
    const left = made ? await git(dir, ['push', 'origin', '--delete', branch]).then(() => '', () => t(`GitHub에 만든 브랜치를 지우지 못했습니다. 직접 지워 주세요: ${branch}`, `The branch made on GitHub could not be deleted. Delete it yourself: ${branch}`))
      : opened !== undefined ? await gh(root, ['pr', 'close', String(opened)]).then(() => '', () => t(`연 초안 PR #${opened}을 닫지 못했습니다. 직접 닫아 주세요`, `The draft pull request #${opened} could not be closed. Close it yourself`)) : ''
    await withRepoLock(root, async () => { if (isClone(dir)) dropClone(dir); dropTaken(dir) })
    if (!left) throw e
    throw new WorkbenchError(e instanceof WorkbenchError ? e.status : 502, `${e instanceof Error ? e.message : String(e)} ${left}`)
  }
}

/** own = 앱이 연 PR. 만들기가 실패했는데 열린 PR이 있으면, 앱이 보낸 제목일 때만 앱의 것이다 */
async function draftPr(gh: Gh, root: string, branch: string, title: string, body: string): Promise<{ pr: { number: number; url: string }; own: boolean }> {
  let refused: unknown
  try { await gh(root, ['pr', 'create', '--draft', '--base', 'main', '--head', branch, '--title', title, '--body', body]) } catch (e) { refused = e }
  // 만든 뒤 응답만 잃었을 수 있다: 거절로 보기 전에 한 번 찾아본다
  const pr = await openPr(gh, root, branch).catch(() => undefined)
  if (pr) return { pr, own: refused === undefined || pr.title === title }
  throw new WorkbenchError(502, refused
    ? t(`GitHub이 초안 PR을 열지 않아 명세를 맡지 않았습니다: ${stderrLine(refused)}`, `GitHub did not open the draft pull request, so the spec was not taken: ${stderrLine(refused)}`)
    : t('초안 PR을 열었는지 확인하지 못해 명세를 맡지 않았습니다', 'Could not confirm the draft pull request, so the spec was not taken'))
}

/**
 * 맡거나 이어받은 PR에 에이전트가 쓴 제목과 설명을 넣는다: 앱이 쓴 자리 표시를 바꾸고, 멈추기 전에 「남은 일」을 적어 넘겨줄 수 있게. 맡은 명세의 줄은 그대로 둔다.
 * 그 밖의 PR은 전처럼 처음 연 때의 제목과 설명을 둔다
 */
export async function describePr(gh: Gh, root: string, dir: string, pr: number, o: { title: string; body: string }): Promise<void> {
  const r = takenRecord(dir)
  if (!r || r.pr !== pr || r.theirs) return
  try {
    await gh(root, ['api', '-X', 'PATCH', `repos/{owner}/{repo}/pulls/${pr}`, '-f', `title=${o.title}`, '-f', `body=${r.link ? withSpecLine(o.body, r.link) : o.body}`])
  } catch (e) { throw new WorkbenchError(502, t(`올렸지만 PR #${pr}의 제목과 설명을 바꾸지 못했습니다. app_submit을 다시 부르세요: ${stderrLine(e)}`, `Pushed, but the title and body of PR #${pr} could not be updated. Call app_submit again: ${stderrLine(e)}`)) }
  if (r.claim) { const { claim: _c, ...rest } = r; writeTaken(dir, rest) }
}

/** 합치기 바로 앞에 읽는 PR의 모습 */
const Ready = z.object({ headRefOid: z.string(), isDraft: z.boolean(), changedFiles: z.number().optional(), isCrossRepository: z.boolean() })
/**
 * 고위험 관문을 지난 뒤, 합치기 바로 앞 (appWorktree.ts merge가 부른다, 명세 133 PR 4): 끝 커밋이 관문이 본 그 커밋이고 바뀐 파일이 있어야 한다. 초안이면 앱이 열었거나 이어받은 PR만 푼다. 사용자가 초안으로 두라고 한 것(hold)은 풀지 않는다
 * (그 밖의 초안은 전에도 GitHub이 합치기를 거절했다: 누가 아직 합치지 말라고 둔 것일 수 있다). 여기서는 막기만 더하고, 관문이 막은 것을 지나가게 하지 않는다.
 * 이어받은 브랜치(클라우드의 결과도, 명세 154)와 클라우드로 올렸던 브랜치(명세 167)는 끝 커밋이 이 작업 폴더의 커밋이거나 여기서 올린 커밋이어야 한다: 처음 만든 곳이 계속 올릴 수 있다.
 * 돌려주는 것 = 여기서 초안을 풀었나
 */
export async function readyToMerge(gh: Gh, root: string, dir: string, number: number, head: string): Promise<boolean> {
  const v = Ready.parse(await prView(gh, root, number, 'headRefOid,isDraft,isCrossRepository,changedFiles'))
  if (v.headRefOid !== head) throw new WorkbenchError(409, t(`확인하는 사이에 PR이 바뀌어 합치지 않았습니다 (#${number}). 다시 부르세요`, `The pull request changed while it was being checked, so it was not merged (#${number}). Call again`))
  const r = takenRecord(dir)
  if ((r?.taken || r?.lifted) && !(await isOurs(dir, r.branch, head))) throw new WorkbenchError(409, t(`PR #${number}의 끝 커밋(${head.slice(0, 8)})이 이 작업 폴더에서 확인한 커밋이 아니라 합치지 않았습니다. 이 폴더에만 있는 커밋은 app_submit으로 올리세요. 다른 곳에서 올린 커밋이면 git fetch origin ${r.branch} 뒤 git merge FETCH_HEAD로 가져와, 바뀐 코드를 읽고 시험한 다음 다시 부르세요`, `The last commit of pull request #${number} (${head.slice(0, 8)}) is not the one checked in this work folder, so it was not merged. If this folder has commits of its own, push them with app_submit. If the commit was pushed elsewhere, bring it with git fetch origin ${r.branch} and git merge FETCH_HEAD, read and test the change, and call again`))
  if (v.isCrossRepository) throw new WorkbenchError(409, t(`다른 저장소(fork)에서 연 PR이라 합치지 않았습니다 (#${number})`, `This pull request comes from another repository (a fork), so it was not merged (#${number})`))
  if (!v.changedFiles) throw new WorkbenchError(409, t(`바뀐 파일이 없는 PR은 합치지 않습니다 (#${number})`, `A pull request with no changed files is not merged (#${number})`))
  if (!v.isDraft) { dropHold(dir); return false }
  // hold: 앱이 맡은 PR이라도 사용자가 초안으로 두라고 했으면 사용자가 GitHub에서 풀 때까지 합치지 않는다
  if (r?.pr !== number || r.hold === number) throw new WorkbenchError(409, t(`초안 PR이라 합치지 않았습니다 (#${number}). GitHub에서 초안을 푼 뒤 다시 부르세요`, `This pull request is a draft, so it was not merged (#${number}). Mark it ready on GitHub and call again`))
  // 초안을 푸는 것은 GraphQL에만 있다: 한도가 찼으면 풀리는 때를 알린다
  await orRest(gh, root, () => gh(root, ['pr', 'ready', String(number)]))
  return true
}

/** 열린 PR 하나 (이 저장소의 브랜치에서 연 것만) */
export interface OpenPr { number: number; title: string; url: string; branch: string; draft: boolean; created: string; updated: string; files: string[]; link?: SpecLink }
const Listed = z.array(z.object({
  number: z.number().int(), title: z.string(), url: z.string(), body: z.string(), headRefName: z.string(), isDraft: z.boolean(), isCrossRepository: z.boolean(), createdAt: z.string(), updatedAt: z.string(),
  files: z.array(z.object({ path: z.string() })),
}))
/** 저장소가 공개라 누구나 fork에서 PR을 열 수 있다: fork의 PR은 명세를 맡은 것으로 보지 않는다 */
export async function openPrs(gh: Gh, root: string): Promise<OpenPr[]> {
  const raw = Listed.parse(JSON.parse(await gh(root, ['pr', 'list', '--state', 'open', '--limit', '200', '--json', 'number,title,url,body,headRefName,isDraft,isCrossRepository,createdAt,updatedAt,files'])))
  return raw.filter((p) => !p.isCrossRepository).map((p) => {
    const link = specLinkOf(p.body)
    return { number: p.number, title: p.title, url: p.url, branch: p.headRefName, draft: p.isDraft, created: p.createdAt, updated: p.updatedAt, files: p.files.map((f) => f.path), ...(link && { link }) }
  })
}
