/**
 * 앱 문서에서 사용자가 고친 것 하나(일)의 기록과, 그 일로 여는 PR의 글 (명세 133 PR 5, appDocsWrite.ts에서 나눔). 고위험: 저절로 합치는 길의 한쪽이다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { answerSpec, answerTodo, approvalLine, approvalMarks, docHunks, docWay, hasChange, isRecord, joinJudged, judgedIn, judgedLines, lockOf, lockSettings, mergeDoc, oneLineWords, pressedLine, privateIn, PROTECTED_LIST_FILE, protectedPaths, publicResult, readSpecDoc, readTodo, replayMarks, sameChanges, sameSpec, savedByUser, setFront, setLocked, settleTalk, TALK_SET, TODO_FILE, withoutMarks, type JudgedOn, type SpecDoc } from '@rw/core'
import type { Chat, NewChatBody, OpenedBy } from '@rw/core/contract/agentChats'
import type { AppDocWrite, AppDocWritten } from '@rw/core/contract/appDocs'
import type { SpecClaims } from '@rw/core/contract/appSpecs'
import { z } from 'zod'
import { writePlace } from './agentPlaces.js'
import type { DocNow } from './appDocs.js'
import { approvedLine, DOC_PR, savedLine, sha256 } from './approvedText.mjs'
import type { AppWork } from './appWorktree.js'
import { prView } from './ghRest.js'
import { gitBuffer, git, GIT_TIMEOUT } from './git.js'
import type { Gh } from './appWorktreeTidy.js'
import { writeIn } from './gitBox.js'
import { highRiskFiles } from './highRisk.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export const Note = z.object({ text: z.string(), /** 물음에 답한 명세의 앞뒤 글: 전할 때 받는 대화의 폴더에도 적는다 (appDocsFolder.ts) */ put: z.object({ before: z.string(), after: z.string() }).optional(), /** 맡은 대화가 없으면 새 대화를 연다 (답) */ open: z.boolean(), /** 답한 할 일: 그 할 일을 맡은 대화에 보낸다 */ todo: z.object({ id: z.string(), title: z.string() }).optional(), /** main에 합친 뒤에만 전한다 (승인): 합치지 못하면 전하지 않는다 */ merged: z.boolean().optional(), /** 앱 밖 에이전트의 초안에 한 답: 대화가 아니라 그 PR의 댓글로 남긴다. mark = 같은 댓글을 두 번 달지 않게 댓글에 넣는 표시 */ pr: z.object({ number: z.number(), mark: z.string(), /** 달지 못한 횟수와 마지막으로 해 본 때: 다시 보내는 사이를 벌린다 */ tried: z.number().optional(), at: z.string().optional() }).optional() })
const Gave = z.array(z.object({ chat: z.string(), before: z.string(), after: z.string() }))
export const Job = z.object({
  id: z.string(), path: z.string(), from: z.string().nullable(), title: z.string(), locked: z.boolean(),
  files: z.record(z.string(), z.object({ before: z.string(), after: z.string() })),
  state: z.enum(['queued', 'opening', 'waiting', 'briefing', 'blocked', 'changed', 'told', 'merged']),
  did: z.array(z.enum(['save', 'approve', 'cancel', 'answer', 'done', 'add', 'idea', 'front', 'words', 'undo', 'compare', 'confirm', 'reject', 'repick', 'reopen', 'review', 'lock', 'unlock'])),
  /** PR 설명의 줄들과 허락 줄에 적을 말 */
  lines: z.array(z.string()), permits: z.array(z.string()), notes: z.array(Note),
  dir: z.string(), branch: z.string(),
  /** 마지막에 올린 글들의 해시. 지금 글과 다르면 다시 올린다 */
  pushed: z.string().nullable(), pr: z.object({ number: z.number(), url: z.string() }).nullable(),
  error: z.string().nullable(), chat: z.string().nullable(), at: z.string(),
  /** 합친 글을 이 컴퓨터가 받았다: 이제 main의 글을 그대로 보인다 */
  landed: z.boolean().default(false),
  /** 다섯 칸이 승인한 글에서 사용자의 저장만큼만 달라진 글들: PR에 그 칸의 해시를 적는다 (appDocsApproval.ts savedLine). 다른 것이 섞이면 뺀다 */
  saved: z.array(z.string()).default([]),
  /** 사용자가 「승인」을 누른 글들과 그때 다섯 칸의 해시(누른 뒤 사용자가 고쳐 저장했으면 그 글의 것): PR에 적는다 (appDocsApproval.ts approvedLine). 남의 고침이 섞이면 해시가 맞지 않아 세지 않는다 */
  approved: z.record(z.string(), z.string()).default({}),
  /** 사용자가 화면에서 누른 「확인함」(조건의 글의 해시와 날짜)과 거둔 것(null): PR에 적어야 확인으로 센다 (core pressedLine) */
  pressed: z.record(z.string(), z.object({ sum: z.string(), date: z.string() }).nullable()).default({}),
  /** 사용자가 화면에서 글을 저장해 다르게 정한 판단(그 글의 판단 번호 → 말의 해시와 날짜)과 거둔 것(null). 그 저장에서만 적는다: 글에서 짐작하면 에이전트가 낸 글의 줄도 사용자의 말이 된다 (core judgedLines) */
  judged: z.record(z.string(), z.object({ sum: z.string(), date: z.string() }).nullable()).default({}),
  /** 「다시 열기」로 `archive/`에서 꺼내 옮길 자리 */
  opened: z.string().nullable().default(null),
  /** 「잠금」 스위치로 연 일: 잠글(on) 글이나 풀 글들. 바꿀 글은 올리기 전에 main의 목록에서 다시 만든다 */
  lock: z.object({ on: z.boolean(), paths: z.array(z.string()) }).nullable().default(null),
  /** PR을 보는 사이를 벌리는 데 쓴다: 이 상태가 된 때 · 마지막으로 본 때 · 이레가 지나 그만 봄 */
  since: z.string().default(''), looked: z.string().default(''), stopped: z.boolean().default(false),
  /** 「다시 시도」: ask = 떨어진 검사가 있으면 다시 돌린다, 시각 = 그때 다시 돌렸다, no = 다시 돌리지 못했다 */
  rerun: z.string().default(''),
  /** 답을 전한 대화들과 그때 바꾼 글: main에 가지 못하면 도로 뺀다 (appDocsFolder.ts takeBack) */
  gave: Gave.default([]),
})
export type Job = z.infer<typeof Job>
export const Store = z.object({ jobs: z.array(Job), /** 할 일 · 답을 맡은 대화: 할 일 id나 글의 경로 → 대화 id */ takes: z.record(z.string(), z.string()), /** 명세 → main에서 마지막으로 본 승인 줄. 대화에서 말로 한 승인을 한 번만 알리는 데 쓴다 (appDocsWrite.ts spoken). 없으면 아직 본 적이 없다 */ approved: z.record(z.string(), z.string()).optional(), /** 대화의 초안에 한 승인: 글 → 누른 때 다섯 칸의 해시. 그 글이 main에 들어오면 앱이 기록을 적고 지운다 (appDocsWrite.ts recordTold) */ told: z.record(z.string(), z.string()).optional(),
  /** main에 가지 못한 답: 새 main에서 정말 없는지 본 뒤에야 전한 대화의 폴더에서 뺀다. 보지 못하면 남겨 두고 다시 본다. 일이 지워져도 남는다 (appDocsFolder.ts takeBack) */
  backs: z.array(z.object({ path: z.string(), gave: Gave, since: z.string(), looked: z.string() })).optional() })
export type Did = Job['did'][number]
/** 앱 문서가 보는 대화의 칸 */
export type DocChat = Pick<Chat, 'id' | 'state' | 'items' | 'merged'>
/** 앱 문서가 쓰는 대화의 일 */
export interface DocChats {
  get(id: string): DocChat
  send(id: string, m: { text: string }): unknown
  create(b: NewChatBody, link?: { typed?: boolean; openedBy?: OpenedBy; opened?: { id: string; dir: string; branch: string; pr?: { number: number; url: string }; diffSeen: Record<string, string> } }): DocChat
  specClaims(): Promise<SpecClaims>
}

