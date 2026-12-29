/**
 * 앱 이력의 오류 (12/27 사용자 결정): 앱이 만난 오류를 설정 폴더 history/errors.jsonl에 한 줄씩 적는다. 저장소에 올리지 않고 컴퓨터마다 따로다.
 * - 일이 생겼을 때만 쓴다. 주기 검사는 없고, 쓰지 못해도 원래 일을 막지 않는다.
 * - 같은 오류는 번호가 같다: 번호를 종류와 제목(시각 · id · 경로를 뺀 첫 줄)에서 만든다. 횟수와 때는 읽을 때 센다.
 * - 이메일 · 열쇠는 가리고, 대화 내용은 받지 않는다.
 * - 파일이 커지면 쓰는 김에 줄인다(compact): 종류마다 요약 한 줄, 처음 1개와 마지막 5개만 둔다. 90일이 지난 것은 요약만 남긴다.
 * - 고친 PR은 적지 않고 git 기록에서 읽는다: PR 설명의 「고친 오류: e-3fa9c1」 (appHistoryRead.ts gitFixes).
 */
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ErrorKind } from '@rw/core/contract/appHistory'
import { apiLimitKind } from './agentApiLimit.js'
import { limitOf } from './agentBoard.js'
import { needsLogin } from './agentLastError.js'
import { writeAtomic } from './fsutil.js'
import { maskSecrets } from './mcpCentralRead.js'

export const HISTORY_DIR = 'history'
const TITLE = 160
const TEXT = 4000
const KEEP_LAST = 5
const OLD_MS = 90 * 86_400_000
/** 이만큼 쌓이면 줄인다. 줄인 뒤에도 크면 그 두 배가 되었을 때 다시 */
const COMPACT_AT = 1024 * 1024
/** 활동(appActivity.ts)의 2MB와 합쳐 20MB */
export const MAX_BYTES = 18 * 1024 * 1024

/** 한 번 난 오류 */
interface Hit { at: string; id: string; kind: ErrorKind; title: string; app?: string; chat?: string; text?: string }
/** 줄인 것: 뺀 줄의 수와 처음 · 마지막 때, 버전마다의 수 */
interface Sum { sum: true; id: string; kind: ErrorKind; title: string; n: number; first: string; last: string; apps: Record<string, number> }
/** 에이전트의 보고와 이음 */
interface Link { at: string; id: string; report: string }
type Line = Hit | Sum | Link

export interface ErrorGroup {
  id: string; kind: ErrorKind; title: string; count: number; first: string; last: string
  /** 버전(커밋)마다 난 수 */
  apps: Map<string, number>
  hits: Hit[]
  reports: string[]
}

export interface ErrorInput { kind: ErrorKind; title: string; text?: string; chat?: string }

const home = os.homedir()
/**
 * 이력에 남길 만큼만 본다: 앞의 8천 자만 두고, 300자 넘게 이어진 토막은 뺀다.
 * 자른 끝의 토막은 버린다: 열쇠의 앞부분만 남으면 가리지 못한다
 */
