/** 개발 현황과 앱 문서의 검색 (명세 133 PR 2b). 줄을 만드는 것은 core dev-status.mjs이고, 여기서는 앱만 아는 것(대화 · 피드백)을 더해 넘긴다. 읽기만 한다 */
import type { ChatRow } from '@rw/core/contract/agentChats'
import { APP_RID } from '@rw/core/contract/agentChats'
import { buildDevStatus, devStatusText, fileWorks, fileWorksText, firstHeading, frontMatter, readTodo, STALLED_DAYS, TODO_FILE, type DevStatus, type GatheredWork, type StatusChat, type Words, type WorkWhy } from '@rw/core'
import type { AppDocSource } from '@rw/core/contract/appDocs'
import type { DevStatusReply, DocSearch, FileWorksReply } from '@rw/core/contract/devStatus'
import { LIVE } from './agentChatsStored.js'
import type { AppDocsFacts, AppDocsReader } from './appDocs.js'
import { gatherWork, keepWork, type KeptWork, type WorkGit } from './devWork.mjs'
import { git, GIT_TIMEOUT } from './git.js'

const RECENT = 12
const HITS = 40
const LINE = 120

const placeName = (s: AppDocSource): Words => (s.kind === 'pr' ? { ko: `PR #${s.pr}`, en: `PR #${s.pr}` }
  : s.kind === 'chat' ? { ko: '앱 고치기 대화의 작업 폴더', en: 'an app repair chat’s folder' } : { ko: `작업 폴더 ${s.name}`, en: `folder ${s.name}` })

/** 앱 고치기 대화만 넘긴다: 연구 대화의 이름과 글은 개발 현황에 들지 않는다 */
export const statusChats = (rows: readonly ChatRow[]): StatusChat[] => rows.filter((c) => c.rid === APP_RID && !c.archived).map((c) => ({
  id: c.id, title: c.title, state: c.state, live: LIVE.has(c.state) || !!c.live, ...(c.branch && { branch: c.branch }), ...(c.waiting?.kind === 'question' && { question: c.waiting.text }),
}))

// ---------- 하는 일 (명세 135) ----------
/** 묻는 쪽이 하는 일을 기다리는 시간. `pnpm agent:dev-status`는 앱의 답을 4초만 기다린다 */
const WAIT_MS = 3500
/** 하는 일을 끝까지 합쳐 보는 시간의 한도. 물은 쪽이 돌아간 뒤에도 이어서 모은다 */
const WORK_MS = 60_000
/** 앱이 도는 폴더와 따로 둔 작업 폴더, 앱 고치기 대화의 작업 폴더들이 있는 곳. 앱이 켜질 때 정한다 (app.ts) */
let places: () => { work?: string | undefined; chats?: string | undefined } = () => ({})
export function setWorkPlaces(f: typeof places): void { places = f }

/** 던지지 않고 종료 값을 준다. 앱 고치기 대화의 폴더에서 도는 git은 git.ts가 격리로 감싼다 */
const workGit: WorkGit = async (dir, args, { env, input }) => {
  try { return { code: 0, out: await git(dir, args, { timeout: GIT_TIMEOUT.read, env, ...(input !== undefined && { input }) }) } } catch (e) {
    const of = (k: string): unknown => (e && typeof e === 'object' ? Reflect.get(e, k) : undefined), code = of('code'), out = of('stdout')
    return { code: typeof code === 'number' ? code : -1, out: typeof out === 'string' ? out : '' }
  }
}
/** 같은 때에 여럿이 물어도 한 번만 모은다 */
const gathering = new Map<string, Promise<WorkRead>>(), memos = new Map<string, { memo: Map<string, unknown>; kept: KeptWork }>()
/** 끝까지 합쳐 본 마지막 결과 */
const whole = new Map<string, { at: string; work: GatheredWork }>()
/** 한도를 넘겨 멈춘 때(ms). 이만큼은 다시 모으지 않고 멈췄다고 답한다. 그 뒤에는 keepWork가 외운 git의 답을 써서 견준 데서 이어 간다 */
const stopped = new Map<string, number>(), REST_MS = 60_000
/**
 * 하는 일. 이 저장소의 폴더는 읽기가 주는 할 일 파일의 자리에서 안다. 그 파일이 없는 폴더면 하는 일을 모으지 않는다.
 * wait(ms) 안에 끝나지 않으면 앞서 끝까지 모은 것을 asOf와 함께 주고, 없으면 null이다. 덜 본 결과는 주지 않는다: 이미 합친 일 수백 개가 섞인다 (12/27).
 * wait가 Infinity면 앞서 모은 것을 쓰지 않는다
 */
