/**
 * 앱 문서 화면이 읽는 글 (명세 133 PR 2a). 읽기만 한다: 파일을 쓰지 않고 git fetch도 하지 않는다(받기는 앱 업데이트가 한다). 고치는 길은 appDocsWrite.ts이고,
 * 아직 합치지 않은 고침은 pending으로 받아 글 위에 얹어 보인다: 화면 · 수 · 개발 현황이 같은 글을 읽는다.
 * - main의 글: 받아 둔 origin/main에서 git으로 읽는다. 앱 폴더의 파일을 읽으면 앱을 업데이트해야 바뀌고 컴퓨터마다 다르게 보인다.
 *   한 커밋의 글은 바뀌지 않으므로 커밋마다 한 번 읽어 둔다
 * - 초안: main에 한 번도 없던 명세 · 목표. 앱 고치기 대화의 작업 폴더, 앱 밖 작업 폴더(git worktree list), 열린 PR에서 찾는다
 * - 저장소가 공개라 누구나 PR을 열 수 있다: 이 저장소의 브랜치에서 이 컴퓨터의 gh 계정이 연 PR만 글을 읽는다. 다른 PR은 제목만 준다
 * - 주는 파일은 여기서 찾아 둔 것뿐이다: 받은 경로로 디스크를 열지 않고, 목록에 있는 이름인지만 본다
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { z } from 'zod'
import { ABOUT_MD_DIRS, branchAgent, branchOnly, changedAfterApproval, ciOf, docTabOf, firstHeading, frontMatter, historyRow, isProtected, joinJudged, JUDGED_GREP, linkSpecPrs, lostJudgments, nameStatus, prDid, openTodos, PRESSED_GREP, PROTECTED_LIST_FILE, protectedPaths, readJudged, readPressed, readSpecDoc, readTodo, realFrom, repoWeb, revisitOf, sameSpec, specApproval, specHistory, specJudgments, specLines, specLinkOf, specProgress, TODO_FILE, todoAsks, touchesSecret, withJudged, withReason, type HistoryRow, type JudgedOn, type PressedOn, type RealEvidence, type SpecDoc, type SpecPr, type StatusPr } from '@rw/core'
import type { AppDoc, AppDocCheck, AppDocCourse, AppDocFile, AppDocs, AppDocSource, AppDocsTree, AppDocWrite, AppDraft } from '@rw/core/contract/appDocs'
import { seenTexts, sha256 } from './appDocsApproval.js'
import { didReader } from './appDocsDid.js'
import { foldersInOrder } from './devWork.mjs'
import { isInside } from './fsutil.js'
import { git, gitBuffer, GIT_TIMEOUT } from './git.js'
import { highRiskFiles } from './highRisk.js'
import { t } from './i18n.js'
import { parseWorktrees, type RepoGh } from './repoStatus.js'
import type { SpecTalks } from './specTalks.js'

const MAIN = 'refs/remotes/origin/main'
const MAX_TEXT = 1024 * 1024
/** 확인의 기록을 읽지 못한 main을 다시 읽기까지 (ms) */
const REREAD = 30_000
/** 열린 PR을 다시 묻기까지: 화면을 자주 열어도 GitHub에는 1분에 한 번만 묻는다. 실패도 그만큼 쉰다 */
const PRS_MS = 60_000
/** 작업 폴더의 초안을 다시 훑기까지 */
const FOLDERS_MS = 10_000
const MAX_FOLDERS = 60
const MAX_PR_DRAFTS = 40

