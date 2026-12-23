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
import { listNotes } from './noteList.js'
import { t } from './i18n.js'
import type { Registry } from './registry.js'
import { runOuts } from './taskRuns.js'
import { scanTasks } from './tasks.js'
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

/** 노트 본문에 경로가 나오는 작업물 */
function fromNotes(wb: Workbench, ids: Set<string>, map: Map<string, OutputUse[]>) {
  for (const n of listNotes(wb, true)) {
    let text: string
    try { text = fs.readFileSync(path.join(wb.repo, n.file), 'utf8') } catch { continue }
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

/** 작업의 outputs와 실행 기록의 out이 가리키는 작업물 (명세 114 결정 5). 최근에 고친 작업부터: 화면은 첫 작업의 묶음에 보인다 */
function fromTasks(wb: Workbench, ids: Set<string>, map: Map<string, OutputUse[]>) {
  for (const x of [...scanTasks(wb).tasks].sort((a, b) => b.mtime - a.mtime || a.id.localeCompare(b.id))) {
    for (const raw of [...x.outputs, ...runOuts(wb, x.id)]) {
      const ref = raw.trim()
      const id = ids.has(ref) ? ref : IN_FILES.exec(ref.split('#')[0]!.trim().replace(/^\.\//, ''))?.[1]
      if (id && ids.has(id)) push(map, id, { kind: 'task', label: t(`작업 「${short(x.title, 24)}」`, `Task "${short(x.title, 24)}"`), ref: x.id, task: taskStateOf(x) })
    }
  }
}

/** 작업물 id → 가리키는 곳 (없으면 키가 없다). lib가 있으면 공용 그림으로 가져와 쓰는 노트도 센다 */
export function outputUses(wb: Workbench, ids: Set<string>, lib?: OutputLibrary): Map<string, OutputUse[]> {
  const map = new Map<string, OutputUse[]>()
  if (!ids.size) return map
  fromNotes(wb, ids, map)
  fromAttempts(wb, ids, map)
  fromTasks(wb, ids, map)
  if (lib) fromSharedFigures(lib, ids, map)
  return map
}
