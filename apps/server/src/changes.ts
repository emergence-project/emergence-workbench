import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { frontMatter } from '@rw/core'
import type { ChangeItem, ChangeKind, ChangeAction } from '@rw/core/contract/changes'
import { machineName } from './backup.js'
import { git, GIT_TIMEOUT } from './git.js'
import { t } from './i18n.js'
import type { Workbench } from './workbench.js'

/**
 * 변경사항 (10/27 사용자 결정 "변경사항"): 기준 시각 뒤 이 프로젝트에서 바뀐 것을 화면의 이름(노트 · 문제 · 맡긴 일 · 기록 · 다른 파일)으로 모은다.
 * - 커밋: HEAD와 받아 둔 upstream의 기준 뒤 커밋 (다른 맥에서 올린 것도 받은 뒤에는 보인다)
 * - 이 맥에서 아직 커밋하지 않은 것: 파일 시각이 기준 뒤인 것 ("커밋 안 됨"). 다른 맥의 커밋 안 된 것은 볼 수 없다
 * 기준 시각은 보는 이마다 설정 폴더의 changes-seen.json에 둔다: 나(화면을 연 때), 에이전트(MCP changes_since를 부른 때, 계정마다)
 */
const SEEN = 'changes-seen.json'
/** 처음 보는 이의 기준: 7일 전 */
export const FIRST_LOOK_MS = 7 * 86_400_000
const MAX_COMMITS = 300

export const ME = 'me'
/** 보는 이 이름: 나 · claude-code:<계정 id> · codex */
export function viewerOf(agent: string | undefined, account: string | undefined): string {
  const a = (agent ?? '').replace(/[^\w.-]/g, '').slice(0, 40) || 'agent'
  const acc = (account ?? '').replace(/[^\w.-]/g, '').slice(0, 64)
  return acc ? `${a}:${acc}` : a
}

type SeenFile = Record<string, Record<string, string>>
function readSeen(configDir: string): SeenFile {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(configDir, SEEN), 'utf8')) as unknown
    return v && typeof v === 'object' ? v as SeenFile : {}
  } catch { return {} }
}

/** 보는 이마다 이 프로젝트를 마지막으로 본 때 */
export function seenOf(configDir: string, rid: string): Record<string, string> {
  return Object.fromEntries(Object.entries(readSeen(configDir)).flatMap(([who, m]) => typeof m?.[rid] === 'string' ? [[who, m[rid]!]] : []))
}

export function markSeen(configDir: string, rid: string, viewer: string, at = new Date()): void {
  const all = readSeen(configDir)
  all[viewer] = { ...all[viewer], [rid]: at.toISOString() }
  try { fs.writeFileSync(path.join(configDir, SEEN), `${JSON.stringify(all, null, 1)}\n`) } catch { /* 설정 폴더에 못 쓰면 기준이 그대로일 뿐 */ }
}

export const baselineOf = (seen: Record<string, string>, viewer: string, now = Date.now()): string =>
  seen[viewer] ?? new Date(now - FIRST_LOOK_MS).toISOString()

/** git이 주는 경로는 git 저장소 맨 위 기준이다. 등록한 폴더가 더 큰 저장소 안이면 그 앞부분을 뗀다 */
const strip = (file: string, prefix: string) => (prefix && file.startsWith(prefix) ? file.slice(prefix.length) : file)

interface Touch { file: string; status: string; from?: string; author: string; at: string; uncommitted: boolean }

/** 커밋이 하나도 없는 새 저장소인가. HEAD를 읽지 못하는데 브랜치 파일이 있으면 깨진 것이라 던진다 (전원이 끊기면 빈 파일로 남는다) */
async function noCommits(repo: string): Promise<boolean> {
  try { await git(repo, ['rev-parse', '--verify', '-q', 'HEAD'], { timeout: GIT_TIMEOUT.read }); return false } catch (e) {
    if (!(e instanceof Error && 'code' in e && e.code === 1)) throw e
    const ref = await git(repo, ['symbolic-ref', '-q', 'HEAD'], { timeout: GIT_TIMEOUT.read })
    const file = await git(repo, ['rev-parse', '--git-path', ref.trim()], { timeout: GIT_TIMEOUT.read })
    if (fs.existsSync(path.resolve(repo, file.trim()))) throw e
    return true
  }
}