export const jobTitle = (cur: DocNow): string => (cur.doc ? (typeof cur.doc.title === 'string' ? cur.doc.title : cur.doc.title.ko) : cur.path)
/** 새로 한 일 하나. cur = 이름을 가져올 글 */
export const newJob = (at: Pick<Job, 'id' | 'dir' | 'branch' | 'at'>, p: string, cur: DocNow | null, o: { locked: boolean; chat: string | null }): Job => ({
  ...at, path: p, from: cur?.source?.id ?? null, title: cur ? jobTitle(cur) : p, locked: o.locked, files: {}, state: 'queued', did: [], lines: [], permits: [], notes: [], pushed: null, pr: null, error: null, chat: o.chat, landed: false, saved: [], approved: {}, pressed: {}, judged: {}, opened: null, lock: null, since: '', looked: '', stopped: false, rerun: '', gave: [],
})

/** 앱이 견준 결과나 확인한 결과를 적는 일: 사용자가 한 것이 아니라 잃을 말이 없다 */
export const byApp = (j: Job) => j.did.every((x) => x === 'compare' || x === 'review')
/** PR 없이 맡긴 대화만 적힌 일은 보낼 이도 볼 PR도 없어 멈춘다 (12/25 전에 적힌 것에 있다): 앱이 PR을 연다 */
export const unstick = (j: Job): Job => (j.chat && !j.pr && !['told', 'changed', 'merged'].includes(j.state) ? { ...j, chat: null, state: 'opening', looked: '', stopped: false } : j)
/** 완료의 확인에서 적는 일: 앱의 PR로만 가고, 앞의 글로 되돌리는 대신 「다시 고르기」로 고친다 */
const MARKS: readonly Did[] = ['confirm', 'reject', 'repick', 'reopen', 'review']
export const onlyMarks = (j: Job) => j.did.length > 0 && j.did.every((x) => MARKS.includes(x))
/** 이 일을 그새 바뀐 글(now)에 얹은 글. 확인만 적은 일은 그 조건이 그대로일 때만 얹는다. 얹지 못하면 null */
export const onto = (j: Job, f: { before: string; after: string }, now: string): string | null => {
  if (now === f.before) return f.after
  if (onlyMarks(j)) return j.opened ? null : replayMarks(f.before, f.after, now)
  const m = mergeDoc(f.before, f.after, now)
  return m.missed.length ? null : m.text
}
export const canUndo = (j: Job) => !j.lock && !j.did.some((x) => MARKS.includes(x))
/** 버린 일에서 편집기로 돌려줄 글. 함께 적은 확인은 뺀다: 버린 확인의 줄이 편집기의 글에 섞여 다시 저장되지 않게 */
export const mineOf = (j: Job, f: { before: string; after: string }): string => (canUndo(j) ? f.after : withoutMarks(f.before, f.after))

/** 견준 결과를 적는 PR의 제목 끝 */
export const COMPARED_TITLE = '견준 결과를 적음'
/** 확인 대화의 결과를 적는 PR의 제목 끝 */
export const REVIEWED_TITLE = '확인한 결과를 적음'
/** 잠금을 푸는 PR의 제목 끝. 앱만 적을 수 있는 제목이라(guardDocs), 일의 기록이 없어도 이것으로 알아본다 */
export const UNLOCKED_TITLE = '잠금을 풂'
const unlocks = (title: string) => title.startsWith(DOC_PR) && title.trimEnd().endsWith(`」 ${UNLOCKED_TITLE}`)
const REGULAR = 0o170000
/** 고칠 수 있는 자리: 저장소 안의 보통 파일. 링크나 폴더 밖이면 던진다 */
export function safeFile(dir: string, rel: string): string {
  const file = path.join(dir, rel), bad = () => new WorkbenchError(400, t(`고칠 수 없는 자리입니다: ${rel}`, `This place cannot be edited: ${rel}`))
  if (path.isAbsolute(rel) || rel.split(/[/\\]/).some((s) => s === '..' || s === '.' || s === '' || s === '.git') || !writePlace(dir, [file])) throw bad()
  let st: fs.Stats
  try { st = fs.lstatSync(file) } catch { throw bad() }
  if (!st.isFile() || (st.mode & REGULAR) !== 0o100000 || fs.realpathSync(file) !== path.join(fs.realpathSync(dir), rel)) throw bad()
  return file
}
/** 고친 글들을 작업 폴더에 적는다 */
export async function writeOut(dir: string, j: Job): Promise<void> {
  for (const [p, f] of Object.entries(j.files)) {
    if (!j.opened || p !== j.path) { safeFile(dir, p); await writeIn(dir, p, f.after); continue }
    // 「다시 열기」: `archive/`에서 꺼내 옮긴다. 두 번째로 올릴 때는 이미 옮겨 있다
    if (fs.existsSync(path.join(dir, p))) fs.rmSync(safeFile(dir, p))
    await writeIn(dir, j.opened, f.after)
    safeFile(dir, j.opened)
  }
}
export const digest = (j: Job) => sha256(Object.entries(j.files).sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, f]) => `${p}\0${f.after}`).join('\0'))
export const messageOf = (e: unknown) => {
  const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
  return (typeof err === 'string' && err.trim() ? err.trim() : e instanceof Error ? e.message : String(e)).slice(0, 1000)
}
/** 받은 글 위에 고침을 얹는다. but = 얹지 않을 일 (그 일이 얹힐 글을 볼 때) */
export const overlay = (jobs: Job[], p: string, text: string, from: string | null, but?: Job): string => {
  let out = text
  // 합친 글은 이 컴퓨터가 새 main을 받을 때까지 얹어 둔다
  for (const j of jobs) {
    const f = j.files[p]
    if (!f || j === but || j.landed || j.state === 'changed' || j.from !== from) continue
    if (out === f.before) out = f.after
    else if (j.state !== 'merged' && (j.state !== 'told' || byComment(j)) && out !== f.after) out = onto(j, f, out) ?? out
  }
  return out
}
/** 화면에 주는 꼴 */
export const wireOf = (j: Job, jobs: Job[]): AppDocWrite => ({
  id: j.id, path: j.path, files: Object.keys(j.files), state: j.state, did: j.did, locked: j.locked, highRisk: highRiskFiles(Object.keys(j.files)).length > 0, pr: j.pr, error: j.error, chat: j.chat, at: j.at, ...(j.from && { from: j.from }),
  undo: j.state === 'merged' && canUndo(j) && !jobs.some((x) => x !== j && x.at > j.at && x.path in j.files), ...(j.lock && { lock: { ...j.lock, landed: j.landed } }),
})
export const diffOf = (a: string, b: string) => docHunks(a, b).map((h) => [...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].join('\n')).join('\n…\n')
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
/** PR을 다시 보기까지: 처음 30분은 부를 때마다, 하루까지는 10분, 그 뒤는 한 시간에 한 번. 이레가 지나면 그만 본다 */
export const gapOf = (age: number) => (age < 30 * MIN ? 0 : age < DAY ? 10 * MIN : HOUR)
export const STOP = 7 * DAY
/** 화면을 열 때마다 GitHub에 묻지 않게 하는 사이 */
export const LOOK_GAP = 15_000
/** 검사를 다시 돌린 뒤 GitHub가 앞의 실패를 아직 답할 수 있는 동안: 그 답으로 다시 막지 않는다 */
export const RERUN_WAIT = 2 * MIN
export const sinceOf = (j: Job) => Date.parse(j.since || j.at)
/** 지금 PR을 볼 때인가 */
export const isDue = (j: Job, now: number) => !j.stopped && (!j.looked || now - Date.parse(j.looked) >= gapOf(now - sinceOf(j)))

