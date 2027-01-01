/**
 * 프로젝트 대화가 쓰기 도구로 덮어쓰기 전에 남기는 사본 (12/25 명세 136 바꿀 것 3 · C6).
 * 커밋한 글은 git으로 되살린다. 커밋에 없는 글(추적하지 않는 파일 · 무시하는 자료 · 커밋하지 않은 고침 · 색인에만 올린 글)은 덮어쓰면 사라지므로, 쓰기 전의 파일을 그대로 둔다.
 * - 자리: 이 컴퓨터의 앱 설정 폴더 `agent-chats/write-copies/<프로젝트>/<id>/` (대화 기록 곁). 격리된 명령은 설정 폴더를 읽지도 쓰지도 못해, 에이전트가 사본을 고치거나 지우지 못한다
 * - 저장소에는 아무것도 남기지 않는다 (큰 자료가 백업 저장소로 올라가지 않게)
 * - 30일이 지난 사본은 목록에 보이지 않고, 다음 사본을 남길 때 치운다 (지금 되살리는 사본은 치우지 않는다)
 * - 되살릴 때도 지금 글을 먼저 사본으로 남긴다 (되살리기를 되돌릴 수 있게). 자리는 다시 본다: 그사이 폴더가 링크로 바뀌었을 수 있다
 * 셸로 덮어쓴 파일은 여기 오지 않는다: 쓰기 도구만 본다.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { WriteCopy } from '@rw/core/contract/research'
import { writePaths } from './agentLent.js'
import { writePlace } from './agentPlaces.js'
import { FILE_WRITE_TOOLS } from './agentPolicy.js'
import { closedTop, isProjectChat, onlyTaskFile } from './agentResearchWrite.js'
import type { RunInput } from './agentRun.js'
import { cloneFile } from './fsutil.js'
import { git } from './git.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export const COPY_DAYS = 30
/** 사본을 남기지 못해 쓰기를 막을 때 에이전트에게 돌려줄 답 */
export const COPY_FAILED = { allow: false as const, message: 'Not written: the app could not keep a copy of the current file, and its text is not in git. Tell the user; do not overwrite it another way.' }
const DAY = 24 * 60 * 60_000, BODY = 'copy', INFO = 'info.json'
const ID = /^\d{8}T\d{6}-[0-9a-f]{8}$/

/** 프로젝트 하나의 사본 폴더. chatsDir = 대화 기록 폴더 (앱 설정 폴더의 agent-chats) */
export const copyStore = (chatsDir: string, rid: string): string => path.join(chatsDir, 'write-copies', rid.replace(/[^\w.-]/g, '_'))

/**
 * 지금 파일의 글이 커밋에 있는가: HEAD의 글과 같다. git 저장소가 아니거나 물을 수 없으면 없다고 본다 (사본을 남긴다).
 * 색인에만 올린 글은 없다고 본다: 고친 뒤 다시 add하면 앞의 글은 이름 없이 떠돌다 git gc에 사라진다 (12/25 검토)
 */
export async function inGit(repo: string, file: string): Promise<boolean> {
  try {
    const now = await git(repo, ['hash-object', '--', file])
    // 이름을 무늬로 읽지 않게 (:로 시작하는 이름 등)
    return (await git(repo, ['ls-tree', 'HEAD', '--', file], { env: { GIT_LITERAL_PATHSPECS: '1' } })).split(/\s+/)[2] === now
  } catch { return false }
}

/** 기한이 지났는가: 목록 · 치우기가 함께 쓰는 기준 */
const expired = (at: string, now: Date): boolean => now.getTime() - Date.parse(at) > COPY_DAYS * DAY

function read(store: string, id: string): WriteCopy | undefined {
  try {
    const v = WriteCopy.safeParse(JSON.parse(fs.readFileSync(path.join(store, id, INFO), 'utf8')))
    return v.success && v.data.id === id && fs.statSync(path.join(store, id, BODY)).isFile() ? v.data : undefined
  } catch { return undefined }
}

/** 남은 사본, 새것부터. 기한이 지난 것은 보이지 않는다 (다음 사본을 남길 때 치운다) */
export function listCopies(store: string, now = new Date()): WriteCopy[] {
  let ids: string[] = []
  try { ids = fs.readdirSync(store).filter((n) => ID.test(n)) } catch { return [] }
  return ids.sort().reverse().flatMap((id) => read(store, id) ?? []).filter((c) => !expired(c.at, now))
}

/**
 * 쓰기 도구가 file(저장소 기준)을 덮어쓰기 전에 부른다. 남긴 사본, 남길 것이 없으면(새 파일 · 커밋한 글) undefined.
 * 사본을 남기지 못하면 던진다: 부른 쪽이 그 쓰기를 막는다. spare = 기한이 지났어도 치우지 않을 사본 (지금 되살리는 것)
 */