/** 기준 뒤 커밋의 파일들 (HEAD와 upstream). git이 실패하거나 시간이 넘으면 던진다: 빈 목록으로 보이지 않게 */
async function committed(repo: string, since: string, prefix: string): Promise<Touch[]> {
  if (await noCommits(repo)) return []
  const refs = ['HEAD']
  try { refs.push(await git(repo, ['rev-parse', '--abbrev-ref', '@{u}'], { timeout: GIT_TIMEOUT.read })) } catch { /* upstream 없음 */ }
  const out = await git(repo, ['log', ...refs, `--since=${since}`, `-n${MAX_COMMITS}`, '--name-status', '-M', '--no-merges', '--format=%x1e%an%x1f%aI', '--', '.'], { timeout: GIT_TIMEOUT.read })
  const touches: Touch[] = []
  for (const chunk of out.split('\x1e').slice(1)) {
    const [head = '', ...lines] = chunk.split('\n')
    const [author = '', at = ''] = head.split('\x1f')
    // --since는 커밋한 때로 거르므로, 쓴 때(author date)로 한 번 더 거른다
    if (Date.parse(at) <= Date.parse(since)) continue
    for (const line of lines) {
      const [status = '', a, b] = line.split('\t')
      if (!status || !a) continue
      touches.push(status.startsWith('R') && b ? { file: strip(b, prefix), from: strip(a, prefix), status: 'R', author, at, uncommitted: false } : { file: strip(a, prefix), status: status[0]!, author, at, uncommitted: false })
    }
  }
  return touches
}

/** 이 맥에서 커밋하지 않은 것 가운데 파일 시각이 기준 뒤인 것. git이 실패하면 던진다 */
async function uncommitted(repo: string, since: string, me: string, prefix: string): Promise<Touch[]> {
  const out = await git(repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.'], { timeout: GIT_TIMEOUT.read })
  const parts = out.split('\0')
  const touches: Touch[] = []
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!
    if (p.length < 4) continue
    const xy = p.slice(0, 2), file = strip(p.slice(3), prefix)
    const renamed = xy.includes('R')
    const from = renamed ? strip(parts[++i] ?? '', prefix) : undefined
    const status = xy === '??' ? 'A' : xy.includes('D') ? 'D' : renamed ? 'R' : xy.includes('A') ? 'A' : 'M'
    // 지운 파일은 시각이 없어 그 폴더의 시각을 쓴다. 폴더째 지웠으면 남아 있는 가장 가까운 윗폴더의 시각 (12/27: 커밋 전에는 줄이 없었다)
    // 이름만 바꾸면 고친 시각(mtime)은 그대로라, 바꾼 때는 ctime으로 본다
    let ms: number, seen = file
    if (status === 'D') do seen = path.dirname(seen); while (seen !== '.' && !fs.existsSync(path.join(repo, seen)))
    try { const st = fs.statSync(path.join(repo, seen)); ms = renamed ? Math.max(st.mtimeMs, st.ctimeMs) : st.mtimeMs } catch { continue }
    if (ms <= Date.parse(since)) continue
    touches.push({ file, ...(from && { from }), status, author: me, at: new Date(ms).toISOString(), uncommitted: true })
  }
  return touches
}

const TRASHED = /^(.+)-\d{8}T\d{6}(?:-\d+)?$/

