// 작업물이 근거로 쓰이는 곳 (12/2 「작업물」, docs/repo-format.md §17.5): 「쓰임」은 output.yaml에 적지 않고 여기서 계산한다.
// 흐름의 주장 상태처럼 근거에서 계산하므로, 근거에서 빼는 순간 확인함(또는 적어 둔 상태)으로 돌아간다.
// 흐름 파일은 플러그인(흐름)의 모듈을 부르지 않고 YAML의 files 칸만 읽는다: 흐름을 빼도 작업물은 그대로 돈다
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { OUTPUT_IN_TEXT, type OutputTaskState } from '@rw/core'
import { LIBRARY_SCOPE } from '@rw/core/contract/figures'
import type { OutputUse } from '@rw/core/contract/outputs'
import type { Task } from '@rw/core/contract/tasks'
import { FIGURES_DIR, fromOf, kindOf, listFigures, readMeta } from './figures.js'
import { noteBodies } from './noteList.js'
import { t } from './i18n.js'
import { statStamp } from './readCache.js'
import type { Registry } from './registry.js'
import { attemptOuts } from './taskAttempts.js'
import { runOuts } from './taskRuns.js'
import { scanTasks, TASKS_DIR } from './tasks.js'
import type { Workbench } from './workbench.js'

/** 공용 그림으로 가져온 쓰임을 셀 곳 (명세 51 B): 등록부와 이 작업물들의 프로젝트. 없으면 세지 않는다 */
export interface OutputLibrary { registry: Registry; rid: string }

/** 시도 파일 이름 (흐름 파일 problem.yaml은 뺀다) */
const ATTEMPT_FILE = /^([a-z][a-z0-9]{0,11})\.yaml$/
/** 시도의 files 한 줄이 가리키는 작업물 (절 표시 #…는 뗀다) */
const IN_FILES = /^workbench\/outputs\/(\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*)(?:\/|$)/

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

function push(map: Map<string, OutputUse[]>, id: string, use: OutputUse) {
  const list = map.get(id) ?? []
  if (!list.some((u) => u.kind === use.kind && u.ref === use.ref && u.rid === use.rid)) list.push(use)
  map.set(id, list)
}

/**
 * 노트 본문에 경로가 나오는 작업물 (최근에 고친 노트부터). 본문은 노트 목록이 읽은 것을 그대로 쓴다: 같은 파일을 다시 읽지 않는다.
 * fresh가 아니면 노트 목록의 캐시(noteList.ts: 프로젝트가 바뀌면 다시 읽는다)를 쓴다
 */
function fromNotes(wb: Workbench, ids: Set<string>, map: Map<string, OutputUse[]>, fresh: boolean) {
  const notes = noteBodies(wb, fresh).sort((a, b) => b.row.mtime - a.row.mtime || a.row.title.localeCompare(b.row.title))
  for (const { row: n, body: text } of notes) {
    if (!text.includes('outputs/')) continue
    for (const m of text.matchAll(OUTPUT_IN_TEXT)) {
      if (ids.has(m[1]!)) push(map, m[1]!, { kind: 'note', label: t(`노트 「${short(n.title, 24)}」`, `Note "${short(n.title, 24)}"`), ref: n.file })
    }
  }
}