/** 그 폴더가 받은 main의 글. 바로 가기는 글이 아니다 */
export const mainText = (dir: string, p: string): Promise<string | null> => textAt(dir, 'refs/remotes/origin/main', p)
export const textAt = async (dir: string, at: string, p: string): Promise<string | null> => {
  const m = /^(\d+) blob ([0-9a-f]+)\t/.exec(await git(dir, ['ls-tree', at, '--', p], { timeout: GIT_TIMEOUT.read }))
  return m && m[1] !== '120000' ? (await blob(dir, m[2]!)) : null
}
const blob = (dir: string, sha: string) => gitBuffer(dir, ['cat-file', 'blob', sha], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'))
export const nul = (s: string) => s.split('\0').filter(Boolean)

/** 브랜치를 지우면 GitHub가 그 PR을 닫는다. 앱이 올린 커밋일 때만 지운다. 아니면 사용자가 GitHub에서 닫는 길을 알린다 */
export async function closePr(j: Job): Promise<void> {
  const mine = () => new WorkbenchError(409, t(`앱이 PR${j.pr ? ` #${j.pr.number}` : ''}을 닫지 못했습니다. 앱이 올리지 않은 커밋이 있거나 작업 폴더가 없습니다. GitHub에서 PR을 닫은 뒤 다시 누르세요`, `The app could not close pull request${j.pr ? ` #${j.pr.number}` : ''}: it has a commit the app did not push, or its work folder is gone. Close the pull request on GitHub, then press again`))
  if (!hasDir(j)) throw mine()
  const head = await git(j.dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
  try { await git(j.dir, ['push', `--force-with-lease=refs/heads/${j.branch}:${head}`, 'origin', `:refs/heads/${j.branch}`]) } catch (e) { throw /stale info|rejected/.test(messageOf(e)) ? mine() : e }
}
export const hasDir = (j: Job) => fs.existsSync(path.join(j.dir, '.git'))
/** 올린 적이 있는가: 올린 뒤 PR의 번호를 적기 전에 앱이 멈췄을 수 있다 */
export const wasPushed = async (j: Job) => !!j.pr || (hasDir(j) && !!await git(j.dir, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${j.branch}`], { timeout: GIT_TIMEOUT.read }).catch(() => ''))

/** 맡은 대화에 줄을 전하는 말. more = 그 줄에 붙는 조건 */
export const tellText = (line: string, files: { path: string; before: string; after: string }[], more?: string) => {
  const names = files.map((f) => f.path).join(', '), diff = files.map((f) => `${files.length > 1 ? `${f.path}\n` : ''}${diffOf(f.before, f.after)}`).join('\n\n')
  return `${t(`사용자가 앱 문서에서 이 글에 한 일입니다: ${line}`, `The user did this to the doc in App docs: ${line}`)}\n${t(`이 대화가 고치고 있는 ${names}에 아래 줄을 그대로 넣어 주세요. 다른 줄은 바꾸지 않습니다.`, `Please put the lines below into ${names}, which this conversation is editing. Change no other line.`)}${more ? `\n${more}` : ''}\n\n\`\`\`diff\n${diff}\n\`\`\``
}
/** 승인 줄에 붙는 조건: 그 대화의 PR이 합쳐져야 승인이고, 다섯 칸은 승인한 글과 같아야 한다 */
export const approveTell = (commit: string) => t(`이 줄은 이 대화의 PR이 합쳐지기 전에는 승인이 아닙니다. 「승인할 내용」(1–6번 칸, 옛 명세는 「내가 읽을 것」) · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역이 커밋 \`${commit.slice(0, 12)}\`의 글과 다르면 이 줄을 넣지 말고 사용자에게 알려 주세요.`, `This line is not an approval until your pull request is merged. If "What you approve" (parts 1–6; 「내가 읽을 것」 in older specs), the goal, conditions, exclusions or areas differ from the text at commit \`${commit.slice(0, 12)}\`, do not put it in; tell the user.`)
/** 전한 줄을 사용자가 버렸다 */
export const dropText = (j: Job) => t(`사용자가 앞서 앱 문서에서 전한 줄을 버렸습니다: ${j.lines.at(-1)}. 아직 ${Object.keys(j.files).join(', ')}에 넣지 않았으면 넣지 마세요.`, `The user discarded the lines sent from App docs: ${j.lines.at(-1)}. If you have not put them into ${Object.keys(j.files).join(', ')} yet, do not.`)
/** 맡은 대화에 알리는 말: 직접 고침 · 답 · 승인 · 승인 취소 */
export const editedText = (p: string, diff: string) => `${t(`사용자가 맡고 있는 명세를 직접 고쳤습니다: ${p}. 합친 뒤 새 글을 읽고 이어 가세요.`, `The user edited the spec you have: ${p}. Read the new text after it is merged, then go on.`)}\n\n\`\`\`diff\n${diff}\n\`\`\``
/** id = 물음의 번호 (Q1). 번호 없이 적은 옛 물음에는 없다 */
export interface Answered { q: string; said: string; id?: string | undefined }
const askedRows = (list: readonly Answered[]) => list.map((x) => `${t('물음', 'Question')}${x.id ? ` ${x.id}` : ''}: ${x.q}\n${t('답', 'Answer')}: ${x.said}`).join('\n')
/** left = 같은 글에 아직 답하지 않은 물음의 수: 에이전트가 남은 답을 기다릴지 안다. diff = 앱이 그 글에 적는 공개 줄: 에이전트가 번호나 문장을 짐작하지 않는다. 어디에 적었는지는 전할 때 붙인다 (appDocsFolder.ts placedText) */
export const answerText = (p: string, todo: string | undefined, list: readonly Answered[], left: number, diff: string) => `${list.length > 1 ? t(`사용자가 물음 ${list.length}개에 답했습니다. 이 답으로 이어서 해 주세요.`, `The user answered ${list.length} questions. Please go on with the answers.`) : t('사용자가 물음에 답했습니다. 이 답으로 이어서 해 주세요.', 'The user answered a question. Please go on with the answer.')}\n${t('글', 'Doc')}: ${p}${todo ? ` · ${todo}` : ''}\n${askedRows(list)}\n${left > 0 ? `${t(`아직 답하지 않은 물음: ${left}`, `Questions not answered yet: ${left}`)}\n` : ''}${t('앱이 그 글에 적는 줄', 'The lines the app writes in that doc')}:\n\n\`\`\`diff\n${diff}\n\`\`\`\n`
export const approvedText = (p: string) => t(`사용자가 앱에서 「승인」을 눌렀습니다: ${p}. 승인은 앱이 그 글에 적었습니다. 이어서 해 주세요.`, `The user pressed "Approve" in the app: ${p}. The app wrote the approval in that doc. Please go on.`)
export const cancelText = (p: string) => t(`사용자가 승인을 취소했습니다: ${p}. 다시 승인할 때까지 이 명세의 일을 멈추세요. 이 명세의 PR은 합쳐지지 않습니다.`, `The user withdrew the approval: ${p}. Stop work on this spec until it is approved again. Its pull requests will not be merged.`)
/** 앞에 한 일 때문에 지금 적지 못하는 까닭 */
export const notPutYet = () => new WorkbenchError(409, t('대화에 전한 앞의 고침이 아직 이 글에 없습니다. 그 대화가 넣은 뒤 다시 누르거나, 글 위의 알림에서 버리세요', 'The earlier change you sent to the conversation is not in this doc yet. Press again after the conversation puts it in, or discard it from the notice above the doc'))
export const notFitting = () => new WorkbenchError(409, t('앞에 저장한 것이 바뀐 글에 맞지 않아 이번 것은 아직 적지 않았습니다. 앞의 글은 글 위의 알림에 남겼습니다. 이 저장은 다시 누르면 됩니다', 'This was not written yet, because your earlier change does not fit the changed doc. The earlier text is kept in the notice above the doc. Press again to save this one'))
export const taken = (merging: boolean) => new WorkbenchError(409, merging ? t('앞의 고침을 합치는 중입니다. 잠시 뒤 다시 누르세요', 'The earlier change is being merged. Try again in a moment') : t('이 글의 PR을 에이전트에게 맡겼습니다. 끝난 뒤 다시 고치거나, 글 위의 알림에서 버리세요', 'An agent has the pull request of this doc. Edit again when it is done, or discard it from the notice above the doc'))
export const notPublic = (secret: string) => new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${secret}. 이 컴퓨터의 경로와 대화의 링크를 빼세요`, `Some text must not go to the public repository: ${secret}. Remove paths of this computer and links to conversations`))
export const alreadyMerged = () => new WorkbenchError(409, t('그 PR은 이미 합쳤습니다. 되돌리려면 「되돌리기」를 누르세요', 'That pull request is already merged. Press Undo to go back'))
export const stoppedWhy = () => t('이레 동안 끝나지 않아 더 보지 않습니다. 「다시 시도」를 누르면 다시 봅니다', 'It did not finish in seven days, so the app stopped looking. Press "Try again" to look again')
export const otherPr = (p: string) => new WorkbenchError(409, t(`함께 고친 다른 PR이 아직 끝나지 않았습니다: ${p}`, `Another pull request that changes it is not finished yet: ${p}`))
export const spokenText = (p: string) => t(`사용자가 대화에서 한 승인이 main에 들어왔습니다: ${p}. 이어서 해 주세요.`, `The approval the user gave in a conversation is now on main: ${p}. Please go on.`)
/** 그 명세를 맡은 이 (appDocsWrite.ts에서 나눔): 이 컴퓨터의 앱 안 대화, 앱 밖, 없음. 앱이 사용자의 고침으로 연 PR은 맡은 것이 아니다 */
export async function holderIn(chats: DocChats | undefined, jobs: Job[], p: string): Promise<{ kind: 'chat'; id: string; pr: number } | { kind: 'outside' } | null> {
  if (!chats) return null
  const { claims, error } = await chats.specClaims()
  // 누가 맡았는지 모르는 채로 새 대화를 열지 않는다
  if (error) throw new Error(error)
  const own = new Set(jobs.flatMap((j) => (j.pr ? [j.pr.number] : [])))
  const held = claims.filter((c) => sameSpec(c.spec, p) && !own.has(c.pr))
  const mine = held.flatMap((c) => (c.holder.kind === 'chat' && !c.holder.machine ? [{ id: c.holder.id, pr: c.pr }] : []))[0]
  return mine ? { kind: 'chat', ...mine } : held.length ? { kind: 'outside' } : null
}
/** 앱 밖 에이전트의 PR에 댓글로 답을 남긴 일: 맡긴 대화가 없고 그 PR의 초안에서 왔다 */
export const byComment = (j: Pick<Job, 'state' | 'chat' | 'from'>): boolean => j.state === 'told' && !j.chat && !!j.from?.startsWith('pr:')
type CommentDocs = { now(p: string, from?: string): Promise<DocNow | null>; prOpen(n: number): Promise<boolean | null> }
/**
 * 댓글로 답한 물음이 어디까지 왔나. done = 그 에이전트가 PR의 글에 답을 적었거나 물음을 없앴다(합쳐져 main에 들어간 것도). closed = 그 PR이 답을 넣지 않고 닫혔다. wait = 아직이거나 모른다.
 * 초안이 보이지 않는 것만으로는 닫힌 것이 아니다: 연결이 없거나 gh가 실패했거나 계정을 몰라도 보이지 않는다. 열린 PR 목록을 제대로 읽었고 거기에 그 PR이 없을 때만 닫힌 것이다
 */
export async function commentState(j: Job, docs: CommentDocs): Promise<'done' | 'closed' | 'wait'> {
  const f = j.files[j.path], cur = await docs.now(j.path, j.from!)
  if (!f) return 'wait'
  if (!cur && await docs.prOpen(Number(j.from!.slice(3))) !== false) return 'wait'
  const raw = (cur ?? await docs.now(j.path))?.raw ?? null, put = raw !== null && hasChange(f.before, f.after, raw)
  if (!cur) return put ? 'done' : 'closed'
  const open = (text: string) => new Set(readSpecDoc(text, { file: j.path }).questions.filter((q) => q.answer === null).map((q) => q.id ?? 'Q'))
  const asked = [...open(f.before)].filter((id) => !open(f.after).has(id))
  return put || !asked.some((id) => open(cur.raw).has(id)) ? 'done' : 'wait'
}
/** 댓글로 답한 일을 본다 (appDocsWrite.ts told). 달지 못한 댓글이 남은 일은 지우지 않는다. 닫힌 PR의 답은 사용자에게 돌려준다 (「그새 바뀜」의 길) */
export async function commentTold(j: Job, store: z.infer<typeof Store>, docs: CommentDocs, save: () => void): Promise<void> {
  const r = await commentState(j, docs), unsent = j.notes.some((n) => n.pr), n = j.from!.slice(3)
  if (r === 'wait' || (r === 'done' && unsent)) return
  if (r === 'done') store.jobs = store.jobs.filter((x) => x !== j)
  else {
    j.state = 'changed'; j.notes = []
    j.error = unsent ? t(`PR #${n}이 닫혀 답을 댓글로 달지 못했습니다`, `Pull request #${n} was closed, so the answer was not posted as a comment`) : t(`PR #${n}이 닫혀, 댓글로 남긴 답이 글에 들어가지 않았습니다`, `Pull request #${n} was closed, so the answer left as a comment did not get into the doc`)
  }
  save()
}
/** 아직 달지 못한 댓글이 있을 때 화면에 보이는 말 (단 뒤에는 없다). why = 달지 못한 까닭 */
export const commentWait = (why?: string) => t(`아직 댓글을 달지 못했습니다${why ? `: ${why}` : ''}. 다시 보냅니다`, `The comment is not posted yet${why ? `: ${why}` : ''}. The app will try again`)
/**
 * 댓글 하나를 단다. 달았으면 true. 연결이 없으면 두고, 실패하면 화면에 알리고 다시 보내는 사이를 벌린다 (1분에서 두 배씩, 한 시간까지). 같은 표식의 댓글은 두 번 달리지 않으므로 단 뒤에 지운다
 */
export async function postComment(j: Job, note: z.infer<typeof Note>, post: ((n: number, body: string, mark: string) => Promise<void>) | undefined, online: () => Promise<boolean>, now: Date, save: () => void): Promise<boolean> {
  const pr = note.pr!
  if (pr.tried && pr.at && now.getTime() - Date.parse(pr.at) < Math.min(2 ** (pr.tried - 1), 60) * MIN) return false
  let why: string | undefined
  if (post && await online()) {
    try {
      await post(pr.number, note.text, pr.mark)
      j.notes = j.notes.filter((x) => x !== note)
      if (!j.notes.some((x) => x.pr)) j.error = null
      save()
      return true
    } catch (e) { why = (e instanceof Error ? e.message : String(e)).trim().split('\n')[0]!.slice(0, 200); pr.tried = (pr.tried ?? 0) + 1; pr.at = now.toISOString() }
  }
  j.error = commentWait(why); save()
  return false
}
type SpokenDocs = { texts(): Promise<ReadonlyMap<string, string>>; list(): Promise<{ source: string; docs: readonly { path: string; spec?: { approved: boolean; changedSections: readonly string[] } | null | undefined }[] }> }
/**
 * 대화에서 말로 한 승인 (명세 133 C13): 그 명세를 맡아 기다리던 대화에 한 번 알린다. 보내기 전에 적고, 보내지 못한 것이 분명하면 되돌린다.
 * 기준은 main을 제대로 읽은 뒤에만 만든다(앱에 실린 글을 본 때 만들면, main을 읽은 첫 차례에 옛 승인을 모두 알린다). 처음 볼 때는 적어 두기만 한다.
 * 화면이 승인으로 보는 것(승인했고 그 뒤 바뀐 칸이 없음)이고 전에 승인이 없었을 때만 알린다. 앱의 단추가 적은 줄은 그 일의 말로 이미 알린다
 */
export async function tellSpoken(store: z.infer<typeof Store>, save: () => void, chats: DocChats | undefined, docs: SpokenDocs, holderOf: (p: string) => Promise<{ kind: 'chat'; id: string } | { kind: 'outside' } | null>): Promise<void> {
  const list = await docs.list()
  if (list.source !== 'main') return
  const first = !store.approved, seen = (store.approved ??= {}), texts = await docs.texts()
  for (const { path: p, spec } of list.docs) {
    if (!/^\.agents\/specs\/[^/]+\.md$/.test(p)) continue
    const line = spec?.approved && !spec.changedSections.length ? approvalLine(texts.get(p) ?? '') : '', was = seen[p] ?? ''
    if (line === was) continue
    const h = first || !line || was || line.includes('앱에서 「승인」 단추를 누름') || !chats ? null : await holderOf(p)
    seen[p] = line; save()
    try { if (h?.kind === 'chat') chats!.send(h.id, { text: spokenText(p) }) } catch (e) { seen[p] = was; save(); throw e }
  }
  if (first) save()
}
/** 앱 문서가 되풀이해 도는 한 차례 (routes/appDocs.ts): 말로 한 승인을 알리다 던져도 확인한 결과를 적는 차례는 돈다 */
export async function docsRound(writer: { pump(): Promise<unknown>; spoken(): Promise<unknown> }, checker: { tick(): Promise<unknown> }, warn: (m: string) => void): Promise<void> {
  await writer.pump()
  await writer.spoken().catch((e: unknown) => warn(`앱 문서: 말로 한 승인을 알리지 못했습니다: ${messageOf(e)}`))
  await checker.tick()
}
/** PR에 남기는 답. 저장소에 올라가는 글이라 대화의 링크와 이 컴퓨터의 경로는 넣지 않는다 (답의 글은 put이 먼저 본다) */
export const commentText = (p: string, list: readonly Answered[], mark: string) => `사용자가 앱 문서에서 이 PR의 초안에 있는 물음에 답했습니다.\n\n- 글: \`${p}\`\n${list.map((x) => `- 물음: ${x.q}\n- 답: ${x.said}`).join('\n')}\n\n이 답을 그 물음 아래에 \`답:\` 줄로 적고 이어서 해 주세요.\n\n<!-- ${mark} -->`
/** 표식은 PR · 글 · 물음 · 답으로 만든다: 일이 사라져 같은 답을 다시 해도 한 번만 달린다 */
export const commentNote = (p: string, pr: number, id: string, list: readonly Answered[]): z.infer<typeof Note> => {
  const mark = `app-docs-answer:${sha256(`${pr}\n${p}\n${id}\n${list.map((x) => x.said).join('\n')}`).slice(0, 16)}`
  return { open: false, text: commentText(p, list, mark), pr: { number: pr, mark } }
}
/** PR에 댓글을 한 번만 단다: 같은 표시가 든 댓글이 이미 있으면 달지 않는다 (보낸 뒤 끊겨 다시 보낼 때) */
export const prCommenter = (gh: (args: string[]) => Promise<string>) => async (n: number, body: string, mark: string): Promise<void> => {
  const had = await gh(['api', '--paginate', `repos/{owner}/{repo}/issues/${n}/comments`, '--jq', '.[].body'])
  if (!had.includes(mark)) await gh(['pr', 'comment', String(n), '--body', body])
}
export const outsideDraft = () => new WorkbenchError(409, t('앱 밖의 에이전트가 쓰고 있는 초안입니다. 그 에이전트에게 말하거나, 합친 뒤에 누르세요', 'An agent outside the app is writing this draft. Tell that agent, or press after it is merged'))
export const missing = () => new WorkbenchError(409, t('그새 바뀌어 적지 않았습니다. 새로 읽은 글에서 다시 누르세요', 'The doc changed, so nothing was written. Press again on the new text'))
/** 화면에 보인 글이 그새 바뀌었다: 적지 않고 새 글을 돌려준다 */
export const stale = (cur: DocNow, before: string | null = null): AppDocWritten => ({ write: null, changed: { text: cur.text, hash: sha256(cur.text), before } })
export const specOf = (cur: DocNow): SpecDoc | null => cur.doc?.spec ?? null
/** 그 글이 온 PR을 맡은 앱 안 대화 */
export async function chatOnBranch(chats: DocChats | undefined, cur: DocNow): Promise<string | null> {
  const claims = await chats?.specClaims().catch(() => null)
  const c = claims?.claims.find((x) => x.pr === cur.source?.pr && x.holder.kind === 'chat' && !x.holder.machine)
  return c?.holder.kind === 'chat' ? c.holder.id : null
}
/** 직접 고칠 수 있는 글인가: 읽기만인 글과 초안은 아니다 */
export const editable = (cur: DocNow): void => {
  if (cur.source) throw new WorkbenchError(409, t('에이전트가 쓰고 있는 초안입니다. 그 대화에서 고쳐 달라고 말해 주세요', 'An agent is writing this draft. Ask for the change in that conversation'))
  if (docWay(cur.path, { tab: cur.tab, chars: cur.text.length, spec: specOf(cur) }).way === 'read') throw new WorkbenchError(403, t('읽기만 하는 글입니다', 'This doc is read-only'))
}
/** 다섯 칸이 승인한 그대로인가: 승인한 뒤 바뀐 칸이 있으면, 한 칸을 고친 저장이 다른 칸까지 승인한 것이 되지 않게 승인으로 세지 않는다 */
export const approvedAsIs = (spec: SpecDoc | null): boolean => !!spec?.approved && !spec.changedSections.length
/** 사용자가 적은 한 줄. 공개 저장소에 올리지 않는 글이 있으면 던진다 */
export const words = (s: string): string => {
  const bad = privateIn(s)
  if (bad) throw new WorkbenchError(400, t(`공개 저장소에 올리지 않는 글이 있습니다: ${bad}`, `Some text must not go to the public repository: ${bad}`))
  return oneLineWords(s)
}
export const todosIn = (text: string) => { const all = readTodo(text); return [...all.mine, ...all.next, ...all.later] }
/** 속성을 바꾼 글 */
export const front = (text: string, fields: Parameters<typeof setFront>[1]): string => {
  try { return setFront(text, fields) } catch { throw new WorkbenchError(409, t('속성의 값이 여러 줄이라 여기서 고칠 수 없습니다. 에이전트에게 말해 고칩니다', 'A property has a value of several lines, so it cannot be edited here. Ask an agent to change it')) }
}
// ---------- 「잠금」 스위치 ----------
export const SETTINGS_FILE = '.claude/settings.json'
/** 잠긴 글 목록의 경로들. 목록의 꼴이 이상하면 까닭과 함께 던진다 */
const locksIn = (list: string): string[] => {
  try { return protectedPaths(list) } catch (e) { throw new WorkbenchError(409, t(`잠긴 글 목록(${PROTECTED_LIST_FILE})을 읽지 못해 잠금을 바꾸지 않았습니다: ${messageOf(e)}`, `The list of locked docs (${PROTECTED_LIST_FILE}) could not be read, so the lock was not changed: ${messageOf(e)}`)) }
}
/** 스위치로 바꿀 수 있는 글이고 아직 그렇지 않은가. 바꿀 수 없으면 까닭과 함께 던진다 */
const lockable = (p: string, locks: readonly string[], on: boolean): void => {
  const now = lockOf(p, locks), no = (ko: string, en: string) => new WorkbenchError(409, t(ko, en))
  if (now.why === 'folder') throw no(`${now.folder} 폴더째 잠겨 있어 이 글만 풀 수 없습니다`, `The whole folder ${now.folder} is locked, so this doc cannot be unlocked alone`)
  if (now.why === 'name') throw no('파일 이름에 특수한 글자가 있어 이 글 하나만 잠그거나 풀 수 없습니다', 'The file name has a special character, so this doc cannot be locked or unlocked alone')
  if (now.why) throw no('앱의 코드에 고정된 잠긴 글이라 바꿀 수 없습니다', 'This lock is fixed in the code of the app, so it cannot be changed')
  if (now.on === on) throw no(on ? '이미 잠긴 글입니다' : '이미 잠기지 않은 글입니다', on ? 'This doc is already locked' : 'This doc is already unlocked')
}
/** 그 일이 바꾸는 두 글: 목록의 한 줄과, 거기서 만든 .claude/settings.json (CI가 목록과 견준다). 목록이 이미 그러면 null */
export const lockFiles = (lock: NonNullable<Job['lock']>, main: { list: string | null; settings: string | null }): Job['files'] | null => {
  if (main.list === null || main.settings === null) throw new Error(t(`main에 ${main.list === null ? PROTECTED_LIST_FILE : SETTINGS_FILE} 파일이 없습니다`, `${main.list === null ? PROTECTED_LIST_FILE : SETTINGS_FILE} is not on main`))
  const list = lock.paths.reduce((x, p) => setLocked(x, p, lock.on), main.list)
  return list === main.list ? null : { [PROTECTED_LIST_FILE]: { before: main.list, after: list }, [SETTINGS_FILE]: { before: main.settings, after: lockSettings(main.settings, main.list, list) } }
}
/**
 * 스위치를 누른 일. had = 목록을 고치고 있는 앞의 일: 같은 쪽이면 거기에 더하고, 다른 쪽이면 앞의 것이 끝난 뒤에 한다 (잠그는 PR만 앱이 합친다).
 * list = 화면에 보이는 목록의 글. 올릴 때 main의 글에서 다시 만든다 (appDocsWrite.ts send)
 */
export function lockJob(had: Job | undefined, o: { cur: DocNow; list: string; on: boolean; at: Parameters<typeof newJob>[0]; day: string }): Job {
  const { on, cur } = o, p = cur.path
  if (had && !had.lock) throw otherPr(PROTECTED_LIST_FILE)
  if (had && had.lock?.on !== on) throw new WorkbenchError(409, t(`앞에 누른 잠금이 아직 바뀌는 중입니다: 「${had.title}」. 끝나거나 버린 뒤에 다시 누르세요`, `An earlier lock change is not finished yet: "${had.title}". Press again when it is done or discarded`))
  if (had?.lock?.paths.includes(p)) return had
  lockable(p, locksIn(o.list), on)
  const lock = { on, paths: [...(had?.lock?.paths ?? []), p] }, before = had?.files[PROTECTED_LIST_FILE]?.before ?? o.list, settings = had?.files[SETTINGS_FILE]?.before
  // 설정 글까지 만든 일이면 둘 다 같은 앞 글에서 다시 만든다. 아니면 올릴 때 만든다
  const files = settings === undefined ? { [PROTECTED_LIST_FILE]: { before, after: lock.paths.reduce((x, y) => setLocked(x, y, on), before) } } : lockFiles(lock, { list: before, settings })
  const j = had ?? newJob(o.at, PROTECTED_LIST_FILE, cur, { locked: true, chat: null }), said = `「잠금」 스위치를 ${on ? '켬' : '끔'}: \`${p}\``
  return Object.assign(j, {
    title: had ? `${had.title}, ${jobTitle(cur)}` : j.title, lock, files: files ?? j.files, did: [on ? 'lock' : 'unlock'], state: 'opening', error: null, stopped: false, since: o.at.at, at: o.at.at,
    lines: [...j.lines, `${o.day} ${said}`], permits: [...j.permits, `${o.day} 사용자가 앱에서 ${said}`],
  } satisfies Partial<Job>)
}
/** 막힌 잠금을 새 PR로 다시 하는 일: 누른 것은 같고 글은 지금의 main에서 다시 만든다 */
export const lockAgain = (j: Job, at: Parameters<typeof newJob>[0]): Job => ({ ...newJob(at, j.path, null, { locked: true, chat: null }), title: j.title, files: j.files, state: 'opening', did: j.did, lines: j.lines, permits: j.permits, lock: j.lock })
/**
 * 앱이 스스로 합쳐도 되는 잠그는 PR이면 그 끝 커밋, 아니면 null. 적어 둔 글(j.files)은 보지 않고 GitHub의 main과 갈라진 때의 두 글에서 다시 만든다:
 * 끝 커밋이 그 두 글만 바꿨고, 거기에 이 일의 잠금만 더한 글과 바이트까지 같아야 한다. 커밋은 한 번만 읽어 견준 것과 합치는 것이 같다
 */
export async function lockHead(j: Job): Promise<string | null> {
  if (!j.lock?.on) return null
  const sha = (...a: string[]) => git(j.dir, a, { timeout: GIT_TIMEOUT.read })
  const head = await sha('rev-parse', 'HEAD')
  await git(j.dir, ['fetch', 'origin', 'refs/heads/main'])
  const base = await sha('merge-base', await sha('rev-parse', 'FETCH_HEAD'), head)
  // 줄마다 「:옛꼴 새꼴 옛해시 새해시 상태」와 경로가 번갈아 온다: 파일의 꼴도 그대로여야 한다
  const raw = nul(await sha('diff', '--raw', '--no-renames', '-z', base, head)), changed = raw.filter((_, i) => i % 2).sort()
  if (changed.join('\n') !== [PROTECTED_LIST_FILE, SETTINGS_FILE].sort().join('\n') || !raw.every((x, i) => i % 2 || /^:(\d+) \1 .* M$/.test(x))) return null
  const [list, settings] = await Promise.all([PROTECTED_LIST_FILE, SETTINGS_FILE].map((p) => textAt(j.dir, base, p)))
  let want: Job['files'] | null
  try { want = lockFiles(j.lock, { list: list ?? null, settings: settings ?? null }) } catch { return null }
  const same = want && await Promise.all(Object.entries(want).map(async ([p, f]) => Buffer.from(f.after).equals(await gitBuffer(j.dir, ['cat-file', 'blob', `${head}:${p}`], { timeout: GIT_TIMEOUT.read }))))
  return same?.every(Boolean) ? head : null
}

/** 막힌 PR이나 브리핑할 PR을 맡기는 말 */
export const handText = (j: Job, n: number) => (j.state === 'briefing'
  ? t(`앱 문서에서 고친 고위험 글의 PR #${n}입니다. 독립 검토를 받고, 바꾼 것 · 검토가 찾은 것 · 남은 위험을 브리핑해 주세요. 합치기는 제가 허락한 뒤에 합니다.`, `This is pull request #${n}, a high-risk doc changed in App docs. Get an independent review and brief me on what changed, what the review found and the remaining risk. Merge only after I allow it.`)
  : t(`앱 문서에서 고친 글의 PR #${n}이 막혔습니다: ${j.error ?? ''}\n쓴 글의 뜻은 바꾸지 말고 막힌 것만 고쳐 다시 올려 주세요. 글: ${Object.keys(j.files).join(', ')}`, `Pull request #${n} of a doc changed in App docs is blocked: ${j.error ?? ''}\nFix only what blocks it, without changing what the text says, and submit again. Doc: ${Object.keys(j.files).join(', ')}`))

/** PR 설명의 한 줄에 넣을 사용자의 말: 주석이나 사람을 부르는 말이 되지 않게 */
export const quoted = (s: string) => oneLineWords(s).replace(/[<>`]/g, '').replace(/@/g, '(at)').slice(0, 1000)

/** 합친 커밋에 남아야 세는 기록의 줄: 누른 확인과 거둔 확인, 저장한 칸과 승인한 칸의 해시, 다르게 정한 판단. 사용자가 누르거나 저장한 때 일에 적어 둔 것만 낸다 */
export const recordsOf = (j: Job): string[] => [
  ...Object.entries(j.pressed).map(([id, p]) => pressedLine(j.path, id, p)),
  ...j.saved.flatMap((p) => { const f = j.files[p]; return f ? [savedLine(p, f.after)] : [] }),
  ...Object.entries(j.approved).map(([p, sum]) => approvedLine(p, sum)),
  ...judgedLines(j.path, j.judged),
]
/** 사용자의 저장(undone = 되돌리기)에서 적을 기록. 없으면 false. 기록이 없던 말을 사용자의 말로 만들지 않는다 (core judgedIn) */
export const judgedBy = (cur: Pick<DocNow, 'text' | 'judged'>, after: string, undone = false): Job['judged'] | false => {
  const all = judgedIn(cur.text, after, cur.judged, undone)
  return Object.keys(all).length > 0 && all
}
/** 아직 받지 못한 글에서 사용자가 다르게 정한 판단: 합치기 전에도 화면이 사용자의 말로 보인다 */
export const judgedOn = (jobs: readonly Job[], p: string): JudgedOn => joinJudged(...jobs.filter((j) => j.path === p && !j.landed && j.state !== 'changed' && j.from === null).map((j) => j.judged))
/** 앱 문서의 일의 PR을 합칠 때 넘기는 것(appWorktree.ts merge): 맡은 대화가 제목이나 설명을 바꿔도 기록이 합친 커밋에 남게 */
export interface Keep { title: string; records: string[]; /** 잠금을 푸는 PR: 앱은 어느 길로도 합치지 않는다. 사용자가 GitHub에서 합친다 */ byHand?: boolean }
/** 합친 커밋에 적을 제목과 글. keep이 있으면 PR의 설명에서 기록의 줄을 빼고 그 일의 기록만 다시 붙인다: 맡은 대화가 지웠거나 바꾼 기록을 믿지 않는다 */
export async function keptWords(gh: Gh, root: string, number: number, title: string, keep?: Keep): Promise<{ title: string; body: string[] }> {
  if (!keep) return { title, body: [] }
  const { body } = z.object({ body: z.string() }).parse(await prView(gh, root, number, 'body'))
  return { title: title.startsWith(DOC_PR) ? title : keep.title, body: ['--body', [...body.split(/\r?\n/).filter((l) => !isRecord(l)), '', ...keep.records].join('\n').trim()] }
}
export const keepOf = (j: Job): Keep => ({ title: titleOf(j), records: recordsOf(j), ...(j.lock && !j.lock.on && { byHand: true }) })
/** 그 브랜치에서 하는 일이 있으면 그 일의 것 (guardDocs) */
export const keepIn = (jobs: readonly Job[], branch: string) => { const j = jobs.find((x) => x.branch === branch && x.state !== 'merged'); return j && keepOf(j) }
/** PR의 설명. 저장한 칸의 해시는 합친 커밋에 남아 그 저장이 사용자의 것임을 보인다 */
export const bodyOf = (j: Job): string => {
  const files = Object.keys(j.files), risky = highRiskFiles(files), about = files.some((f) => f.startsWith('docs/about/'))
  return [
    j.did.every((x) => x === 'compare') ? '승인하기 전에 다른 에이전트가 견준 결과를 앱이 적은 PR입니다.' : j.did.every((x) => x === 'review') ? '앱이 연 확인 대화의 결과를 앱이 적은 PR입니다.' : '사용자가 앱 문서 화면에서 한 일로 앱이 연 PR입니다.', '',
    ...j.lines.map((l) => `- ${l}`), ...files.map((f) => `- 바꾼 글: \`${f}\``), ...(j.opened ? [`- 옮긴 자리: \`${j.opened}\``] : []), '',
    ...recordsOf(j),
    ...(j.permits.length ? [`허락: ${j.permits.join(' · ')}`] : []),
    ...(about ? [] : ['소개: 그대로 — 앱 문서의 글만 고쳐 앱의 동작은 바뀌지 않음']),
    ...(risky.length ? [`High-risk area: ${risky.join(', ')}`] : []),
    'Not done: 독립 검토를 받지 않음',
  ].join('\n')
}
export const titleOf = (j: Job): string => {
  const last = j.did.at(-1)!, what: Record<Did, string> = { save: '고침', front: '속성을 고침', words: '고침', approve: '승인함', idea: '승인함', cancel: '승인을 취소함', answer: '물음에 답함', done: '끝낸 일을 지움', add: '할 일을 더함', undo: '앞의 글로 되돌림', compare: COMPARED_TITLE, confirm: '확인함', reject: '「아님」으로 답함', repick: '확인을 다시 고름', reopen: '다시 엶', review: REVIEWED_TITLE, lock: '잠금', unlock: UNLOCKED_TITLE }
  return `${DOC_PR}${quoted(j.title).slice(0, 80)}」 ${what[last]}`
}

/**
 * 에이전트의 대화가 쓰는 길에 거는 것. 합치기 앞에 승인 취소를 보고, 앱만 적는 제목과 기록을 다른 PR에 적지 못하게 한다: 그것으로 사용자의 확인과 저장을 센다.
 * keep = 앱 문서의 일이 연 브랜치면 그 일의 제목과 기록. 그 일을 맡은 대화는 제목을 그대로 쓰고 제 기록만 적을 수 있다. 판정과 합치는 길은 그대로다
 */
export function guardDocs(work: AppWork, held: (branch: string) => Promise<string | null>, keep: (branch: string) => Keep | undefined): AppWork {
  return { ...work, async submit(dir, branch, o) {
    const own = keep(branch), bad = !own && o.title.trimStart().startsWith(DOC_PR) ? o.title.trim() : `${o.title}\n${o.body}`.split(/\r?\n/).map((l) => l.trim()).find((l) => isRecord(l) && !own?.records.includes(l))
    if (bad) throw new WorkbenchError(400, t(`앱만 적는 제목이나 기록이 있어 올리지 않았습니다: ${bad.slice(0, 200)}\n「앱 문서: 「」로 시작하는 제목과 「사용자가 확인한 조건」 · 「거둔 확인」 · 「맞음으로 확인된 조건」 · 「거둔 맞음」 · 「확인 못 함으로 남은 조건」 · 「거둔 확인 못 함」 · 「사용자가 저장한 칸」 · 「사용자가 승인한 칸」 · 「사용자가 바꾼 판단」 줄은 사용자가 앱에서 누른 것과 앱이 연 확인의 결과를 적는 자리입니다. 제목과 설명에서 빼고 다시 app_submit 하세요`, `Nothing was pushed, because the title or body has words only the app writes: ${bad.slice(0, 200)}\nA title that starts with "앱 문서: 「" and lines that start with "사용자가 확인한 조건", "거둔 확인", "맞음으로 확인된 조건", "거둔 맞음", "확인 못 함으로 남은 조건", "거둔 확인 못 함", "사용자가 저장한 칸", "사용자가 승인한 칸" or "사용자가 바꾼 판단" record what the user pressed in the app and the results of the checks the app opened. Remove them and call app_submit again`))
    return work.submit(dir, branch, o)
  }, async merge(dir, branch, o) {
    const still = async () => {
      const p = await held(branch)
      if (p) throw new WorkbenchError(409, t(`사용자가 승인을 취소한 명세의 PR이라 합치지 않습니다: ${p}. 다시 승인한 뒤 합치세요`, `The user withdrew the approval of this spec, so its pull request is not merged: ${p}. Merge after it is approved again`))
      await o?.still?.()
    }
    await still()
    const own = keep(branch)
    if (own?.byHand || (await work.openPrs?.() ?? []).some((x) => x.branch === branch && unlocks(x.title))) throw new WorkbenchError(409, t('잠금을 푸는 PR은 앱이 합치지 않습니다. 사용자가 GitHub에서 합칩니다', 'The app does not merge a pull request that unlocks a doc. The user merges it on GitHub'))
    return work.merge(dir, branch, { ...o, still, ...(own && { keep: own }) })
  } }
}

// ---------- appDocsWrite.ts에서 나눈 것 ----------
/** 앱을 껐다 켜도 이어 하게 적어 둔 일들. 읽지 못하는 기록은 옆에 남긴다: 아직 올리지 않은 글이 들어 있을 수 있다 */
export function readStore(file: string): z.infer<typeof Store> {
  try { const store = Store.parse(JSON.parse(fs.readFileSync(file, 'utf8'))); return { ...store, jobs: store.jobs.map(unstick) } } catch (e) {
    if (fs.existsSync(file)) { console.warn(`앱 문서의 고침 기록을 읽지 못해 옆에 두었습니다: ${messageOf(e)}`); fs.renameSync(file, `${file}.unread-${Date.now()}`) }
    return { jobs: [], takes: {} }
  }
}
/** 그 일이 바꾸는 글이 아닌데 작업 폴더에서 바뀐 파일 */
export async function strayFiles(work: AppWork, dir: string, branch: string, j: Job): Promise<string[]> {
  const changed = [...nul(await git(dir, ['status', '--porcelain', '--no-renames', '-uall', '-z'])).map((l) => l.slice(3)), ...nul(await git(dir, ['diff', '--name-only', '--no-renames', '-z', 'refs/remotes/origin/main...HEAD']))]
  // 소개 글을 고치면 앱이 그 PR의 소개 조각을 더한다 (appWorktree.ts submit)
  // 올린 뒤 번호를 적기 전에 앱이 멈췄으면 조각이 있는데 번호를 모른다: 그 브랜치의 PR에 묻는다
  const about = changed.some((f) => f.startsWith('apps/web/src/about/prs/')) ? j.pr?.number ?? (await work.checks(dir, branch)).pr : undefined
  return changed.filter((f) => !(f in j.files) && f !== j.opened && !(about !== undefined && f === `apps/web/src/about/prs/${about}.json`))
}
/** GitHub의 그 브랜치가 앱이 올린 커밋 그대로인가 */
export async function sameHead(j: Job): Promise<boolean> {
  await git(j.dir, ['fetch', 'origin', `refs/heads/${j.branch}`])
  return await git(j.dir, ['rev-parse', 'FETCH_HEAD'], { timeout: GIT_TIMEOUT.read }) === await git(j.dir, ['rev-parse', 'HEAD'], { timeout: GIT_TIMEOUT.read })
}
/** 에이전트가 낸 글 하나를 사용자가 승인한 글. how = 다섯 칸이 바뀌었을 때 「고침」 줄에 적을 까닭 */
export function approvedFile(f: { path: string; before: string; after: string }, cur: DocNow, day: string, how = '사용자가 말로 맡긴 글을 앱에서 승인함'): { path: string; before: string; after: string; locked: boolean; sections: string[] } {
  if (!specOf(cur)) return { path: f.path, before: f.before, after: f.after, locked: cur.locked, sections: [] }
  if (approvalMarks(f.before) !== approvalMarks(f.after) || !sameChanges(f.before, f.after)) throw new WorkbenchError(409, t(`「승인」 칸은 「승인」 단추로만 바꿉니다. 견줌 · 고침 · 바꿈 줄은 앱만 적습니다: ${f.path}`, `Only the "Approve" button changes the approval section, and only the app writes the comparison, edit and "바꿈" lines: ${f.path}`))
  const r = savedByUser(f.before, f.after, day, how)
  return { path: f.path, before: f.before, after: r.text, locked: cur.locked, sections: approvedAsIs(specOf(cur)) ? r.sections : [] }
}
/** 사용자가 직접 고친 글(편집기 · 속성)과 그 일에 적을 것 */
export function directStep(cur: DocNow, next: string, did: 'save' | 'front', day: string) {
  const spec = specOf(cur), r = spec ? savedByUser(cur.text, next, day) : { text: next, sections: [] }
  const diff = diffOf(cur.text, r.text).slice(0, 6000), own = r.sections.length > 0 && approvedAsIs(spec)
  return { text: r.text, step: {
    did, line: `${day} ${did === 'front' ? '속성을 고침' : '글을 직접 고침'}${r.sections.length ? ` (${own ? '승인한 칸' : '바뀐 칸, 승인은 따로 받음'}: ${r.sections.join(' · ')})` : ''}`, permit: `${day} 사용자가 앱에서 직접 고쳐 저장함`, ...(own && { saved: [cur.path] }),
    judged: judgedBy(cur, r.text), ...(spec?.kind === 'spec' && { notes: [{ open: false, text: editedText(cur.path, diff) }] }),
  } }
}
/** 물음들에 답한 글과 그 일에 적을 것. 하나라도 그새 없어졌으면 던진다: 하나도 적지 않는다 */
/** was가 있으면 적힌 답을 바꾼다: 승인하기 전의 명세만. 바깥 초안의 답은 PR의 댓글로 전하고 그 에이전트가 적으므로 바꾸지 않는다 */
export function answerStep(cur: DocNow, b: { path: string; todo?: string | undefined; answers: readonly { id: string; words: string; was?: string | undefined }[] }, day: string) {
  const spec = specOf(cur), todo = b.todo === undefined ? undefined : todosIn(cur.text).find((x) => x.id === b.todo)
  const asked = (b.path === TODO_FILE ? todo?.questions : spec?.questions) ?? []
  let text = cur.text
  if (b.answers.some((x) => x.was !== undefined) && (!spec || spec.approved || cur.source?.kind === 'pr')) throw missing()
  // 토의를 떼어 둔 물음 (core spec-talk.ts): 원문은 개인 저장소에만 두고(keep), 공개되는 글 · PR · 댓글에는 번호와 정한 결과만 적는다
  const keep: { id: string; words: string }[] = [], open: string[] = []
  const list = b.answers.map(({ id, words: raw, was }): Answered & { out: Answered } => {
    const q = asked.find((x) => x.id === id)
    if (q?.talk && spec && !spec.archived && b.path !== TODO_FILE) {
      const own = oneLineWords(raw), result = publicResult(q, own), next = own && (q.answer ?? undefined) === was ? settleTalk(text, id, result, day) : null
      if (next === null) throw missing()
      text = next; keep.push({ id, words: own })
      if (result !== own) open.push(id)
      return { id, q: q.text, said: own, out: { q: id, said: result } }
    }
    const said = words(raw), next = b.path === TODO_FILE ? b.todo === undefined ? null : answerTodo(text, b.todo, id, day, said) : spec && !spec.archived ? answerSpec(text, id, day, said, was) : null
    if (next === null && b.path !== TODO_FILE && spec && !spec.archived && asked.filter((x) => x.id === id).length > 1) throw new WorkbenchError(409, t(`같은 번호의 물음이 둘이라 답을 적지 않았습니다: ${id}. 맡은 대화에 번호를 나눠 달라고 말해 주세요`, `Two questions share the number ${id}, so the answer was not written. Ask the conversation to number them apart`))
    if (next === null) throw missing()
    text = next
    const had = asked.find((x) => (x.id ?? 'Q') === id), row = { q: had?.text ?? id, said }
    return { ...row, id: had?.id ?? undefined, out: row }
  })
  const left = asked.filter((x) => !x.answer).length - b.answers.filter((x) => x.was === undefined).length, out = list.map((x) => x.out), after = open.length ? `\n${resultText(open)}` : ''
  return { text, keep, step: {
    did: 'answer' as const, line: `${day} 물음에 답함: ${out.map((x) => (/^Q\d+$/.test(x.q) ? x.q : quoted(x.q))).join(' · ')}`, permit: `${day} 사용자가 앱에서 답함`,
    comment: { id: b.answers.map((x) => x.id).join('+'), list: out },
    // 맡은 대화에 줄을 전할 때도 원문을 함께 전한다: 공개되는 줄에는 결과만 있다
    ...(keep.length && { tell: `${talkText(list.filter((x) => x.out.q !== x.q))}${after}` }),
    notes: [{ open: true, ...(todo ? { todo: { id: todo.id, title: todo.title } } : { put: { before: cur.text, after: text } }), text: `${answerText(b.path, todo?.title, list, left, diffOf(cur.text, text))}${after && `${after} ${t('앱의 PR이 main에 합쳐진 뒤 이 폴더에 main을 받고 나서(app_sync) 바꿉니다. 먼저 바꾸면 main과 부딪힙니다.', 'Do it after the pull request of the app is merged and you merged main into this folder (app_sync): an earlier change conflicts with main.')}`}` }],
  } }
}
/** 공개 명세에 옮기지 않는 답의 원문 */
const talkText = (list: readonly Answered[]) => `${t('물음과 답의 원문입니다. 공개되는 글(명세 · PR · 커밋)에 옮기지 마세요.', 'The question and the answer in full. Do not copy them into public text (spec, pull request, commit).')}\n${askedRows(list)}`
const resultText = (ids: readonly string[]) => t(`${ids.join(' · ')}의 답은 사용자가 직접 쓴 말이라 공개 명세에는 「${TALK_SET}」이라고만 적었습니다. 그 말을 공개해도 되는 한 문장의 결과로 바꿔 주세요. 뒤의 날짜는 그대로 둡니다. 사용자의 말을 그대로 옮기지 않습니다.`, `The user answered ${ids.join(' · ')} in their own words, so the public spec only says 「${TALK_SET}」. Replace that word with one sentence that states what was decided and may be public. Keep the date after it. Do not copy the user's words.`)
