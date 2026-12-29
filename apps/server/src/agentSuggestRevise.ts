// 다시 제안 상태를 앱 설정 폴더에 남긴다 (#936 남은 일 13). 그 전에는 서버 메모리에만 있어 앱을 다시 켜면 「다시 제안 중」과 실패 까닭이 사라졌다.
// 연구 저장소의 파일은 그대로다: 제안과 같은 곳(<설정 폴더>/agent-edits/)에 파일 하나를 둔다.
// 앱을 다시 켜면 한 번짜리 실행은 이미 죽었으므로 「다시 제안 중」을 실패로 바꾼다. 대화에 맡긴 것은 그대로 두고 라우트가 그 대화가 끝났는지 다시 본다.
// 대화가 맡을 시간(until)과 보낸 의견(text)도 함께 남아, 다시 켠 뒤에도 그 시간이 지나면 맡음이 풀린다 (12/8 #928).
import fs from 'node:fs'
import path from 'node:path'
import type { Landed } from './agentSuggestLanded.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'

/** 의견을 보낸 대화 (그 제안을 만든 대화) */
export type InChat = { id: string; rid: string }
/**
 * 다시 쓰는 중: chat = 의견을 보낸 대화(없으면 한 번짜리 실행), at = 보낼 때 제안의 시각(그 뒤 바뀌면 새 글이 온 것).
 * 12/8 #928 맡을 시간: until = 그 대화가 이때까지 의견을 맡지(읽기 시작하지) 않으면 맡음이 풀린다, taken = 그 대화가 맡았다,
 * text = 보낸 의견(풀리면 한 번짜리 실행에 넘긴다), released = 풀려서 한 번짜리 실행이 고치는 중.
 * 12/9: 보낸 지시를 다시 그려 찾지 않고 보낸 그대로 찾는다. prompt = 에이전트에게 넘긴 글, line = 대화에 남은 의견 줄의 열쇠(시각과 글, agentChatsWithdraw.ts lineKeyOf).
 * 맡은 뒤에도 until을 남긴다: 그 차례가 읽지 못하고 끝나 의견이 다시 다음 차례를 기다리면 맡음을 거두고 그 시간을 다시 건다
 */
/** picked (12/28) = 사용자가 고른 대화: 맡을 시간(until) 없이 그 대화의 차례를 기다린다. 사용자가 「새 대화로 바꾸기」로 거둔다. memo = 의견을 남긴 메모 기록의 id (거두면 함께 지운다). before = 읽기 전에 앞 차례가 남긴 것의 수 (noteComments.ts saidBefore) */
export type Revising = { chat?: InChat; at: string; until?: string; taken?: true; text?: string; prompt?: string; line?: string; released?: true; picked?: true; memo?: string; before?: number }
/** 마지막 다시 제안이 실패한 까닭 */
export type ReviseFailure = { why: string; chat?: InChat; at?: string }

/** 바뀔 때마다 파일에 쓰는 Map: 라우트는 보통 Map처럼 쓴다 */
class SavedMap<V> extends Map<string, V> {
  constructor(private readonly changed: () => void) { super() }
  override set(k: string, v: V): this { super.set(k, v); this.changed(); return this }
  override delete(k: string): boolean { const had = super.delete(k); if (had) this.changed(); return had }
  override clear(): void { const had = this.size > 0; super.clear(); if (had) this.changed() }
  /** 파일에서 읽은 값: 다시 쓰지 않는다 */
  load(k: string, v: V): void { super.set(k, v) }
}

export const RESTART_WHY = () => t('앱을 다시 켜서 다시 제안이 멈췄습니다. 의견을 다시 보내 주세요', 'The app restarted and the revision stopped. Send the comment again')

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v)) : {})
const chatOf = (v: unknown): InChat | undefined => {
  const o = rec(v)
  return typeof o.id === 'string' && typeof o.rid === 'string' ? { id: o.id, rid: o.rid } : undefined
}

export class ReviseState {
  readonly revising: SavedMap<Revising>
  readonly failed: SavedMap<ReviseFailure>
  /** 다시 쓰는 사이 승인해 노트에 들어간 새 문단 (승인한 제안의 id, agentSuggestLanded.ts). 그 대화의 차례가 끝나면 지운다 */
  readonly landed: SavedMap<Landed>
  private loading = true

  /** file = 남길 파일, live = 지금 있는 제안 id (없어진 제안의 줄은 읽을 때 버린다) */
  constructor(private readonly file: string, live?: Set<string>) {
    const save = () => { if (!this.loading) this.save() }
    this.revising = new SavedMap(save)
    this.failed = new SavedMap(save)
    this.landed = new SavedMap(save)
    let raw: Record<string, unknown> = {}
    try { raw = rec(JSON.parse(fs.readFileSync(file, 'utf8'))) } catch { /* 없거나 깨졌으면 빈 상태로 시작한다: 잃는 것은 카드의 알림 글뿐이다 */ }
    let dropped = false
    for (const [id, v] of Object.entries(rec(raw.failed))) {
      const o = rec(v)
      if ((live && !live.has(id)) || typeof o.why !== 'string') { dropped = true; continue }
      const chat = chatOf(o.chat)
      this.failed.load(id, { why: o.why, ...(chat && { chat }), ...(typeof o.at === 'string' && { at: o.at }) })
    }
    for (const [id, v] of Object.entries(rec(raw.revising))) {
      const o = rec(v)
      if ((live && !live.has(id)) || typeof o.at !== 'string') { dropped = true; continue }
      const chat = chatOf(o.chat)
      if (chat) this.revising.load(id, { chat, at: o.at, ...(typeof o.until === 'string' && { until: o.until }), ...(o.taken === true && { taken: true as const }), ...(typeof o.text === 'string' && { text: o.text }),
        ...(typeof o.prompt === 'string' && { prompt: o.prompt }), ...(typeof o.line === 'string' && { line: o.line }), ...(o.picked === true && { picked: true as const }), ...(typeof o.memo === 'string' && { memo: o.memo }), ...(typeof o.before === 'number' && { before: o.before }) })
      else { this.failed.load(id, { why: RESTART_WHY() }); dropped = true } // 한 번짜리 실행은 앱과 함께 끝났다
    }
    for (const [id, v] of Object.entries(rec(raw.landed))) {
      const { key, chat, before, text, used } = rec(v)
      if (typeof key === 'string' && typeof chat === 'string' && typeof before === 'string' && typeof text === 'string' && text) this.landed.load(id, { key, chat, before, text, ...(used === true && { used }) })
    }
    this.loading = false
    if (dropped) this.save()
  }

  /** 제안 기록 파일 옆: edits-<h>.json → revise-<h>.json (라이브러리마다 하나) */
  static fileFor(editsFile: string): string {
    return path.join(path.dirname(editsFile), path.basename(editsFile).replace(/^edits-/, 'revise-'))
  }

  private save(): void {
    const data = { revising: Object.fromEntries(this.revising), failed: Object.fromEntries(this.failed), ...(this.landed.size && { landed: Object.fromEntries(this.landed) }) }
    try {
      if (!this.revising.size && !this.failed.size && !this.landed.size) { fs.rmSync(this.file, { force: true }); return }
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      writeAtomic(this.file, `${JSON.stringify(data, null, 1)}\n`)
    } catch (e) { console.warn('[agent-edits] 다시 제안 상태를 남기지 못함', e) }
  }
}