/** 파일 하나가 화면의 무엇인지. wbRel = 저장소 안 workbench 폴더 (보통 workbench) */
export function classify(file: string, wbRel: string): { kind: ChangeKind; id: string } {
  const prefix = wbRel ? `${wbRel}/` : ''
  if (prefix && !file.startsWith(prefix)) return { kind: 'file', id: file }
  const p = file.slice(prefix.length).split('/')
  const [top, a, b] = p
  // 지운 노트(.trash/<노트 폴더>-<시각>/)는 그 노트의 줄로 모은다 (11/21: trash.yaml · note.md가 "파일 · 새로 만듦" 세 줄로 보였다)
  const trashed = top === '.trash' && a ? TRASHED.exec(a) : null
  if (trashed) return { kind: 'note', id: trashed[1]! }
  if (top === 'topics' && a && b && p.length >= 4) return { kind: 'note', id: b }
  if ((top === 'notes' || top === 'calc') && a && p.length >= 3) return { kind: 'note', id: a }
  // 흐름 폴더의 흐름 파일과 시도 파일은 그 흐름 하나로 모은다 (휴지통은 다른 파일로)
  if (top === 'problems' && a && b && p.length === 3 && !/^[._]/.test(a) && /\.ya?ml$/.test(b)) return { kind: 'problem', id: a }
  // 실행 기록(<작업>.runs.jsonl)과 시도 기록(<작업>.attempts.jsonl)은 그 작업의 줄로 모은다
  const task = top === 'tasks' && a && p.length === 2 ? /^(.+?)(?:\.md|\.runs\.jsonl|\.attempts\.jsonl)$/.exec(a)?.[1] : undefined
  if (task) return { kind: 'task', id: task }
  if (top === 'comments' && a) return { kind: 'record', id: p.slice(1).join('/').replace(/\.(md|ya?ml)$/, '') }
  return { kind: 'file', id: file }
}

/** 화면에 보일 이름: 노트 이름 · 흐름의 질문 · 맡긴 일 제목. 못 읽으면 id */
function namer(wb: Workbench): { name: (kind: ChangeKind, id: string) => string; main: (id: string) => string | undefined } {
  let notes: Map<string, { name: string; main: string }> | undefined
  const noteNames = () => {
    if (notes) return notes
    notes = new Map()
    try { for (const n of wb.ownNotes()) notes.set(path.basename(path.dirname(n.path)), { name: n.name, main: n.path }) } catch { /* 이름 없이 */ }
    return notes
  }
  const read = (rel: string) => { try { return fs.readFileSync(path.join(wb.root, rel), 'utf8') } catch { return null } }
  /** 지운 노트의 이름: .trash/<id>-<시각>/trash.yaml의 name (가장 최근 것) */
  const trashedName = (id: string): string | undefined => {
    try {
      const dir = fs.readdirSync(path.join(wb.root, '.trash')).filter((d) => TRASHED.exec(d)?.[1] === id).sort().at(-1)
      const y: unknown = dir ? YAML.parse(read(`.trash/${dir}/trash.yaml`) ?? '') : null
      return y && typeof y === 'object' && 'name' in y && typeof y.name === 'string' ? y.name : undefined
    } catch { return undefined }
  }
  const name = (kind: ChangeKind, id: string): string => {
    if (kind === 'note') return noteNames().get(id)?.name ?? trashedName(id) ?? id
    if (kind === 'problem') {
      const text = read(`problems/${id}/problem.yaml`)
      try { const y = text ? YAML.parse(text) as { question?: unknown } : null; if (typeof y?.question === 'string') return y.question } catch { /* id */ }
      return id
    }
    if (kind === 'task') {
      const fm = frontMatter(read(`tasks/${id}.md`) ?? '')
      try { const y = fm ? YAML.parse(fm.yaml) as { title?: unknown } : null; if (typeof y?.title === 'string') return y.title } catch { /* id */ }
      return id
    }
    // 기록 파일 이름(project · note-<노트>)을 화면의 말로: 프로젝트 · 노트 이름 (11/21: "project · 기록"으로 보였다)
    if (kind === 'record') return id === 'project' ? t('프로젝트', 'Project') : (id.startsWith('note-') && noteNames().get(id.slice(5))?.name) || id
    return id
  }
  return { name, main: (id) => noteNames().get(id)?.main }
}