const DRAFT = /^\.agents\/(?:specs|goals)\/(?!README\.md$)[^/\\]+\.md$/
const isSpecOrGoal = (p: string) => /^\.agents\/(?:specs|goals)\/(?:archive\/)?(?!README\.md$)[^/]+\.md$/.test(p)
const isAbout = (p: string) => p.endsWith('.md') && ABOUT_MD_DIRS.some((d) => p.startsWith(`${d}/`))
/** 앱 문서에 드는 글: 소개 · 에이전트 지침과 기록 · 안내서. 시험 자료(fixtures/)와 틀(templates/)은 모든 파일 보기에서만 본다 */
const isDoc = (p: string) => p.endsWith('.md') && (isAbout(p) || /^(?:\.agents|docs)\//.test(p) || !p.includes('/'))

const read = (root: string, args: string[]) => git(root, args, { timeout: GIT_TIMEOUT.read, env: { GIT_OPTIONAL_LOCKS: '0' } })
const iso = (ms: number) => new Date(ms).toISOString()

interface Blob { sha: string; size: number; file: boolean }
interface Main { commit: string; blobs: Map<string, Blob>; texts: Map<string, string>; updated: Map<string, string>; merged: SpecPr[]; locks: string[] | null; tabs: Tabs; seen: Map<string, Seen>; /** 사용자가 앱에서 누른 「확인함」: 앱이 연 PR의 커밋에 남은 것 */ pressed: (file: string) => PressedOn | null; /** 사용자가 앱에서 다르게 정한 판단 */ judged: (file: string) => JudgedOn; /** 확인의 기록을 읽지 못했다 */ unread: boolean; /** 근거가 가리키는 PR과 파일이 main에 있는가 (명세 133 「완료의 뜻」) */ real: RealEvidence }
/** docs/about/index.yaml의 tabs에서 글의 자리를 정하는 칸만 (core docTabOf) */
export const Tabs = z.object({ tabs: z.array(z.object({ id: z.string(), folder: z.string().optional(), file: z.string().optional(), groups: z.array(z.object({ items: z.array(z.union([z.string(), z.object({ folder: z.string() })])) })).optional() })) })
type Tabs = Parameters<typeof docTabOf>[0]
/** 명세 · 목표 한 장을 승인한 때의 글과 견준 때의 글 (없거나 모르면 null) */
interface Seen { approvedText: string | null; comparedText: string | null }
/** 아직 main에 없는 고침 (appDocsWrite.ts) */
export interface PendingDocs {
  /** 그 글(main이면 from 없음)에 얹을 글. 얹을 것이 없으면 받은 글 그대로 */
  text(path: string, text: string, from?: string): string
  /** 얹은 것 가운데 사용자가 다섯 칸을 고쳐 저장한 글. 없으면 null */
  saved(path: string, from?: string): string | null
  /** 아직 합치지 않은 「확인함」과 다르게 정한 판단, 「다시 열기」로 옮길 자리 (없으면 null) */
  marks(path: string): { pressed: PressedOn; opened: string | null; judged?: JudgedOn }
  writes(): AppDocWrite[]
  checks(): AppDocCheck[]
}
/** 글 한 장의 지금: raw = 읽은 그대로, text = 고침을 얹은 글 */
export interface DocNow { path: string; raw: string; text: string; commit: string; locked: boolean; tab: string | undefined; doc: AppDoc | AppDraft | undefined; source: AppDocSource | undefined; /** 사용자가 앱에서 다르게 정한 판단의 기록: 저장과 되돌리기가 앞의 기록과 견준다 (core judgedIn) */ judged: JudgedOn }
interface OpenPr extends SpecPr, Pick<StatusPr, 'draft' | 'ci' | 'auto'> { state: 'open'; trusted: boolean; title: string; url: string; oid: string; updatedAt: string }
/** 작업 폴더에서 찾은 글. text와 source는 초안과 같다 */
interface Draft { path: string; text: string | null; title: string; trusted: boolean; updated: string | null; source: AppDocSource; file: string | null }

/** gh pr list --json의 답 */
const GhPrs = z.array(z.object({
  number: z.number().int(), title: z.string(), headRefName: z.string(), headRefOid: z.string(), author: z.object({ login: z.string() }),
  isCrossRepository: z.boolean(), files: z.array(z.object({ path: z.string() })), updatedAt: z.string(), url: z.string(), body: z.string().default(''),
  isDraft: z.boolean().default(false), statusCheckRollup: z.array(z.record(z.string(), z.unknown())).nullish(), autoMergeRequest: z.unknown().optional(),
}))

const words = (v: unknown): { ko: string; en?: string } | null => {
  if (typeof v === 'string' && v.trim()) return { ko: v.trim() }
  if (!v || typeof v !== 'object') return null
  const ko: unknown = Reflect.get(v, 'ko'), en: unknown = Reflect.get(v, 'en')
  return typeof ko === 'string' && ko.trim() ? { ko: ko.trim(), ...(typeof en === 'string' && en.trim() && { en: en.trim() }) } : null
}

/** 명세 · 목표가 아닌 글의 제목과 한 줄 설명 */
function headOf(file: string, text: string): Pick<AppDoc, 'title' | 'summary'> {
  const front = frontMatter(text)
  let y: unknown
  try { y = front ? YAML.parse(front.yaml) : null } catch { y = null }
  const at = (k: string): unknown => (y && typeof y === 'object' ? Reflect.get(y, k) : undefined)
  return { title: words(at('title')) ?? { ko: firstHeading(front?.body ?? text) ?? path.posix.basename(file, '.md') }, summary: words(at('summary')) ?? words(at('description')) }
}

/** 「건드릴 영역」 가운데 고위험이거나 잠긴 파일. 「내가 읽을 것」에 없어도 앱이 보인다 */
const riskOf = (spec: SpecDoc | null, locks: string[] | null): string[] => (spec ? [...new Set([...highRiskFiles(spec.paths), ...spec.paths.filter((p) => locks && isProtected(p, locks))])].sort() : [])
/** 승인한 명세의 진행과 판단. 다 만든 명세에는 PR이 없는 단위를 「기다림」으로 보이지 않는다 */
const courseOf = (spec: SpecDoc | null, text: string, prs: SpecPr[], branches: AppDocCourse['branches'], judged?: JudgedOn): AppDocCourse | null => (spec?.kind === 'spec' && spec.approved && !spec.design
  ? { units: specProgress(text, { file: spec.file, prs, approvedOn: spec.approvedOn, left: !spec.archived && spec.state !== '완료' && spec.state !== '확인 기다림' }), judgments: specJudgments(text, judged), lost: lostJudgments(text, judged ?? {}), branches } : null)
interface DocIn { updated: string | null; locked: boolean; prs?: SpecPr[]; seen?: Seen; locks?: string[] | null; branches?: AppDocCourse['branches']; pressed?: PressedOn | null; opened?: string | null; judged?: JudgedOn; /** main의 글: 근거가 진짜인지 본다 */ real?: RealEvidence }
const docOf = (file: string, text: string, o: DocIn): AppDoc => {
  const spec: SpecDoc | null = isSpecOrGoal(file) ? readSpecDoc(text, { file: o.opened ?? file, prs: o.prs ?? [], updated: o.updated, pressed: o.pressed, real: o.real, ...o.seen }) : null
  return { path: file, ...(spec ? { title: { ko: spec.title }, summary: spec.summary ? { ko: spec.summary } : null } : headOf(file, text)), updated: o.updated, locked: o.locked, highRisk: highRiskFiles([file]).length > 0, spec, course: courseOf(spec, text, o.prs ?? [], o.branches ?? [], o.judged), risk: riskOf(spec, o.locks ?? null), chars: text.length }
}

/**
 * 글마다 지난번에 읽은 결과. docOf는 받은 것만 보므로, 받은 것이 모두 같으면 그 결과를 다시 준다 (12/26: 목록을 부를 때마다 글 300장을 다시 읽어 0.15초씩 서버가 멈췄다).
 * 긴 글은 그대로, 나머지는 적은 글로 견준다: null(기록을 읽지 못함)과 없음을 다르게 본다. 결과는 여럿이 함께 쓰니 고치지 않는다
 */
export function docMemo(make: typeof docOf = docOf): typeof docOf {
  const had = new Map<string, { same: unknown[]; doc: AppDoc }>()
  return (file, text, o) => {
    const { seen, real, ...rest } = o
    const same = [text, seen?.approvedText, seen?.comparedText, real, ...Object.entries(rest).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}:${JSON.stringify(v)}`)]
    const was = had.get(file)
    if (was && was.same.length === same.length && was.same.every((x, i) => x === same[i])) return was.doc
    const doc = make(file, text, o)
    had.set(file, { same, doc })
    return doc
  }
}
/** 명세마다 그 명세를 고쳤거나 가리키는 PR만. 고르는 규칙은 core specPrs이고, 여기서는 그 규칙에 들 수 없는 PR을 미리 뺀다: 명세마다 PR 1,600개를 훑지 않게 */
export function prsBySpec(prs: readonly SpecPr[]): (file: string) => SpecPr[] {
  const key = (f: string) => f.replace('/archive/', '/'), by = new Map<string, SpecPr[]>()
  for (const p of prs) for (const k of new Set([...(p.claim ? [p.claim] : []), ...(p.specs ?? []), ...p.files.filter((f) => f.startsWith('.agents/specs/'))].map(key))) by.set(k, [...(by.get(k) ?? []), p])
  return (file) => by.get(key(file)) ?? []
}

/** 개발 현황과 검색이 쓰는 것 (devStatus.ts). list와 같은 때에 모은 것이라 명세의 상태와 수가 목록과 같다 */
export interface AppDocsFacts {
  list: AppDocs
  prs: OpenPr[]
  /** 새것부터 */
  merged: { number: number; title: string; date: string }[]
  /** 할 일 파일의 글. 없으면 빈 글 */
  todo: string
  /** 가장 새 공개판의 태그 */
  version: string | null
  repo: string | null
  /** 앱 문서에 드는 글의 경로, 최근에 바뀐 것부터 */
  recent: string[]
}
export interface AppDocsReader {
  /** main에 합친 PR의 한 일을 GitHub의 설명에서 읽는다. 합친 PR이 아니면 null. 읽은 것은 다시 묻지 않는다 */
  didOf(number: number): Promise<string[] | null>
  /** 관리자 앱이 아니면 null */
  facts(): Promise<AppDocsFacts | null>
  /** 화면에 보이는 글의 원문 (검색) */
  texts(): Promise<ReadonlyMap<string, string>>
  list(): Promise<AppDocs>
  tree(): Promise<AppDocsTree | null>
  file(rel: string, from?: string): Promise<AppDocFile | null>
  /** 고칠 글 한 장의 지금 (관리자 앱의 앱 문서에 있는 글만) */
  now(rel: string, from?: string): Promise<DocNow | null>
  /** 견줄 글이 바뀌었는지 보는 값: main의 커밋 · 합치지 않은 고침 · 대화의 작업 폴더에 있는 명세. GitHub를 부르지 않고 목록도 만들지 않는다 */
  stamp(): Promise<string>
  /** 그 글을 고치는 열린 PR (이 컴퓨터의 계정이 연 것만) */
  prsOn(rel: string): Promise<{ number: number; branch: string; title: string }[]>
  /** 그 번호의 PR이 열려 있나. 열린 PR 목록을 제대로 읽지 못했으면 null: 보이지 않는 것이 닫힌 것은 아니다 */
  prOpen(n: number): Promise<boolean | null>
  /** 그 경로를 적은 main의 파일들 (그 글 자신은 빼고) */
  mentions(rel: string): Promise<string[]>
}

/** root = 앱 저장소(내려받은 앱은 앱 폴더), work = 앱이 도는 폴더와 따로 둔 작업 폴더(registry.workFolder), chats = 앱 고치기 대화의 작업 폴더들이 있는 곳, gh = 열린 PR을 읽는 길 (없으면 PR을 읽지 않는다) */
export function appDocsReader({ root, admin, work, chats, gh, now = Date.now, pending, talks, running }: { root: string; admin: boolean; work?: () => string | undefined; chats?: string; gh?: RepoGh; now?: () => number; pending?: PendingDocs; /** 명세의 물음과 답의 원문 (specTalks.ts). 공개 글에는 정한 결과만 있다 */ talks?: Pick<SpecTalks, 'fill' | 'entry'> | undefined; /** 도는 앱의 잠긴 글 목록 (protectedList.ts readProtectedList). 앱 안 에이전트는 이것으로 막는다 */ running?: () => readonly string[] | null }): AppDocsReader {
  const readDoc = docMemo()
  /** 떼어 둔 물음 · 「아님」의 이유 · 다르게 정한 말에 원문을 채운다. 상태와 승인은 공개 글에서 이미 읽은 그대로다 */
  const talked = <T extends { spec: SpecDoc | null; course?: AppDocCourse | null }>(x: T): T => {
    if (!admin || !talks || !x.spec) return x
    const { file, questions, conditions } = x.spec, entry = (id: string) => talks.entry(file, id)
    const list = conditions.list.map((c) => withReason(c, entry)), judged = x.course?.judgments.map((j) => withJudged(j, entry))
    // 채울 것이 없으면 받은 것 그대로: 글 300장을 부를 때마다 새로 만들지 않는다
    if (!questions.some((q) => q.talk) && list.every((c, i) => c === conditions.list[i]) && !judged?.some((j, i) => j !== x.course!.judgments[i])) return x
    return { ...x, spec: { ...x.spec, questions: talks.fill(file, questions), conditions: { ...conditions, list } }, ...(x.course && judged && { course: { ...x.course, judgments: judged } }) }
  }
  let main: Promise<Main> | undefined, mainAt = '', rereadAt = Infinity

  /** 이 폴더가 앱 저장소의 맨 위일 때만 git을 쓴다: 앱을 푼 곳이 우연히 남의 저장소 안이면 그 저장소를 읽지 않는다 */
  async function commitOf(): Promise<string | null> {
    try {
      if (fs.realpathSync(await read(root, ['rev-parse', '--show-toplevel'])) !== fs.realpathSync(root)) return null
      return await read(root, ['rev-parse', '--verify', '--quiet', `${MAIN}^{commit}`]) || null
    } catch { return null }
  }

  async function readMain(commit: string): Promise<Main> {
    const blobs = new Map<string, Blob>()
    for (const l of (await read(root, ['ls-tree', '-r', '-l', '-z', commit])).split('\0')) {
      const m = /^(\d+) (\w+) ([0-9a-f]+) +(\d+|-)\t([\s\S]+)$/.exec(l)
      // 링크(120000)와 다른 저장소(160000)는 목록에는 보이고 글은 주지 않는다
      if (m) blobs.set(m[5]!, { sha: m[3]!, size: Number(m[4]) || 0, file: m[2] === 'blob' && m[1] !== '120000' })
    }
    const wanted = [...blobs].filter(([p, b]) => b.file && b.size <= MAX_TEXT && isDoc(p) && !touchesSecret(p))
    const texts = await readBlobs(wanted)
    const updated = new Map<string, string>(), merged: SpecPr[] = [], commits: HistoryRow[] = []
    // 날짜는 이 컴퓨터의 날짜다: GitHub가 합친 커밋은 UTC라, 그대로 읽으면 승인한 날 아침에 합친 것이 승인보다 앞선 것이 된다
    for (const block of (await read(root, ['log', '--first-parent', '-M', '--name-status', '--date=short-local', '--format=%x01%cd%x09%H%x09%s%x02%b%x02', commit])).split('\x01').slice(1)) {
      const [head = '', body = '', rest = ''] = block.split('\x02'), { files, adds } = nameStatus(rest)
      const [date = '', id = '', title = ''] = head.split('\t'), n = /\(#(\d+)\)$/.exec(title)?.[1]
      for (const f of files) if (!updated.has(f)) updated.set(f, date)
      if (n) merged.push({ number: Number(n), title, body: specLines(body), did: prDid(body), branch: '', state: 'merged', date, files, adds })
      commits.push(historyRow(id, title, rest))
    }
    let locks: string[] | null = null
    try { locks = protectedPaths(texts.get(PROTECTED_LIST_FILE) ?? '') } catch (e) { console.warn(`앱 문서: 잠긴 글 목록을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`) }
    let tabs: Tabs = []
    try {
      tabs = Tabs.parse(YAML.parse(await read(root, ['cat-file', 'blob', `${commit}:docs/about/index.yaml`]))).tabs
    } catch { /* 이름 목록이 없거나 읽지 못하는 저장소: 모두 읽기만 한다 */ }
    const seen = new Map((await Promise.all([...texts].filter(([p]) => isSpecOrGoal(p) && !p.includes('/archive/')).map(async ([p, text]) => [p, await seenOf(p, text, updated.get(p) ?? null)] as const))).filter(([, v]) => v.approvedText !== null || v.comparedText !== null))
    // 읽지 못한 것(null)은 빈 기록이 아니다: 확인을 세지 않고 완료로도 보지 않으며, 다음에 다시 읽는다 (mainNow)
    const said = await read(root, ['log', '--first-parent', '--reverse', ...PRESSED_GREP, JUDGED_GREP, '--format=%x01%B%n%x02%H', commit]).then((o) => o.split('\x01').slice(1), () => null)
    if (!said) console.warn('앱 문서: 앱이 적은 확인의 기록을 읽지 못했습니다. 다시 읽을 때까지 확인을 세지 않습니다')
    return { commit, blobs, texts, updated, merged, locks, tabs, seen, pressed: readPressed(said, specHistory(blobs.keys(), commits)), judged: readJudged(said ?? []), unread: !said, real: realFrom(merged.map((p) => p.number), blobs.keys(), await read(root, ['remote', 'get-url', 'origin']).catch(() => null)) }
  }

  const blobAt = (commit: string, file: string): Promise<string | null> => gitBuffer(root, ['cat-file', 'blob', `${commit}:${file}`], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'), () => null)
  const seenOf: (file: string, text: string, updated: string | null) => Promise<Seen> = seenTexts({ main: MAIN, read: (args) => read(root, args), blobAt })

  /** 글 여럿을 git 한 번으로 읽는다: git show가 이어 붙여 낸 바이트를 알고 있는 크기로 자른다 */
  async function readBlobs(list: [string, Blob][]): Promise<Map<string, string>> {
    const out = new Map<string, string>()
    // 명령줄 길이 한도를 넘지 않게 나눈다
    for (let i = 0; i < list.length; i += 200) {
      const part = list.slice(i, i + 200)
      const buf = await gitBuffer(root, ['show', '--no-textconv', ...part.map(([, b]) => b.sha)], { timeout: GIT_TIMEOUT.read })
      let at = 0
      for (const [p, b] of part) { out.set(p, buf.subarray(at, at + b.size).toString('utf8')); at += b.size }
      if (at !== buf.length) throw new Error('git show returned an unexpected size')
    }
    return out
  }

  const mainNow = async (): Promise<Main | null> => {
    const commit = await commitOf()
    if (!commit) return null
    if (!main || mainAt !== commit || now() >= rereadAt) {
      mainAt = commit; rereadAt = Infinity
      const p = readMain(commit)
      main = p
      // 확인의 기록만 읽지 못했으면 잠깐 그대로 쓰고(완료로 보지 않는다) 다시 읽는다: 부를 때마다 온 main을 읽지 않게
      p.then((m) => { if (m.unread && main === p) rereadAt = now() + REREAD }, () => { if (main === p) main = undefined })
    }
    return main
  }

  let prs: OpenPr[] = [], prsAt: string | null = null, prsError: string | null = null, prsTried = -Infinity, prsBusy: Promise<void> | undefined, me: string | undefined
  const prTexts = new Map<string, Promise<string | null>>(), missed = new Set<string>()

  async function readPrs(run: RepoGh): Promise<void> {
    try {
      // 이 컴퓨터의 계정을 모르면 모든 PR을 남의 것으로 본다
      me ??= await run(root, ['api', 'user', '--jq', '.login']).then((s) => s.trim() || undefined, () => undefined)
      const raw = GhPrs.parse(JSON.parse(await run(root, ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,headRefName,headRefOid,author,isCrossRepository,files,updatedAt,url,body,isDraft,statusCheckRollup,autoMergeRequest'])))
      const list = raw.map((p): OpenPr => ({ number: p.number, title: p.title, body: p.body, branch: p.headRefName, oid: p.headRefOid, url: p.url, updatedAt: p.updatedAt, state: 'open', files: p.files.map((f) => f.path), trusted: !!me && !p.isCrossRepository && p.author.login === me, draft: p.isDraft, ci: ciOf(p.statusCheckRollup), auto: !!p.autoMergeRequest }))
      for (const k of missed) prTexts.delete(k)
      missed.clear()
      prs = list; prsAt = iso(now())
      // 계정을 모르면 누가 무엇을 맡았는지도 모른다
      prsError = me ? null : t('이 컴퓨터의 GitHub 계정을 알 수 없습니다', 'The GitHub account of this computer is not known')
    } catch (e) {
      const err: unknown = e && typeof e === 'object' ? Reflect.get(e, 'stderr') : undefined
      prsError = (typeof err === 'string' && err.trim() ? err : e instanceof Error ? e.message : String(e)).trim().split('\n')[0]!.slice(0, 200)
    }
  }
  /** 열린 PR: 1분에 한 번, 동시에 여럿이 물어도 한 번만. 실패하면 앞서 읽은 것을 그대로 쓴다 */
  async function freshPrs(): Promise<void> {
    if (!gh || !admin) return
    if (!prsBusy && now() - prsTried >= PRS_MS) { prsTried = now(); prsBusy = readPrs(gh).finally(() => { prsBusy = undefined }) }
    await prsBusy
  }

  /** 믿는 PR의 글 한 장: 받아 둔 커밋이면 git에서, 아니면 GitHub에서. 같은 커밋의 글은 한 번만 읽고, 읽지 못한 것은 다음에 PR을 물을 때 다시 읽는다 */
  function prText(run: RepoGh, p: OpenPr, file: string): Promise<string | null> {
    if (!/^[0-9a-f]{40,64}$/.test(p.oid)) return Promise.resolve(null)
    const key = `${p.oid}:${file}`
    let text = prTexts.get(key)
    if (!text) {
      text = gitBuffer(root, ['cat-file', 'blob', key], { timeout: GIT_TIMEOUT.read }).then((b) => b.toString('utf8'))
        .catch(() => run(root, ['api', '-H', 'Accept: application/vnd.github.raw+json', `repos/{owner}/{repo}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=${p.oid}`]))
        .then((s) => (s.length <= MAX_TEXT ? s : null), () => { missed.add(key); return null })
      prTexts.set(key, text)
    }
    return text
  }

  let folders: Promise<Draft[]> | undefined, foldersAt = -Infinity
  /** 믿는 PR을 맡은 앱 고치기 대화 */
  const chatOf = (p: OpenPr) => (p.trusted ? branchAgent(p.branch).chat : null)
  /** 그 초안을 제 PR로 올린 대화의 폴더에 있는 글인가 */
  const isOwn = (d: Draft) => d.source.kind === 'chat' && prs.some((p) => { const chat = chatOf(p); return !!chat && d.source.name.endsWith(chat) && p.files.includes(d.path) })
  /** 작업 폴더의 초안: 정해진 두 폴더 바로 아래의 보통 파일만 본다. 링크는 따라가지 않는다 */
  async function readFolders(): Promise<Draft[]> {
    const places = [...new Set([root, work?.()].filter((d): d is string => !!d).map(real))]
    // 첫째 덩어리(저장소 자신)를 빼는 함수라 빈 덩어리를 앞에 붙여 모두 받는다
    const listed = (await Promise.all(places.map((d) => read(d, ['worktree', 'list', '--porcelain']).then((o) => parseWorktrees(`worktree -\n\n${o}`).filter((w) => !w.missing).map((w) => real(w.dir)), () => [])))).flat()
    let ids: string[] = []
    try { if (chats) ids = fs.readdirSync(chats, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name) } catch { /* 앱 고치기 대화가 없다 */ }
    const base = chats && real(chats)
    // 한도는 갈래마다 따로다: 대화가 많아도 앱 밖 작업 폴더가 빠지지 않는다
    const dirs = [
      ...foldersInOrder(ids.map((id) => path.join(base!, id)), prs.flatMap((p) => chatOf(p) ?? [])).slice(0, MAX_FOLDERS).map((dir) => ({ dir, kind: 'chat' as const })),
      ...foldersInOrder([...new Set([...places, ...listed])].filter((d) => !base || !isInside(base, d))).slice(0, MAX_FOLDERS).map((dir) => ({ dir, kind: 'folder' as const })),
    ]
    const origin = await read(root, ['remote', 'get-url', 'origin']).catch(() => null)
    const used = new Set<string>()
    const out: Draft[] = []
    for (const { dir, kind } of dirs) {
      const found = ['.agents/specs', '.agents/goals'].flatMap((sub) => draftsIn(dir, sub))
      // 같은 곳에 다른 앱을 고치는 대화의 폴더도 있다: 앱 저장소의 사본만 본다
      if (!found.length || !origin || await read(dir, ['remote', 'get-url', 'origin']).catch(() => null) !== origin) continue
      const name = path.basename(dir)
      let id = `${kind}:${name}`
      for (let i = 2; used.has(id); i++) id = `${kind}:${name}:${i}`
      used.add(id)
      out.push(...found.map((d): Draft => ({ ...d, title: '', trusted: true, source: { id, kind, name, pr: null, url: null } })))
    }
    return out
  }
  const real = (d: string) => { try { return fs.realpathSync(d) } catch { return d } }
  function draftsIn(dir: string, sub: string): Pick<Draft, 'path' | 'text' | 'updated' | 'file'>[] {
    const at = path.join(dir, sub)
    try {
      // 폴더가 링크면 저장소 밖일 수 있다
      if (fs.realpathSync(at) !== path.join(fs.realpathSync(dir), sub)) return []
      return fs.readdirSync(at, { withFileTypes: true }).filter((f) => f.isFile() && DRAFT.test(`${sub}/${f.name}`)).flatMap((f) => {
        const file = path.join(at, f.name)
        let fd: number | undefined
        try {
          fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
          const st = fs.fstatSync(fd)
          return st.isFile() && st.size <= MAX_TEXT ? [{ path: `${sub}/${f.name}`, text: fs.readFileSync(fd, 'utf8'), updated: iso(st.mtimeMs), file }] : []
        } catch { return [] } finally { if (fd !== undefined) fs.closeSync(fd) }
      })
    } catch { return [] }
  }

  async function drafts(m: Main): Promise<Draft[]> {
    if (!admin) return []
    if (!folders || now() - foldersAt >= FOLDERS_MS) { foldersAt = now(); folders = readFolders() }
    // main에 한 번이라도 있던 글은 초안이 아니다: 묵은 작업 폴더에는 그 뒤 옮기거나 지운 글이 남아 있다
    const fresh = (f: string) => DRAFT.test(f) && !m.blobs.has(f) && !m.updated.has(f)
    const fromPrs = await Promise.all(prs.flatMap((p) => p.files.filter(fresh).map((f) => ({ p, f }))).slice(0, MAX_PR_DRAFTS).map(async ({ p, f }): Promise<Draft> => ({
      path: f, text: p.trusted && gh ? await prText(gh, p, f) : null, title: p.title, trusted: p.trusted, updated: p.updatedAt, file: null,
      source: { id: `pr:${p.number}`, kind: 'pr', name: p.branch, pr: p.number, url: p.url },
    })))
    return [...fromPrs, ...(await folders).filter((d) => fresh(d.path))]
  }

  /** 이미 main에 합친 PR은 GitHub에 다시 묻기 전이라도 열린 것이 아니다: 마지막 확인을 합치면 곧 완료로 보인다 */
  const openPrs = (m: Main) => { const landed = new Set(m.merged.map((p) => p.number)); return prs.filter((p) => !landed.has(p.number)) }

  /** 맡은 브랜치에 있는, main에도 있는 명세의 사본. base = 그 브랜치가 갈라진 때의 글 (모르면 null) */
  interface Copy { draft: Draft; pr: number; base: string | null }
  /** 갈라진 때의 글. 읽지 못한 것(null)은 담아 두지 않고 FOLDERS_MS가 지나면 다시 읽는다: 그 커밋을 나중에 받을 수 있고, 볼 때마다 git을 돌리지는 않는다 */
  const bases = new WeakMap<Draft, { at: number; text: Promise<string | null> }>(), prCopies = new Map<string, Draft>()
  /** 승인한 명세를 맡은 열린 PR마다 하나: 앱 대화면 그 작업 폴더의 글(올리기 전에도 보인다), 아니면 PR의 글. 새로 GitHub에 묻는 것은 PR의 새 커밋마다 한 번뿐이다 */
  async function copies(m: Main): Promise<Map<string, Copy[]>> {
    const out = new Map<string, Copy[]>()
    if (!admin) return out
    const specs = [...m.texts].filter(([p, text]) => p.startsWith('.agents/specs/') && isSpecOrGoal(p) && !p.includes('/archive/') && specApproval(text).approved).map(([p]) => p)
    const here = (await folders ?? []), used = new Set<string>()
    await Promise.all(openPrs(m).filter((p) => p.trusted).map(async (p) => {
      const claim = specLinkOf(p.body ?? '')?.spec, chat = branchAgent(p.branch).chat
      for (const spec of specs.filter((s) => (claim ? sameSpec(claim, s) : p.files.includes(s)))) {
        let draft = chat ? here.find((d) => d.path === spec && d.source.kind === 'chat' && d.source.name.endsWith(chat)) : undefined
        if (!draft && gh && p.files.includes(spec)) {
          const key = `${p.oid}:${spec}`, text = await prText(gh, p, spec)
          used.add(key)
          draft = prCopies.get(key) ?? { path: spec, text, title: p.title, trusted: true, updated: p.updatedAt, file: null, source: { id: `pr:${p.number}`, kind: 'pr', name: p.branch, pr: p.number, url: p.url } }
          if (text !== null) prCopies.set(key, draft)
        }
        if (!draft || draft.text === null || draft.text === m.texts.get(spec)) continue
        let base = bases.get(draft)
        if (!base || (now() - base.at >= FOLDERS_MS && await base.text === null)) { base = { at: now(), text: baseText(draft, p.oid) }; bases.set(draft, base) }
        const copy = { draft, pr: p.number, base: await base.text }
        out.set(spec, [...(out.get(spec) ?? []), copy].sort((a, b) => a.pr - b.pr))
      }
    }))
    for (const k of prCopies.keys()) if (!used.has(k)) prCopies.delete(k)
    return out
  }
  const baseText = (d: Draft, oid: string): Promise<string | null> => {
    const dir = d.file ? d.file.slice(0, -d.path.length - 1) : root
    return read(dir, ['merge-base', d.file ? 'HEAD' : oid, MAIN]).then((at) => gitBuffer(dir, ['cat-file', 'blob', `${at}:${d.path}`], { timeout: GIT_TIMEOUT.read })).then((b) => b.toString('utf8'), () => null)
  }
  /** 그 사본들에만 있는 물음과 판단, 그 사본이 바꾼 칸. 하나도 없는 사본은 뺀다 */
  const branchesOf = (list: Copy[], main: string): AppDocCourse['branches'] => list.flatMap(({ draft: d, pr, base }) => {
    const own = branchOnly(shown(d.path, d.text!, d.source.id), base, main), only = talks ? { ...own, questions: talks.fill(d.path, own.questions) } : own
    return only.questions.length || only.judgments.length || !only.changed || only.changed.length ? [{ source: d.source, pr, ...only }] : []
  })

  /** 도는 앱에 든 소개 (git이 없는 앱) */
  function bundled(): Map<string, { text: string; file: string }> {
    const out = new Map<string, { text: string; file: string }>()
    const base = real(root)
    const walk = (rel: string): void => {
      let names: fs.Dirent[]
      try { names = fs.readdirSync(path.join(base, rel), { withFileTypes: true }) } catch { return }
      for (const d of names) {
        const p = `${rel}/${d.name}`
        if (d.isDirectory()) walk(p)
        else if (d.isFile() && d.name.endsWith('.md')) { try { out.set(p, { text: fs.readFileSync(path.join(base, p), 'utf8'), file: path.join(base, p) }) } catch { /* 읽지 못한 글은 뺀다 */ } }
      }
    }
    for (const d of ABOUT_MD_DIRS) walk(d)
    return out
  }

  /** 다르게 정한 판단의 기록: 합친 것 뒤에 아직 받지 못한 것 */
  const judgedOf = (m: Main, p: string): JudgedOn => joinJudged(m.judged(p), (admin && pending?.marks(p).judged) || {})
  /** main의 글에 아직 합치지 않은 고침을 얹은 글 */
  const shown = (p: string, text: string, from?: string) => (admin && pending ? pending.text(p, text, from) : text)
  /** 고침을 얹은 글의 승인한 때 · 견준 때. 아직 합치지 않은 사용자의 저장은 저장한 그 글이 승인이다: 그 밑의 글이 그새 바뀌었으면 다르다 */
  const seenNow = async (p: string, text: string, updated: string | null): Promise<Seen> => {
    const seen = await seenOf(p, text, updated), saved = pending?.saved(p) ?? null
    return saved === null || seen.approvedText === null ? seen : { ...seen, approvedText: saved }
  }
  const lockedBy = (locks: readonly string[] | null, p: string) => (locks ? isProtected(p, locks) : true)
  const lockedIn = (m: Main, p: string) => lockedBy(m.locks, p)
  /** 관리자 앱이 아니면 앱 소개만 */
  const open = (p: string) => admin || isAbout(p)

  async function fetchedAt(): Promise<string | null> {
    const times = await Promise.all(['FETCH_HEAD', MAIN].map(async (n) => {
      try { return fs.statSync(path.resolve(root, await read(root, ['rev-parse', '--git-path', n]))).mtimeMs } catch { return 0 }
    }))
    const last = Math.max(...times)
    return last ? iso(last) : null
  }

  const reader: AppDocsReader = {
    didOf: didReader(gh, root, async () => (admin ? await mainNow() : null)?.merged.map((p) => p.number) ?? []),
    async facts() {
      const m = admin ? await mainNow() : null
      if (!m) return null
      const list = await reader.list()
      const [tags, remote] = await Promise.all([read(root, ['tag', '--list', 'v*', '--sort=-v:refname']).catch(() => ''), read(root, ['remote', 'get-url', 'origin']).catch(() => null)])
      return {
        list, prs, todo: shown(TODO_FILE, m.texts.get(TODO_FILE) ?? ''), version: tags.split('\n')[0] || null, repo: repoWeb(remote),
        merged: m.merged.map((p) => ({ number: p.number, title: p.title ?? '', date: p.date ?? '' })), recent: [...m.updated.keys()].filter((p) => m.texts.has(p)),
      }
    },
    async texts() {
      const m = await mainNow()
      return m ? new Map([...m.texts].filter(([p]) => open(p))) : new Map([...bundled()].map(([p, d]) => [p, d.text]))
    },
    async list() {
      const m = await mainNow()
      if (!m) {
        const docs = [...bundled()].map(([p, d]) => docOf(p, d.text, { updated: null, locked: false }))
        return { source: 'bundle', admin: false, commit: null, fetchedAt: null, locks: [], docs, drafts: [], todo: { mine: [], asks: [] }, prs: { at: null, error: null }, editable: false, writes: [], checks: [] }
      }
      await freshPrs()
      const linked = prsBySpec(admin ? linkSpecPrs<SpecPr>([...openPrs(m), ...m.merged], [...m.blobs.keys()].filter((p) => p.startsWith('.agents/specs/') && isSpecOrGoal(p)), m.texts) : [])
      const found = await drafts(m), held = await copies(m), applied = running && { locks: running() }
      const when = { today: new Date(now()).toLocaleDateString('sv-SE'), merged: new Set(m.merged.map((p) => p.number)) }
      const docs = await Promise.all([...m.texts].filter(([p]) => open(p)).map(async ([p, main]) => {
        const text = shown(p, main), seen = text === main || !isSpecOrGoal(p) ? m.seen.get(p) : await seenNow(p, text, m.updated.get(p) ?? null), marks = admin ? pending?.marks(p) : undefined, pressed = m.pressed(p)
        const locked = lockedIn(m, p), lockLater = !!applied && admin && lockedBy(applied.locks, p) !== locked, revisit = revisitOf(text, { file: p, ...when })
        return { ...talked(readDoc(p, text, { updated: m.updated.get(p) ?? null, locked, prs: linked(p), locks: m.locks, branches: branchesOf(held.get(p) ?? [], text), pressed: pressed && { ...pressed, ...marks?.pressed }, opened: marks?.opened ?? null, judged: judgedOf(m, p), real: m.real, ...(seen && { seen }) })), ...(lockLater && { lockLater }), ...(revisit && { revisit }) }
      }))
      // 같은 초안이 여러 곳에 있으면 한 줄로 모은다: 그 PR을 맡은 대화의 글이 이 컴퓨터에 있으면 그것이 먼저다(앱은 거기서만 견주고 승인한다).
      // 그다음은 믿는 PR의 글(다른 컴퓨터에서도 같다)이다. 남의 PR은 모으지 않는다
      const rows = new Map<string, AppDraft>(), turn = (d: Draft) => (d.text === null ? 2 : isOwn(d) ? 0 : 1)
      for (const d of found.sort((a, b) => turn(a) - turn(b))) {
        const key = d.trusted ? d.path : `${d.source.id}\0${d.path}`, had = rows.get(key)
        if (had) { had.sources.push(d.source); continue }
        const spec = d.text === null ? null : readSpecDoc(shown(d.path, d.text, d.source.id), { file: d.path, prs: linked(d.path), updated: d.updated?.slice(0, 10) ?? null })
        rows.set(key, talked({ path: d.path, title: spec?.title ?? d.title, trusted: d.trusted, updated: d.updated, spec, risk: riskOf(spec, m.locks), sources: [d.source] }))
      }
      const todos = openTodos(readTodo(admin ? shown(TODO_FILE, m.texts.get(TODO_FILE) ?? '') : ''), [...docs, ...rows.values()].flatMap((d) => (d.spec ? [d.spec] : [])))
      const todo = { mine: todos.mine.map(({ id, title }) => ({ id, title })), asks: todoAsks(todos).map(({ id, title, todo: of }) => ({ id, title, todo: of })) }
      return { source: 'main', admin, commit: m.commit, fetchedAt: await fetchedAt(), locks: admin ? m.locks : [], docs, drafts: [...rows.values()], todo, prs: { at: prsAt, error: prsError }, editable: admin && !!pending, writes: admin && pending ? pending.writes() : [], checks: admin && pending ? pending.checks() : [] }
    },

    async tree() {
      const m = admin ? await mainNow() : null
      return m && { commit: m.commit, files: [...m.blobs.keys()] }
    },

    async file(rel, from) {
      const m = await mainNow()
      if (from) {
        const d = m && (await freshPrs(), await drafts(m)).find((x) => x.source.id === from && x.path === rel)
        const text = d && d.text !== null ? shown(rel, d.text, from) : null
        return d && text !== null ? { path: rel, from, text, hash: sha256(text), approved: null, size: Buffer.byteLength(text), updated: d.updated, locked: lockedIn(m, rel), fullPath: d.file } : null
      }
      if (!m) {
        const d = bundled().get(rel)
        return d ? { path: rel, from: null, text: d.text, hash: sha256(d.text), approved: null, size: Buffer.byteLength(d.text), updated: null, locked: false, fullPath: d.file } : null
      }
      const b = m.blobs.get(rel)
      if (!b || !open(rel) || touchesSecret(rel)) return null
      let text = m.texts.get(rel) ?? null
      if (text === null && b.file && b.size <= MAX_TEXT) {
        const buf = await gitBuffer(root, ['cat-file', 'blob', b.sha], { timeout: GIT_TIMEOUT.read })
        if (!buf.includes(0)) text = buf.toString('utf8')
      }
      if (text !== null) text = shown(rel, text)
      const here = path.join(root, rel), was = m.seen.get(rel)?.approvedText || null
      return { path: rel, from: null, text, hash: text === null ? null : sha256(text), approved: was !== null && text !== null && text === m.texts.get(rel) && changedAfterApproval(was, text).length ? was : null, size: b.size, updated: m.updated.get(rel) ?? null, locked: lockedIn(m, rel), fullPath: fs.existsSync(here) ? here : null }
    },

    async now(rel, from) {
      const m = admin ? await mainNow() : null
      if (!m) return null
      const list = await reader.list()
      if (from) {
        // main에도 있는 명세면 그것을 맡은 브랜치의 사본이다: 거기에만 있는 물음에 답할 때 쓴다
        const row = list.docs.find((x) => x.path === rel), copy = row && (await copies(m)).get(rel)?.find((x) => x.draft.source.id === from)?.draft
        const d = copy ?? (await drafts(m)).find((x) => x.source.id === from && x.path === rel && x.trusted)
        if (!d || d.text === null) return null
        // 목록의 줄은 첫 자리의 글로 읽은 것이다: 다른 자리의 글이면 그 글로 다시 읽는다
        const text = shown(rel, d.text, from), held = list.drafts.find((x) => x.path === rel && x.trusted)
        const doc = copy && row ? talked({ ...row, spec: readSpecDoc(text, { file: rel, updated: row.updated, pressed: m.pressed(rel) }) }) : held && held.sources[0]?.id !== from ? talked({ ...held, spec: readSpecDoc(text, { file: rel, updated: d.updated?.slice(0, 10) ?? null }) }) : held
        return { path: rel, raw: d.text, text, commit: await draftCommit(d), locked: lockedIn(m, rel), tab: docTabOf(m.tabs, rel), doc, source: d.source, judged: judgedOf(m, rel) }
      }
      const raw = m.texts.get(rel), doc = list.docs.find((x) => x.path === rel)
      return raw === undefined || !doc ? null : { path: rel, raw, text: shown(rel, raw), commit: m.commit, locked: lockedIn(m, rel), tab: docTabOf(m.tabs, rel), doc, source: undefined, judged: judgedOf(m, rel) }
    },
    async stamp() {
      const out: unknown[] = [admin ? await commitOf() : null, pending?.writes() ?? []]
      let ids: string[] = []
      try { if (admin && chats) ids = fs.readdirSync(chats).sort() } catch { /* 앱 고치기 대화가 없다 */ }
      const seen = (p: string) => { try { const st = fs.lstatSync(p); return `${st.mtimeMs}:${st.size}` } catch { return '' } }
      for (const id of ids) {
        const dir = path.join(chats!, id), sub = path.join(dir, '.agents/specs')
        let names: string[] = []
        try { names = fs.readdirSync(sub).sort() } catch { continue }
        // 초안은 커밋해야 견준다: 그 폴더의 HEAD가 옮겨 간 것도 바뀐 것이다
        let head = path.join(dir, '.git')
        try { if (fs.lstatSync(head).isFile()) head = path.resolve(dir, fs.readFileSync(head, 'utf8').replace(/^gitdir:\s*/, '').trim()) } catch { /* git 폴더가 아니다 */ }
        out.push([id, seen(path.join(head, 'logs/HEAD')), names.map((n) => `${n}:${seen(path.join(sub, n))}`)])
      }
      return sha256(JSON.stringify(out))
    },
    async prsOn(rel) {
      await freshPrs()
      return prs.filter((p) => p.trusted && p.files.includes(rel)).map((p) => ({ number: p.number, branch: p.branch, title: p.title }))
    },
    async prOpen(n) {
      await freshPrs()
      return prsError || !prsAt ? null : prs.some((p) => p.number === n)
    },
    async mentions(rel) {
      const m = admin ? await mainNow() : null
      const out = m && await read(root, ['grep', '-l', '-F', '-I', '-e', rel, m.commit]).catch(() => '')
      return out ? out.split('\n').flatMap((l) => (l.startsWith(`${m.commit}:`) && l !== `${m.commit}:${rel}` ? [l.slice(m.commit.length + 1)] : [])).sort() : []
    },
  }
  /** 초안의 글이 든 커밋: PR이면 그 끝 커밋, 작업 폴더면 HEAD. 폴더의 글을 아직 커밋하지 않았으면 빈 글 */
  async function draftCommit(d: Draft): Promise<string> {
    if (d.source.pr !== null) return prs.find((p) => p.number === d.source.pr)?.oid ?? ''
    const dir = d.file && d.file.slice(0, -d.path.length - 1)
    if (!dir) return ''
    return read(dir, ['cat-file', 'blob', `HEAD:${d.path}`]).then((b) => (b.trim() === d.text?.trim() ? read(dir, ['rev-parse', 'HEAD']) : ''), () => '')
  }
  return reader
}