export async function keepCopy(o: { store: string; repo: string; file: string; chat?: string; now?: Date; spare?: string }): Promise<WriteCopy | undefined> {
  const from = path.join(o.repo, o.file), st = fs.lstatSync(from, { throwIfNoEntry: false })
  if (!st?.isFile() || await inGit(o.repo, o.file)) return undefined
  const now = o.now ?? new Date()
  const id = `${now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, '')}-${crypto.randomBytes(4).toString('hex')}`
  const dir = path.join(o.store, id)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  cloneFile(from, path.join(dir, BODY))
  const copy: WriteCopy = { id, file: o.file, at: now.toISOString(), size: st.size, ...(o.chat && { chat: o.chat }) }
  fs.writeFileSync(path.join(dir, INFO), `${JSON.stringify(copy)}\n`, { mode: 0o600 })
  prune(o.store, now, o.spare)
  return copy
}

/** 기한이 지난 사본 치우기. 치우지 못해도 쓰기는 이어 간다 */
function prune(store: string, now: Date, spare?: string): void {
  try {
    for (const id of fs.readdirSync(store).filter((n) => ID.test(n) && n !== spare)) {
      const at = read(store, id)?.at ?? new Date(fs.statSync(path.join(store, id)).mtimeMs).toISOString()
      if (expired(at, now)) fs.rmSync(path.join(store, id), { recursive: true, force: true })
    }
  } catch { /* 다음에 다시 */ }
}

/** 사본 하나를 제자리에 되살린다. 지금 글이 커밋에 없으면 먼저 사본으로 남긴다 (kept). 기한이 지났어도 아직 남아 있는 사본은 되살린다 */
export async function restoreCopy(o: { store: string; repo: string; id: string; now?: Date }): Promise<{ file: string; kept?: WriteCopy }> {
  const copy = ID.test(o.id) ? read(o.store, o.id) : undefined
  if (!copy) throw new WorkbenchError(404, t('그 사본이 없습니다 (30일이 지나면 치웁니다)', 'No such copy (copies are removed after 30 days)'))
  const at = writePlace(o.repo, [copy.file])
  if (!at || at.file !== copy.file || (at.all.some(closedTop) && !onlyTaskFile(at))) throw new WorkbenchError(409, t(`되살릴 자리가 바뀌어 되살리지 않았습니다: ${copy.file}`, `Not restored: the place changed: ${copy.file}`))
  const to = path.join(o.repo, copy.file)
  const kept = await keepCopy({ store: o.store, repo: o.repo, file: copy.file, spare: copy.id, ...(o.now && { now: o.now }) })
  fs.mkdirSync(path.dirname(to), { recursive: true })
  const tmp = `${to}.restore-${crypto.randomBytes(4).toString('hex')}`
  try { fs.copyFileSync(path.join(o.store, copy.id, BODY), tmp, fs.constants.COPYFILE_EXCL); fs.renameSync(tmp, to) } finally { fs.rmSync(tmp, { force: true }) }
  return { file: copy.file, ...(kept && { kept }) }
}

/**
 * 프로젝트 대화가 쓰기 도구로 코드 · 자료를 고치는 호출인가 (agentChatsRun.ts). 그 파일은 잡기만 하고(claims) 대화의 「고친 곳」(changed)에 넣지 않는다:
 * 화면은 「고친 곳」이 있으면 「고친 곳 검토」를 보이는데, 수정 검토에는 앱 도구로 고친 노트만 있다 (12/25 검토)
 */
export const codeWrite = (rid: string, tool: string): boolean => isProjectChat(rid) && (FILE_WRITE_TOOLS as readonly string[]).includes(tool)

/**
 * 대화의 한 차례가 받는 쓰기 도구의 몫 (agentChatsRun.ts가 실행기에 넘긴다, 명세 136 C5 · C6).
 * - fileWrites: 쓰는 프로젝트 대화만. 실행기는 격리가 실제로 걸렸을 때만 도구를 준다 (agentRunner.ts)
 * - canUseTool: 판정이 허락한 쓰기 앞에, git에 없는 글의 사본을 남긴다. 남기지 못하면 쓰지 않는다
 * 앱 고치기 대화는 그대로다: 그 파일은 작업 폴더의 git과 되돌리기가 지킨다.
 */
export function writeRun(c: { id: string; rid: string; write: string }, repo: string, chatsDir: string, decide: RunInput['canUseTool'], app: boolean): Pick<RunInput, 'canUseTool' | 'fileWrites'> {
  if (app || !isProjectChat(c.rid)) return { canUseTool: decide }
  const canUseTool: RunInput['canUseTool'] = async (tool, input, from) => {
    const d = await decide(tool, input, from), at = d.allow && (FILE_WRITE_TOOLS as readonly string[]).includes(tool) ? writePlace(repo, writePaths(input)) : null
    return at ? keepCopy({ store: copyStore(chatsDir, c.rid), repo, file: at.file, chat: c.id }).then(() => d, () => COPY_FAILED) : d
  }
  return { canUseTool, ...(c.write !== 'read' && { fileWrites: true }) }
}