/** 여러 파일이 모인 줄의 동작은 그것의 본 파일이 정한다: 실행 기록 · 노트의 그림 · 흐름의 시도만 생기거나 지워졌으면 고친 것이다. main = 지금 있는 노트의 본문 파일 */
const actionOf = (kind: ChangeKind, all: Touch[], main?: string): ChangeAction => {
  const own = main?.split(path.sep).join('/')
  const ts = kind === 'task' ? all.filter((x) => x.file.endsWith('.md'))
    : kind === 'problem' ? all.filter((x) => x.file.endsWith('/problem.yaml'))
    : own ? all.filter((x) => x.file === own) : all
  if (!ts.length) return 'edited'
  // 최근 것이 앞 (followRenames의 차례)
  if (ts[0]!.status === 'D') return 'deleted'
  if (ts.at(-1)!.status === 'A') return 'created'
  if (ts.some((x) => x.status === 'R')) return 'moved'
  return 'edited'
}

/**
 * 이름을 바꾼 파일의 앞선 변경을 새 이름으로 모은다: 이제 없는 옛 이름이 「새로 만듦」 줄로 남지 않게. 바꾼 뒤 옛 이름으로 다시 만든 파일은 그대로 둔다.
 * 최근 것이 앞에 온다. 커밋하지 않은 것(now)은 파일 시각과 관계없이 커밋보다 나중이고, 지금 있는 이름이라 저희끼리는 옮기지 않는다
 */
function followRenames(now: Touch[], commits: Touch[]): Touch[] {
  // 같은 때면 git이 준 차례(최근 것이 앞)
  const recent = (ts: Touch[]) => [...ts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const names = new Map(now.flatMap((x) => (x.from ? [[x.from, x.file] as const] : [])))
  return [...recent(now), ...recent(commits).map((x) => {
    const file = names.get(x.file) ?? x.file
    if (x.from) { names.delete(x.file); names.set(x.from, file) }
    return file === x.file ? x : { ...x, file }
  })]
}

export interface ChangesResult { machine: string; since: string; items: ChangeItem[]; noGit?: true }

/** 기준 뒤 변경사항. 같은 것(노트 하나 · 점 하나 …)은 한 줄로 묶고 마지막에 바뀐 순서로 */
export async function changesSince(wb: Workbench, since: string, me = machineName()): Promise<ChangesResult> {
  const repo = wb.repo
  const wbRel = path.relative(repo, wb.root).split(path.sep).join('/')
  let touches: Touch[]
  // 저장소가 아니거나 git이 실패하면(시간이 넘어도) 바뀐 것을 알 수 없다: 「변경사항이 없습니다」로 보이지 않게 따로 알린다
  try {
    const prefix = await git(repo, ['rev-parse', '--show-prefix'], { timeout: GIT_TIMEOUT.read })
    touches = followRenames(await uncommitted(repo, since, me, prefix), await committed(repo, since, prefix))
  } catch { return { machine: me, since, items: [], noGit: true } }
  const groups = new Map<string, { kind: ChangeKind; id: string; ts: Touch[] }>()
  for (const x of touches) {
    const c = classify(x.file, wbRel)
    const key = `${c.kind}\0${c.id}`
    const g = groups.get(key) ?? { ...c, ts: [] }
    g.ts.push(x)
    groups.set(key, g)
  }
  const { name, main } = namer(wb)
  const items: ChangeItem[] = [...groups.values()].map(({ kind, id, ts }) => {
    const file = kind === 'note' ? main(id) : undefined
    const times = ts.map((x) => x.at).sort()
    const authors = [...new Set([...ts].sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.author))]
    return {
      kind, id, name: name(kind, id), action: kind === 'note' && !file && ts.some((x) => x.file.includes('/.trash/') || x.file.startsWith('.trash/')) ? 'deleted' : actionOf(kind, ts, file),
      authors, first: times[0]!, last: times.at(-1)!,
      uncommitted: ts.some((x) => x.uncommitted),
      files: [...new Set(ts.map((x) => x.file))].slice(0, 20),
      ...(file && { main: file }),
    }
  })
  items.sort((a, b) => b.last.localeCompare(a.last))
  return { machine: me, since, items }
}
