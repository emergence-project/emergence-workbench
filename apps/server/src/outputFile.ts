// 작업물의 output.yaml 읽기 · 쓰기와 그 자리 (outputs.ts에서 나눔): 작업의 실행 · 시도 기록(taskRuns.ts · taskAttempts.ts)도 읽어,
// 작업물의 쓰임(outputUses.ts)이 그 기록을 읽을 때 서로 물리지 않게 한다
import path from 'node:path'
import YAML from 'yaml'
import { OUTPUT_KINDS, type OutputKind, type OutputStored } from '@rw/core/contract/outputs'
import type { Workbench } from './workbench.js'

export const OUTPUTS_DIR = 'outputs'
export const OUTPUT_YAML = 'output.yaml'
export const OUTPUT_FORMAT = 1
/** 사용자의 판 */
export const ME = 'me'

/** output.yaml의 판 한 줄 */
export interface RawVersion { n: number; at: string; by: string; title?: string; agent?: string; note?: string; size: number; sha?: string }
/** output.yaml (모르는 칸은 extra로 남겨 쓸 때 그대로 둔다) */
export interface RawOutput {
  name: string; description?: string; kind?: OutputKind; chat?: string; state: OutputStored; archived?: string; created: string
  /** 아직 보지 않은 새 판이 올 때 이 작업물을 쓰던 노트의 본문 파일 (명세 114 「새 판 알림」) */
  changed?: string[]
  versions: RawVersion[]; extra: Record<string, unknown>
}
const KNOWN = new Set(['format', 'name', 'description', 'kind', 'chat', 'state', 'archived', 'changed', 'created', 'versions'])

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : undefined)

export const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)

export function parseOutput(text: string): RawOutput | null {
  let o: unknown
  try { o = YAML.parse(text) } catch { return null }
  if (!isRecord(o)) return null
  const name = str(o.name)
  if (!name) return null
  const state = (['waiting', 'checked', 'archived'] as const).find((s) => s === o.state) ?? 'waiting'
  const kind = OUTPUT_KINDS.find((k) => k === o.kind)
  const versions: RawVersion[] = []
  if (Array.isArray(o.versions)) for (const v of o.versions) {
    if (!isRecord(v)) continue
    const r = v
    const n = Number(r.n), size = Number(r.size)
    if (!Number.isInteger(n) || n < 1) continue
    versions.push({ n, at: str(r.at) ?? '', by: str(r.by) ?? ME, size: Number.isFinite(size) ? size : 0,
      ...(str(r.title) && { title: str(r.title) }), ...(str(r.agent) && { agent: str(r.agent) }), ...(str(r.note) && { note: str(r.note) }), ...(str(r.sha) && { sha: str(r.sha) }) })
  }
  versions.sort((a, b) => a.n - b.n)
  const changed = Array.isArray(o.changed) ? o.changed.filter((x): x is string => typeof x === 'string') : []
  const extra = Object.fromEntries(Object.entries(o).filter(([k]) => !KNOWN.has(k)))
  return { name, state, created: str(o.created) ?? versions[0]?.at ?? '', versions, extra,
    ...(str(o.description) && { description: str(o.description) }), ...(kind && { kind }), ...(str(o.chat) && { chat: str(o.chat) }), ...(str(o.archived) && { archived: str(o.archived) }), ...(changed.length && { changed }) }
}

export function dumpOutput(o: RawOutput): string {
  const value = {
    format: OUTPUT_FORMAT, name: o.name, ...(o.description && { description: o.description }), ...(o.kind && { kind: o.kind }), ...(o.chat && { chat: o.chat }),
    state: o.state, ...(o.archived && { archived: o.archived }), ...(o.changed?.length && { changed: o.changed }), created: o.created,
    versions: o.versions.map((v) => ({ n: v.n, at: v.at, by: v.by, ...(v.title && { title: v.title }), ...(v.agent && { agent: v.agent }), ...(v.note && { note: v.note }), size: v.size, ...(v.sha && { sha: v.sha }) })),
    ...o.extra,
  }
  return YAML.stringify(value, { lineWidth: 0 })
}

export const outputsRoot = (wb: Workbench) => path.join(wb.root, OUTPUTS_DIR)
