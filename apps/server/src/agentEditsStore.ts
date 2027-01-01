// 에이전트 고침 검토의 기록 (agentEdits.ts에서 나눔, 12/23): 검토를 기다리는 노트의 기준판과 그 파일. 앱 설정 폴더에 두고 연구 저장소 · git에 쓰지 않는다
import type { EditAttempt, EditTarget } from '@rw/core/contract/agentEdits'
import type { InfoField } from '@rw/core/contract/conceptInfo'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { EditTurn } from './agentEditBundles.js'
import { diffBlocks, splitBlocks } from './agentEditsDiff.js'
import type { Suggestion } from './agentSuggest.js'
import { writeAtomic } from './fsutil.js'

/** 검토를 기다리는 노트 하나: 기준판(사용자가 마지막으로 본 글)과 그 뒤의 에이전트 고침 */
export interface PendingEdit {
  key: string
  target: EditTarget
  title: string
  /** 기준판: 개념노트는 정보 조각(머리말 네 칸, 12/23)과 본문, 노트는 파일 전체. 12/23 전의 개념노트 기록은 본문만이고 읽을 때 정보 조각을 채운다 (syncPending) */
  base: string
  /** 에이전트가 마지막으로 쓴(또는 검토로 쓴) 뒤의 글. 지금 글이 이와 다르면 그 차이는 사용자가 고친 것이다 */
  after?: string
  /** 에이전트가 고친 문단을 사용자가 다시 고친 조각(trim한 글). 이 조각이 든 곳은 되돌리지 않는다 */
  yours?: string[]
  /**
   * 에이전트가 고친 정보의 칸을 사용자가 다시 고친 것 (칸 이름). 이 칸이 남아 있으면 「정보」를 되돌리지 않고, 에이전트가 그 칸의 값을 바꾸면 제안이 된다.
   * 정보 조각의 글이 아니라 칸으로 적는다: 글로 적으면 다른 칸이 바뀔 때 글이 달라져 보호가 풀린다 (12/23의 첫 기록은 yours에 조각 글 전체)
   */
  yoursInfo?: InfoField[]
  /** 작은 실수를 바로 고친 사용자의 문단 (고친 뒤의 글, agentSmallFix.ts). 되돌릴 수 있지만, 그 문단의 큰 고침은 그대로 제안이 된다 */
  small?: string[]
  /** 첫 고침 · 마지막 고침 시각 (ISO) */
  since: string
  updated: string
  /** 처음 고친 에이전트 (예전 기록) */
  agent?: string
  /** 고친 에이전트들, 처음 고친 순서 */
  agents?: string[]
  /** 에이전트가 고칠 때 남긴 한 줄들 (최근 것이 뒤) */
  notes: string[]
  /** 바꾼 글마다 남긴 이유 (10/14): text = 바꾼 글(trim). 그 글이 든 바뀐 곳 아래에 보인다. 최근 것이 뒤 */
  reasons?: { text: string; reason: string; by?: string; at: string }[]
  /** 차례마다 바꾼 문단 (12/23, agentEditBundles.ts). 예전 기록에는 없다 */
  turns?: EditTurn[]
  /** 첫 고침부터 turns에 적은 기록 */
  tracked?: boolean
}

/** suggestions: 내 문단에 대한 에이전트 고침 (11/16 시안 2절 ②, agentSuggest.ts) */
export interface StoreData { pending: PendingEdit[]; attempts: EditAttempt[]; suggestions?: Suggestion[]; /** 작업마다 에이전트가 쓴 문단 (key → trim한 글, taskOwn.ts). 커밋하지 못했거나 사용자의 이름으로 커밋된 에이전트의 글을 가려낸다 */ tasks?: Record<string, string[]>; /** 작업마다 사용자가 앱에서 쓴 문단. 에이전트가 자기 이름으로 커밋해도 사용자의 글로 본다 (taskOwn.ts) */ ownTasks?: Record<string, string[]> }

/** 설정 폴더의 agent-edits.json 하나 (라이브러리 경로마다 따로 두지 않는다: 개념노트 key는 id만) */
export class AgentEditStore {
  constructor(private readonly file: string) {}
  static fileFor(configDir: string, lib: string | undefined): string {
    // 라이브러리를 바꾸면 개념노트 기준판이 섞이지 않게 라이브러리 경로마다 파일 하나
    const h = crypto.createHash('sha1').update(path.resolve(lib ?? '-')).digest('hex').slice(0, 12)
    return path.join(configDir, 'agent-edits', `edits-${h}.json`)
  }
  read(readOnly = false): StoreData {
    let raw: string
    try { raw = fs.readFileSync(this.file, 'utf8') } catch { return { pending: [], attempts: [] } }
    try {
      const v = JSON.parse(raw) as Partial<StoreData>
      return { pending: Array.isArray(v.pending) ? v.pending : [], attempts: Array.isArray(v.attempts) ? v.attempts : [], ...(Array.isArray(v.suggestions) && { suggestions: v.suggestions }), ...(v.tasks && typeof v.tasks === 'object' && { tasks: v.tasks }), ...(v.ownTasks && typeof v.ownTasks === 'object' && { ownTasks: v.ownTasks }) }
    } catch {
      // 깨진 기록을 빈 것으로 덮어쓰면 검토 기준판을 모두 잃는다(되돌리기 불가). 옆에 보관하고 새로 시작한다
      if (readOnly) return { pending: [], attempts: [] }
      const kept = `${this.file}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`
      try { fs.renameSync(this.file, kept); console.warn(`[agent-edits] 깨진 기록을 보관함: ${kept}`) } catch { /* 이미 옮겨짐 */ }
      return { pending: [], attempts: [] }
    }
  }
  private write(d: StoreData): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    writeAtomic(this.file, `${JSON.stringify(d, null, 1)}\n`)
  }
  update(fn: (d: StoreData) => void): StoreData {
    const d = this.read()
    fn(d)
    this.write(d)
    return d
  }
  /**
   * 프로젝트마다 검토할 노트의 수 (12/28 사용자 결정, 12/27에는 제안의 수): 이미 노트에 들어간 바뀐 곳 · 아직 넣지 않은 제안 · 예전 쓰기 시도가 한 노트에 함께 있어도 하나.
   * 화면의 editReviewCount(turnCounts.ts)와 같은 기준이다. 바뀐 곳이 남았는지는 노트 파일을 읽지 않고 에이전트가 마지막에 쓴 글(after)로 본다. after가 없는 옛 기록은 남은 것으로 본다
   */
  byProject(): Record<string, number> {
    const d = this.read(), out: Record<string, number> = {}
    const changed = d.pending.filter((p) => p.after === undefined || diffBlocks(splitBlocks(p.base), splitBlocks(p.after)).length > 0)
    const notes = new Map([...changed, ...d.attempts, ...(d.suggestions ?? [])].map((x) => [x.key, x.target]))
    for (const x of notes.values()) if (x.kind !== 'concept') out[x.rid] = (out[x.rid] ?? 0) + 1
    return out
  }
  pending(key: string): PendingEdit | undefined { return this.read().pending.find((p) => p.key === key) }
}