/** 흐름 시도의 files가 가리키는 작업물 */
function fromAttempts(wb: Workbench, ids: Set<string>, map: Map<string, OutputUse[]>) {
  const root = path.join(wb.root, 'problems')
  let flows: fs.Dirent[]
  try { flows = fs.readdirSync(root, { withFileTypes: true }) } catch { return }
  for (const f of flows) {
    if (!f.isDirectory() || f.name.startsWith('.') || f.name.startsWith('_')) continue
    const dir = path.join(root, f.name)
    let question = f.name
    try { const q = YAML.parse(fs.readFileSync(path.join(dir, 'problem.yaml'), 'utf8'))?.question; if (typeof q === 'string' && q.trim()) question = q.trim() } catch { /* 이름으로 */ }
    let files: string[]
    try { files = fs.readdirSync(dir) } catch { continue }
    for (const file of files) {
      const aid = ATTEMPT_FILE.exec(file)?.[1]
      if (!aid || aid === 'problem') continue
      let list: unknown
      try { list = YAML.parse(fs.readFileSync(path.join(dir, file), 'utf8'))?.files } catch { continue }
      if (!Array.isArray(list)) continue
      for (const x of list) {
        if (typeof x !== 'string') continue
        const id = IN_FILES.exec(x.split('#')[0]!.trim().replace(/^\.\//, ''))?.[1]
        if (id && ids.has(id)) push(map, id, { kind: 'attempt', label: t(`흐름 「${short(question, 20)}」 › 시도 ${aid.toUpperCase()}`, `Flow "${short(question, 20)}" › attempt ${aid.toUpperCase()}`), ref: `${f.name}/${aid}` })
      }
    }
  }
}

/**
 * 공용 그림으로 가져온 작업물 (figures.yaml의 from이 이 프로젝트 · 작업물): 그 그림을 ![[이름]]으로 넣은 노트 · 개념노트.
 * 어느 노트가 그 그림을 넣었는지는 그림 라이브러리의 사용처(listFigures)를 그대로 쓴다. 노트 하나에 쓰임 하나
 */
function fromSharedFigures(lib: OutputLibrary, ids: Set<string>, map: Map<string, OutputUse[]>) {
  const dir = lib.registry.libraryPath && path.join(lib.registry.libraryPath, FIGURES_DIR)
  if (!dir) return
  const pulled = new Map<string, string>()
  for (const [file, entry] of Object.entries(readMeta(dir))) {
    const from = fromOf(entry)
    if (from && from.project === lib.rid && ids.has(from.output) && kindOf(file)) pulled.set(`${LIBRARY_SCOPE}/${file}`, from.output)
  }
  // 가져온 그림이 없으면 노트를 읽지 않는다
  if (!pulled.size) return
  for (const fig of listFigures(lib.registry).figures) {
    const id = pulled.get(fig.id)
    if (!id) continue
    const via = { id: fig.id, name: fig.name }
    for (const u of fig.uses) {
      if (u.type === 'concept') push(map, id, { kind: 'concept', label: t(`개념노트 「${short(u.title, 24)}」`, `Concept note "${short(u.title, 24)}"`), ref: u.id, via })
      else push(map, id, { kind: 'note', label: t(`노트 「${short(u.title, 24)}」`, `Note "${short(u.title, 24)}"`), ref: u.file, ...(u.rid && u.rid !== lib.rid && { rid: u.rid }), via })
    }
  }
}

/** 작업이 어디까지 왔나. 읽지 못하는 작업은 진행 중으로 본다: 모르면 막는 쪽이 안전하다 */
function taskStateOf(x: Task): OutputTaskState {
  if (x.readOnly) return 'open'
  const closed = x.v2?.closed?.kind
  if (closed) return closed === 'done' ? 'done' : 'closed'
  return x.v2 ? (x.v2.status.top === 'done' ? 'done' : 'open') : x.state === 'done' ? 'done' : x.state === 'stopped' ? 'closed' : 'open'
}

/** 작업 하나가 가리키는 것: 작업의 outputs, 실행 기록의 out, 시도의 끝에 적은 outputs (작업물 id 또는 경로, 적힌 그대로) */
interface TaskRefs { id: string; title: string; state: OutputTaskState; refs: string[] }

/** 작업 폴더의 도장: 작업 파일과 실행 기록, 시도 기록의 이름 · 고친 때 · 크기. 내용은 읽지 않는다 */
function tasksStamp(wb: Workbench): string {
  const dir = path.join(wb.root, TASKS_DIR)
  let names: string[]
  try { names = fs.readdirSync(dir) } catch { return 'missing' }
  return names.filter((n) => n.endsWith('.md') || n.endsWith('.runs.jsonl') || n.endsWith('.attempts.jsonl')).sort().map((n) => {
    try { return `${n}:${statStamp(fs.lstatSync(path.join(dir, n)))}` } catch { return `${n}:missing` }
  }).join('\n')
}

const taskCache = new WeakMap<Workbench, { stamp: string; tasks: TaskRefs[] }>()
/**
 * 작업마다 가리키는 것 (최근에 고친 작업부터). 작업물 목록 · 받은편지함이 읽을 때마다 부르므로,
 * 작업 폴더의 도장이 같으면 지난번 것을 쓴다: 작업 파일과 실행 기록을 다시 읽지 않는다. fresh면 도장이 같아도 새로 읽는다
 */
function taskRefs(wb: Workbench, fresh: boolean): TaskRefs[] {
  // 도장을 먼저 보고 읽는다: 읽는 사이에 바뀌면 다음에 다시 읽는다
  const stamp = tasksStamp(wb)
  const hit = taskCache.get(wb)
  if (!fresh && hit?.stamp === stamp) return hit.tasks
  const tasks = [...scanTasks(wb).tasks].sort((a, b) => b.mtime - a.mtime || a.id.localeCompare(b.id))
    .map((x): TaskRefs => ({ id: x.id, title: x.title, state: taskStateOf(x), refs: [...x.outputs, ...runOuts(wb, x.id), ...attemptOuts(wb, x.id)] }))
  taskCache.set(wb, { stamp, tasks })
  return tasks
}

/**
 * 작업의 outputs와 실행 기록의 out, 시도의 outputs가 가리키는 작업물 (명세 114 결정 5, 명세 180). 시도에만 적힌 것이 빠져 쓰지 않는 것으로 보였다. 최근에 고친 작업부터:
 * 최근 목록의 한 줄이 첫 작업을 적는다 (outputGroups.ts의 taskUseOf). 묶음은 여럿이 쓰면 공통에 둔다 (groupByTask)
 */
function fromTasks(wb: Workbench, ids: Set<string>, map: Map<string, OutputUse[]>, fresh: boolean) {
  for (const x of taskRefs(wb, fresh)) {
    for (const raw of x.refs) {
      const ref = raw.trim()
      const id = ids.has(ref) ? ref : IN_FILES.exec(ref.split('#')[0]!.trim().replace(/^\.\//, ''))?.[1]
      if (id && ids.has(id)) push(map, id, { kind: 'task', label: t(`작업 「${short(x.title, 24)}」`, `Task "${short(x.title, 24)}"`), ref: x.id, task: x.state })
    }
  }
}

/**
 * 작업물 id → 가리키는 곳 (없으면 키가 없다). lib가 있으면 공용 그림으로 가져와 쓰는 노트도 센다.
 * fresh(기본): 노트와 작업을 새로 읽는다. 보관 · 삭제의 잠금처럼 틀리면 안 되는 판정에 쓴다.
 * fresh가 아니면 노트 목록의 캐시와 작업 폴더의 도장을 쓴다: 읽기만 하는 목록 · 받은편지함
 */
export function outputUses(wb: Workbench, ids: Set<string>, lib?: OutputLibrary, fresh = true): Map<string, OutputUse[]> {
  const map = new Map<string, OutputUse[]>()
  if (!ids.size) return map
  fromNotes(wb, ids, map, fresh)
  fromAttempts(wb, ids, map)
  fromTasks(wb, ids, map, fresh)
  if (lib) fromSharedFigures(lib, ids, map)
  return map
}
