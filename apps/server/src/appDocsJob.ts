/**
 * 앱 문서에서 사용자가 고친 것 하나(일)의 기록과, 그 일로 여는 PR의 글 (명세 133 PR 5, appDocsWrite.ts에서 나눔). 고위험: 저절로 합치는 길의 한쪽이다.
 */
import fs from 'node:fs'
import path from 'node:path'
import { docHunks, mergeDoc, oneLineWords } from '@rw/core'
import type { AppDocWrite } from '@rw/core/contract/appDocs'
import { z } from 'zod'
import { writePlace } from './agentPlaces.js'
import { DOC_PR, savedLine, sha256 } from './appDocsApproval.js'
import type { AppWork } from './appWorktree.js'
import { gitBuffer, git, GIT_TIMEOUT } from './git.js'
import { highRiskFiles } from './highRisk.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export const Note = z.object({ text: z.string(), /** 맡은 대화가 없으면 새 대화를 연다 (답) */ open: z.boolean(), /** 답한 할 일: 그 할 일을 맡은 대화에 보낸다 */ todo: z.object({ id: z.string(), title: z.string() }).optional(), /** main에 합친 뒤에만 전한다 (승인): 합치지 못하면 전하지 않는다 */ merged: z.boolean().optional() })
export const Job = z.object({
  id: z.string(), path: z.string(), from: z.string().nullable(), title: z.string(), locked: z.boolean(),
  files: z.record(z.string(), z.object({ before: z.string(), after: z.string() })),
  state: z.enum(['queued', 'opening', 'waiting', 'briefing', 'blocked', 'changed', 'told', 'merged']),
  did: z.array(z.enum(['save', 'approve', 'cancel', 'answer', 'done', 'add', 'idea', 'front', 'words', 'undo', 'compare'])),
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
  /** PR을 보는 사이를 벌리는 데 쓴다: 이 상태가 된 때 · 마지막으로 본 때 · 이레가 지나 그만 봄 */
  since: z.string().default(''), looked: z.string().default(''), stopped: z.boolean().default(false),
})
export type Job = z.infer<typeof Job>
export const Store = z.object({ jobs: z.array(Job), /** 할 일 · 답을 맡은 대화: 할 일 id나 글의 경로 → 대화 id */ takes: z.record(z.string(), z.string()) })
export type Did = Job['did'][number]

/** 견준 결과를 적는 PR의 제목 끝 */
export const COMPARED_TITLE = '견준 결과를 적음'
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
    else if (j.state !== 'merged' && j.state !== 'told' && out !== f.after) { const m = mergeDoc(f.before, f.after, out); if (!m.missed.length) out = m.text }
  }
  return out
}
/** 화면에 주는 꼴 */
export const wireOf = (j: Job, jobs: Job[]): AppDocWrite => ({
  id: j.id, path: j.path, files: Object.keys(j.files), state: j.state, did: j.did, locked: j.locked, highRisk: highRiskFiles(Object.keys(j.files)).length > 0, pr: j.pr, error: j.error, chat: j.chat, at: j.at,
  undo: j.state === 'merged' && !jobs.some((x) => x !== j && x.at > j.at && x.path in j.files),
})
export const diffOf = (a: string, b: string) => docHunks(a, b).map((h) => [...h.del.map((l) => `- ${l}`), ...h.add.map((l) => `+ ${l}`)].join('\n')).join('\n…\n')
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
/** PR을 다시 보기까지: 처음 30분은 부를 때마다, 하루까지는 10분, 그 뒤는 한 시간에 한 번. 이레가 지나면 그만 본다 */
const gapOf = (age: number) => (age < 30 * MIN ? 0 : age < DAY ? 10 * MIN : HOUR)
export const STOP = 7 * DAY
export const sinceOf = (j: Job) => Date.parse(j.since || j.at)
/** 지금 PR을 볼 때인가 */
export const isDue = (j: Job, now: number) => !j.stopped && (!j.looked || now - Date.parse(j.looked) >= gapOf(now - sinceOf(j)))

/** 그 폴더가 받은 main의 글. 바로 가기는 글이 아니다 */
export const mainText = async (dir: string, p: string): Promise<string | null> => {
  const m = /^(\d+) blob ([0-9a-f]+)\t/.exec(await git(dir, ['ls-tree', 'refs/remotes/origin/main', '--', p], { timeout: GIT_TIMEOUT.read }))
  return m && m[1] !== '120000' ? (await blob(dir, m[2]!)) : null
}
const blob = (dir: string, sha: string) => gitBuffer(dir, ['cat-file', 'blob', sha], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'))
export const nul = (s: string) => s.split('\0').filter(Boolean)

/** PR 설명의 한 줄에 넣을 사용자의 말: 주석이나 사람을 부르는 말이 되지 않게 */
export const quoted = (s: string) => oneLineWords(s).replace(/[<>`]/g, '').replace(/@/g, '(at)').slice(0, 1000)

/** PR의 설명. 저장한 칸의 해시는 합친 커밋에 남아 그 저장이 사용자의 것임을 보인다 */
export const bodyOf = (j: Job): string => {
  const files = Object.keys(j.files), risky = highRiskFiles(files), about = files.some((f) => f.startsWith('docs/about/'))
  return [
    j.did.every((x) => x === 'compare') ? '승인하기 전에 다른 에이전트가 견준 결과를 앱이 적은 PR입니다.' : '사용자가 앱 문서 화면에서 한 일로 앱이 연 PR입니다.', '',
    ...j.lines.map((l) => `- ${l}`), ...files.map((f) => `- 바꾼 글: \`${f}\``), '',
    ...j.saved.flatMap((p) => { const f = j.files[p]; return f ? [savedLine(p, f.after)] : [] }),
    ...(j.permits.length ? [`허락: ${j.permits.join(' · ')}`] : []),
    ...(about ? [] : ['소개: 그대로 — 앱 문서의 글만 고쳐 앱의 동작은 바뀌지 않음']),
    ...(risky.length ? [`High-risk area: ${risky.join(', ')}`] : []),
    'Not done: 독립 검토를 받지 않음',
  ].join('\n')
}
export const titleOf = (j: Job): string => {
  const last = j.did.at(-1)!, what: Record<Did, string> = { save: '고침', front: '속성을 고침', words: '고침', approve: '승인함', idea: '승인함', cancel: '승인을 취소함', answer: '물음에 답함', done: '끝낸 일을 지움', add: '할 일을 더함', undo: '앞의 글로 되돌림', compare: COMPARED_TITLE }
  return `${DOC_PR}${quoted(j.title).slice(0, 80)}」 ${what[last]}`
}

/** 합치기 앞에 승인 취소를 본다. 판정과 합치는 길은 그대로다 */
export function holdCancelled(work: AppWork, held: (branch: string) => Promise<string | null>): AppWork {
  return { ...work, async merge(dir, branch, o) {
    const p = await held(branch)
    if (p) throw new WorkbenchError(409, t(`사용자가 승인을 취소한 명세의 PR이라 합치지 않습니다: ${p}. 다시 승인한 뒤 합치세요`, `The user withdrew the approval of this spec, so its pull request is not merged: ${p}. Merge after it is approved again`))
    return work.merge(dir, branch, o)
  } }
}