const bounded = (s: string) => (s.length > TEXT * 2 ? s.slice(0, TEXT * 2) : s).replace(/\S{300,}/g, '<long>').replace(/\S+$/, (last) => (s.length > TEXT * 2 ? '…' : last))
/** 적기 전에 가린다: 열쇠 · 이메일(maskSecrets)과 홈 폴더 이름 */
const clean = (s: string) => maskSecrets(bounded(s)).replaceAll(home, '~').replace(/\/(?:Users|home)\/[^/\s'"]+/g, '~')

/** 제목: 첫 줄에서 때마다 다른 것(시각 · id · 경로 · 긴 수)을 뺀다. 종료 코드와 HTTP 상태처럼 짧은 수는 뜻이 있어 둔다 */
export function errorTitle(s: string): string {
  const line = clean(s).split('\n').map((l) => l.trim()).find(Boolean) ?? '?'
  return line
    .replace(/\b\d{4}-\d{2}-\d{2}-[0-9a-f]{8}\b/gi, '<id>')
    .replace(/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/g, '<time>')
    .replace(/\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b/g, '<time>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<id>')
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{7,64}\b/gi, '<id>')
    .replace(/\b\w+_(?=\w*\d)\w{12,}\b/g, '<id>')
    .replace(/(^|[\s'"`(=:])(?:~|\.{1,2})?\/(?!\/|api\/)[^\s'"`),:]+(?:\/[^\s'"`),:]+)+(?::\d+)*/g, '$1<path>')
    .replace(/\b\d+(?:\.\d+)?(?=\s?(?:ms|s|초|분|MB|KB|bytes)\b)/g, '<n>')
    .replace(/\b\d{4,}\b/g, '<n>')
    .slice(0, TITLE)
}

export const errorId = (kind: ErrorKind, title: string): string => `e-${createHash('sha1').update(`${kind}\n${title}`).digest('hex').slice(0, 6)}`

const isSum = (l: Line): l is Sum => 'sum' in l
const isLink = (l: Line): l is Link => 'report' in l
const isHit = (l: Line): l is Hit => !isSum(l) && !isLink(l)

function parse(raw: string): Line[] {
  const out: Line[] = []
  for (const l of raw.split('\n')) {
    if (!l) continue
    // 쓰다 끊긴 줄은 그 줄만 버린다
    try { const v = JSON.parse(l) as Line; if (typeof v?.id === 'string') out.push(v) } catch { /* 다음 줄 */ }
  }
  return out
}

function groupsOf(lines: Line[]): Map<string, ErrorGroup> {
  const out = new Map<string, ErrorGroup>()
  for (const l of lines) {
    if (isLink(l)) continue
    const n = isSum(l) ? l.n : 1, first = isSum(l) ? l.first : l.at, last = isSum(l) ? l.last : l.at
    let g = out.get(l.id)
    if (!g) out.set(l.id, g = { id: l.id, kind: l.kind, title: l.title, count: 0, first, last, apps: new Map(), hits: [], reports: [] })
    g.count += n
    if (first < g.first) g.first = first
    if (last > g.last) g.last = last
    for (const [app, k] of isSum(l) ? Object.entries(l.apps) : l.app ? [[l.app, 1] as const] : []) g.apps.set(app, (g.apps.get(app) ?? 0) + k)
    if (isHit(l)) g.hits.push(l)
  }
  for (const l of lines) if (isLink(l)) { const g = out.get(l.id); if (g && !g.reports.includes(l.report)) g.reports.push(l.report) }
  return out
}

/** 줄이기: 종류마다 요약 한 줄 + 처음 1개와 마지막 5개. 90일 동안 나지 않은 것과 크기를 넘는 오래된 것은 요약만, 그래도 넘으면 오래된 요약부터 뺀다 */
export function compact(lines: Line[], now: number, max = MAX_BYTES): Line[] {
  const kept = [...groupsOf(lines).values()].sort((a, b) => b.last.localeCompare(a.last)).map((g) => {
    const old = now - Date.parse(g.last) > OLD_MS
    const stay = old ? [] : g.hits.length <= KEEP_LAST + 1 ? g.hits : [g.hits[0]!, ...g.hits.slice(-KEEP_LAST)]
    const make = (hits: Hit[]): Line[] => {
      const n = g.count - hits.length
      const apps = new Map(g.apps)
      for (const h of hits) if (h.app) apps.set(h.app, apps.get(h.app)! - 1)
      return [
        ...(n > 0 ? [{ sum: true as const, id: g.id, kind: g.kind, title: g.title, n, first: g.first, last: hits.length ? g.first : g.last, apps: Object.fromEntries([...apps].filter(([, k]) => k > 0).slice(-20)) }] : []),
        ...hits, ...g.reports.map((report) => ({ at: g.last, id: g.id, report })),
      ]
    }
    return { full: make(stay), short: make([]) }
  })
  const size = (ls: Line[]) => ls.reduce((n, l) => n + Buffer.byteLength(JSON.stringify(l)) + 1, 0)
  const out: Line[] = []
  let used = 0
  for (const k of kept) {
    const pick = [k.full, k.short].find((ls) => used + size(ls) <= max)
    if (!pick) break
    used += size(pick)
    out.push(...pick)
  }
  return out
}

export class AppHistory {
  readonly file: string
  private size: number | null = null
  private limit = COMPACT_AT

  constructor(configDir: string, private readonly app?: string, private readonly now: () => Date = () => new Date()) {
    this.file = path.join(configDir, HISTORY_DIR, 'errors.jsonl')
  }

  private append(l: Line): void {
    const s = `${JSON.stringify(l)}\n`
    if (this.size === null) {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      this.size = fs.statSync(this.file, { throwIfNoEntry: false })?.size ?? 0
    }
    fs.appendFileSync(this.file, s, { mode: 0o600 })
    this.size += Buffer.byteLength(s)
    if (this.size <= this.limit) return
    const text = compact(this.lines(), this.now().getTime()).map((x) => `${JSON.stringify(x)}\n`).join('')
    writeAtomic(this.file, text, { mode: 0o600 })
    this.size = Buffer.byteLength(text)
    this.limit = Math.min(MAX_BYTES, Math.max(COMPACT_AT, this.size * 2))
  }

  /** 오류 하나를 적고 번호를 돌려준다. 던지지 않는다 */
  error(e: ErrorInput): string | undefined {
    try {
      const title = errorTitle(e.title), id = errorId(e.kind, title)
      this.append({ at: this.now().toISOString(), id, kind: e.kind, title, ...(this.app && { app: this.app }), ...(e.chat && { chat: e.chat }), ...(e.text && { text: clean(e.text).slice(0, TEXT) }) })
      return id
    } catch { return undefined }
  }

  /** 글에 적힌 번호를 이 보고와 잇는다. 이 컴퓨터에 없는 번호는 넘긴다 */
  report(text: string, report: string): void {
    try {
      const ids = new Set(text.match(/\be-[0-9a-f]{6}\b/g))
      if (!ids.size) return
      const known = groupsOf(this.lines())
      for (const id of ids) if (known.has(id)) this.append({ at: this.now().toISOString(), id, report })
    } catch { /* 잇지 못해도 보고는 남는다 */ }
  }

  private lines(): Line[] {
    try { return parse(fs.readFileSync(this.file, 'utf8')) } catch { return [] }
  }

  /** 마지막에 난 것부터 */
  errors(): ErrorGroup[] { return [...groupsOf(this.lines()).values()].sort((a, b) => b.last.localeCompare(a.last)) }
}

/** 이 프로세스의 이력 (app.ts가 정한다). 저절로 도는 일처럼 앱을 받지 않는 곳도 적는다. 정하기 전에는 아무것도 적지 않는다 */
let here: AppHistory | undefined
export function setAppHistory(h: AppHistory): void { here = h }
export const appHistory = (): AppHistory | undefined => here
export function noteError(e: ErrorInput): string | undefined { return here?.error(e) }

/** 비정상 종료의 제목: 「exited with code 1」만으로는 까닭이 갈리지 않아, stderr에서 오류를 말하는 첫 줄을 붙인다 */
const crashTitle = (text: string): string => {
  const [head = '?', ...rest] = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const why = rest.find((l) => /error|fail|denied|not found|오류|실패/i.test(l))
  return why ? `${head} — ${why}` : head
}
export const crashErrorId = (text: string): string => errorId('chat', errorTitle(crashTitle(text)))
/** 에이전트 대화의 비정상 종료 (agentCrash.ts가 알아본 것). 콘솔 지출 한도 안내(agentApiLimit.ts)는 앱의 오류가 아니다 */
export function noteCrash(text: string, chat: string): void {
  if (!text.includes('platform.claude.com')) noteError({ kind: 'chat', title: crashTitle(text), text, chat })
}

/**
 * 에이전트가 오류로 끝낸 차례 (12/29): 프로세스는 살아 있어 비정상 종료가 아니지만, 대화에만 남아 되풀이되는지 알 수 없었다.
 * 사용자가 로그인하거나 한도가 풀리기를 기다리면 되는 것은 앱의 오류가 아니다
 */
export function noteFailedTurn(text: string, chat: string): void {
  if (needsLogin(text) || limitOf(text) || apiLimitKind(text) || text.includes('platform.claude.com')) return
  noteError({ kind: 'chat', title: text, text, chat })
}

/** Codex 대화를 격리하지 못한 것 (12/28 피드백, codexBox.ts · agentAcp.ts): 화면의 까닭은 「확인하지 못함」 하나라서, 실패한 단계와 오류의 글을 여기에 남긴다. 적기만 하고 던지지 않는다 */
export function noteUnboxed(step: string, e: unknown, chat?: string): void {
  try {
    // 오류 안에 든 JSON 글의 \" 와 \n을 푼다: 풀지 않으면 「"token":"…"」 꼴을 가리지 못한다
    const why = `${e instanceof Error ? e.message : e}`.replace(/\\+(["n])/g, (_, c) => (c === 'n' ? '\n' : '"')).trim()
    noteError({ kind: 'chat', title: `Codex isolation, ${step}: ${why}`, text: `Codex isolation, ${step}: ${why}${e instanceof Error && e.stack ? `\n${e.stack.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 5).join('\n')}` : ''}`, ...(chat && { chat }) })
  } catch { /* 글로 바꿀 수 없는 값: 적지 못해도 대화는 연다 */ }
}

/** 저절로 도는 일의 실패. 이어지는 같은 실패는 풀릴 때까지 한 번으로 센다 (scheduler.ts) */
export function noteJobError(name: string, e: unknown): void {
  const message = e instanceof Error ? e.message : String(e)
  noteError({ kind: 'job', title: `${name}: ${message}`, text: e instanceof Error ? e.stack ?? message : message })
}