export async function workOf(docs: AppDocsReader, facts: Promise<AppDocsFacts | null>, at: string, wait = WAIT_MS): Promise<GatheredWork | null> {
  return (await readWork(docs, facts, at, wait)).work
}
/** 하는 일과, 지금 것을 모르면(work가 null이거나 asOf가 있으면) 그 까닭. 까닭이 없으면 읽지 못한 것이다 */
interface WorkRead { work: GatheredWork | null; workWhy?: WorkWhy }
/** limit = 모으는 시간의 한도 (시험이 줄인다) */
export async function readWork(docs: AppDocsReader, facts: Promise<AppDocsFacts | null>, at: string, wait = WAIT_MS, limit = WORK_MS): Promise<WorkRead> {
  const file = (await docs.file(TODO_FILE))?.fullPath
  if (!file) return { work: null }
  const root = file.slice(0, -TODO_FILE.length - 1)
  const held = memos.get(root) ?? { memo: new Map<string, unknown>(), kept: keepWork() }
  memos.set(root, held)
  const gather = (): Promise<WorkRead> => {
    const until = Date.now() + limit
    const run = gatherWork({ root, ...held, ...places(), git: workGit, prs: facts.then((f) => f?.prs ?? []), since: Date.parse(at) - STALLED_DAYS * 86_400_000, until })
      .catch((e: unknown) => { console.warn(`개발 현황: 하는 일을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`); return null })
      .then((r): WorkRead => {
        if (r && !r.cut) { stopped.delete(root); whole.set(root, { at, work: r }); return { work: r } }
        // 첫 git부터 한도를 넘기면 cut 없이 null이 온다
        if (!r && Date.now() < until) return { work: null }
        stopped.set(root, Date.now())
        return { work: null, workWhy: 'stopped' }
      })
      .finally(() => gathering.delete(root))
    gathering.set(root, run)
    return run
  }
  if (wait === Infinity) return gathering.get(root) ?? gather()
  const resting = Date.now() - (stopped.get(root) ?? -Infinity) < REST_MS
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<WorkRead>((r) => { timer = setTimeout(() => r({ work: null, workWhy: 'collecting' }), wait) })
  const got = await Promise.race([gathering.get(root) ?? (resting ? { work: null, workWhy: 'stopped' as const } : gather()), late]), last = whole.get(root)
  clearTimeout(timer)
  return got.work || !last ? got : { ...got, work: { ...last.work, asOf: last.at } }
}

/** 이 파일들을 고치는 다른 일의 글 (12/27). not = 묻는 대화의 브랜치 */
export async function fileWorksOf(docs: AppDocsReader, o: { files: string[]; chats: StatusChat[] | null; at: string; not?: string | undefined; max?: number | undefined }): Promise<FileWorksReply | undefined> {
  const read = docs.facts(), work = readWork(docs, read, o.at).catch((): WorkRead => ({ work: null })), f = await read
  if (!f) return undefined
  const r = fileWorks(o.files, { prs: f.prs, ...await work, chats: o.chats, at: o.at, prsAt: f.list.prs.at, prsError: f.list.prs.error, not: o.not })
  return { count: r.rows.length, found: !!(r.rows.length || r.idle || r.others), gaps: r.gaps.map((g) => g.ko), text: fileWorksText(o.files, r, o.max) }
}

/** chats가 null이면 앱 없이 모은 것과 같다 */
export function devStatusOf(f: AppDocsFacts, { chats, feedback, at, work, workWhy }: { chats: StatusChat[] | null; feedback: number | null; at: string } & Partial<WorkRead>): DevStatus {
  return buildDevStatus({
    specs: [
      ...f.list.docs.flatMap((d) => (d.spec ? [{ spec: d.spec, revisit: d.revisit, ...(d.course && { branches: d.course.branches }) }] : [])),
      ...f.list.drafts.flatMap((d) => (d.trusted && d.spec ? [{ spec: d.spec, from: d.sources[0]!.id, where: placeName(d.sources[0]!), prs: d.sources.flatMap((s) => (s.pr === null ? [] : [s.pr])) }] : [])),
    ],
    prs: f.prs, merged: f.merged, todo: readTodo(f.todo), feedback, chats, version: f.version, repo: f.repo, at, mainAt: f.list.fetchedAt, prsAt: f.list.prs.at, prsError: f.list.prs.error, ...(work !== undefined && { work, workWhy }),
  })
}

/** 갈래 이름이 틀리면 null */
export async function devStatus(docs: AppDocsReader, o: { chats: StatusChat[] | null; feedback: number | null; at: string }, name?: string): Promise<DevStatusReply | null | undefined> {
  const read = docs.facts(), work = readWork(docs, read, o.at).catch((): WorkRead => ({ work: null })), facts = await read
  if (!facts) return undefined
  const status = devStatusOf(facts, { ...o, ...await work }), text = devStatusText(status, name)
  return text === null ? null : { status, text, recent: facts.recent.slice(0, RECENT) }
}

/** 제목 · 파일 이름 · 본문에서 찾는다. 제목이나 이름에 있는 글이 먼저다. 띄어 쓴 낱말은 모두 있어야 한다 */
export async function searchDocs(docs: AppDocsReader, q: string): Promise<DocSearch> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return { hits: [], more: 0 }
  const has = (s: string) => { const low = s.toLowerCase(); return words.every((x) => low.includes(x)) }
  const named: DocSearch['hits'] = [], inside: DocSearch['hits'] = []
  for (const [path, text] of await docs.texts()) {
    const front = frontMatter(text), titles = `${firstHeading(front?.body ?? text) ?? ''}\n${/^title:[\s\S]*?(?=^\S|$(?![\s\S]))/m.exec(front?.yaml ?? '')?.[0] ?? ''}`
    if (has(`${path}\n${titles}`)) { named.push({ path, line: null }); continue }
    if (!has(text)) continue
    // 낱말이 모두 든 줄, 없으면 첫 낱말이 든 줄
    const lines = (front?.body ?? text).split('\n'), line = lines.find(has) ?? lines.find((l) => l.toLowerCase().includes(words[0]!)) ?? ''
    const at = Math.max(0, line.toLowerCase().indexOf(words[0]!) - 30)
    inside.push({ path, line: line ? `${at > 0 ? '…' : ''}${line.slice(at, at + LINE).trim()}` : null })
  }
  const all = [...named, ...inside]
  return { hits: all.slice(0, HITS), more: Math.max(0, all.length - HITS) }
}
