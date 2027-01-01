// 어디에도 속하지 않는 앱 메모 (12/1 사용자 결정, 계약 @rw/core/contract/memos). 홈 「한 일 달력」 아래 목록.
// 피드백 폴더 안 memos/YYYY-MM-DD.md(메모를 쓴 날)에 둔다. 피드백 폴더는 개인 저장소에 있어 맥 사이에 함께 보인다.
//
// 두 맥이 각자 고쳐도 잃지 않게 (docs/feedback/README.md 「메모」): 파일 이름이 피드백 날짜 파일과 같은 꼴이라
// 개인 저장소를 합칠 때 피드백 날짜 파일과 같은 항목 단위 합치기(feedbackMerge.ts → mergeJournalText)를 받는다.
// 그 합치기는 양쪽이 더한 「## 」 항목을 모두 두고, 같은 머리 줄을 양쪽이 서로 다르게 고쳤을 때만 멈춘다. 그래서
//  - 메모 하나는 「## 날 시각 · 메모 · id」 항목 하나로 쓰고, 고침 · 끝냄 · 다시 엶 · 옮김은 같은 파일 끝에 새 항목으로 덧붙인다(있는 항목을 고치지 않는다).
//    덧붙이는 항목의 머리 줄에는 덧붙일 때마다 새 글자를 붙여, 두 맥이 같은 때 덧붙여도 머리 줄이 겹치지 않는다.
//  - 지우기만 그 메모의 항목을 모두 뺀다(한쪽이 뺀 항목은 합칠 때 빠진다). 그새 다른 맥이 덧붙인 고침은 남아 메모가 다시 보인다(잃지 않는 쪽).
//  - 파일은 지우지 않는다(비어도 둔다): 한쪽이 지운 파일에 다른 쪽이 덧붙이면 git이 항목 단위로 합치지 못하고 멈춘다.
// 같은 메모를 두 맥이 따로 고치면 나중에 고친 글이 보이고, 앞의 글은 파일에 남는다.
//
// 에이전트가 적거나 고친 항목(12/28, mcpMemos.ts)은 머리 줄 끝의 덧붙인 글자 앞에 이름을 붙인다(claudecode3f2a1b). 옛 앱도 같은 항목으로 읽는다.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { MEMO_MAX, type Memo } from '@rw/core/contract/memos'
import { hashOf, writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { ConflictError, WorkbenchError } from './workbench.js'

/** 피드백 폴더 안의 메모 폴더 */
export const MEMO_DIR = 'memos'
const FILE_RE = /^\d{4}-\d{2}-\d{2}\.md$/
const ID_RE = /^m-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-[a-z0-9]+$/
const ACTIONS = ['메모', '고침', '끝냄', '다시 엶', '옮김'] as const
type Action = typeof ACTIONS[number]
/** 「## 2026-12-01 09:10:05 · 메모 · m-… (· 덧붙인 글자)」 */
const HEAD_RE = new RegExp(`^## (\\d{4}-\\d{2}-\\d{2}) (\\d{2}:\\d{2}:\\d{2}) · (${ACTIONS.join('|')}) · (m-[a-z0-9-]+)(?: · ([a-z0-9]+))?$`)
/** 글 안의 「## 」 줄은 새 항목으로 읽히지 않게 적을 때 앞에 \를 붙이고 읽을 때 뗀다 (피드백 글과 같은 규칙) */
const escape = (text: string) => text.split('\n').map((l) => l.replace(/^(\\*## )/, '\\$1')).join('\n')
const unescape = (text: string) => text.split('\n').map((l) => l.replace(/^\\(\\*## )/, '$1')).join('\n')

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Date) => ({ date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` })
/** 머리 줄의 덧붙인 글자: 새 글자 여섯, 에이전트가 쓴 것이면 그 앞에 이름(영문 · 숫자만) */
const nonce = (agent?: string) => `${agent?.replace(/[^a-z0-9]/g, '') ?? ''}${crypto.randomBytes(3).toString('hex')}`
/** 덧붙인 글자에서 에이전트 이름. 사용자가 쓴 것은 없음 */
function agentIn(tail: string | undefined): string | undefined {
  const name = /^([a-z][a-z0-9]*)[0-9a-f]{6}$/.exec(tail ?? '')?.[1]
  return name === 'claudecode' ? 'claude-code' : name
}

interface Event { date: string; time: string; action: Action; id: string; body: string; order: number; agent?: string | undefined }

/** 메모 id가 적힌 파일 (메모를 쓴 날) */
function fileOf(dir: string, id: string): string {
  const m = ID_RE.exec(id)
  if (!m) throw new WorkbenchError(404, t('그런 메모가 없습니다', 'No such memo'))
  return path.join(dir, `${m[1]}-${m[2]}-${m[3]}.md`)
}

/** 파일 하나를 항목으로 (머리 줄이 메모 꼴이 아닌 항목은 건너뛴다) */
export function parseMemoFile(text: string, start = 0): Event[] {
  const out: Event[] = []
  let cur: Event | null = null
  const lines: string[] = []
  const flush = () => { if (cur) out.push({ ...cur, body: unescape(lines.join('\n').trim()) }); lines.length = 0 }
  for (const l of text.replace(/\r\n/g, '\n').split('\n')) {
    if (l.startsWith('## ')) {
      flush()
      const m = HEAD_RE.exec(l)
      const action = ACTIONS.find((a) => a === m?.[3])
      cur = m && action ? { date: m[1]!, time: m[2]!, action, id: m[4]!, body: '', order: start + out.length, agent: agentIn(m[5]) } : null
      continue
    }
    if (cur) lines.push(l)
  }
  flush()
  return out
}

/** 지금 글을 에이전트가 썼으면 누가 · 언제와 그 전의 글. 에이전트가 잇달아 고쳤으면 처음 고치기 전의 글이다 */
function agentMark(texts: Event[]): Memo['agent'] {
  const last = texts.at(-1)
  if (!last?.agent) return undefined
  const before = texts.filter((e) => !e.agent).at(-1)?.body
  if (before === last.body) return undefined // 제자리로 돌아왔다
  return { by: last.agent, date: last.date, time: last.time.slice(0, 5), ...(before !== undefined && { before }) }
}

/** 항목들을 메모로: 쓴 항목(없으면 남은 고침)부터 시각 차례로 따라간다. 옮긴 메모는 목록에서 빠진다 */
export function replayMemos(events: Event[]): Memo[] {
  const byId = new Map<string, Event[]>()
  for (const e of events) byId.set(e.id, [...(byId.get(e.id) ?? []), e])
  const memos: (Memo & { at: string })[] = []
  for (const [id, list] of byId) {
    list.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`) || a.order - b.order)
    if (list.some((e) => e.action === '옮김')) continue
    const made = list.find((e) => e.action === '메모')
    const edits = list.filter((e) => e.action === '고침')
    const text = edits.at(-1)?.body ?? made?.body
    if (text === undefined) continue // 끝냄만 남은 것(쓴 항목과 고침이 모두 지워진 것)은 보일 글이 없다
    const m = ID_RE.exec(id)
    const toggles = list.filter((e) => e.action === '끝냄' || e.action === '다시 엶')
    const done = toggles.at(-1)?.action === '끝냄'
    const last = list.at(-1)!
    // 지금 모습: 글 · 끝냄 · 항목 수 · 마지막 항목 (다른 메모가 바뀌어도 이 메모의 hash는 그대로)
    const hash = hashOf(JSON.stringify({ id, text, done, n: list.length, last: `${last.date} ${last.time} ${last.action}` }))
    const agent = agentMark([...(made ? [made] : []), ...edits])
    memos.push({ ...(agent && { agent }), id, date: m ? `${m[1]}-${m[2]}-${m[3]}` : last.date, time: m ? `${m[4]}:${m[5]}` : last.time.slice(0, 5), text, done, hash, at: id })
  }
  return memos.sort((a, b) => b.at.localeCompare(a.at)).map(({ at: _at, ...m }) => m)
}

/** 메모 폴더의 모든 메모 (폴더가 없으면 빈 목록) */
export function listMemos(dir: string): Memo[] {
  let names: string[]
  try { names = fs.readdirSync(dir).filter((f) => FILE_RE.test(f)).sort() } catch { return [] }
  const events: Event[] = []
  for (const f of names) {
    let text: string
    try { text = fs.readFileSync(path.join(dir, f), 'utf8') } catch { continue }
    events.push(...parseMemoFile(text, events.length))
  }
  return replayMemos(events)
}

const clean = (text: string) => text.replace(/\r\n/g, '\n').trim().slice(0, MEMO_MAX)

function append(file: string, block: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  writeAtomic(file, `${before.trim() ? `${before.replace(/\n*$/, '\n')}\n` : ''}${block.replace(/\n*$/, '\n')}`)
}

/** 새 메모. 쓴 날의 파일 끝에 덧붙인다. agent = 에이전트가 적을 때 그 이름 */
export function addMemo(dir: string, text: string, now = new Date(), agent?: string): Memo {
  const body = clean(text)
  if (!body) throw new WorkbenchError(400, t('메모 글이 필요합니다', 'Memo text is required'))
  const { date, time } = stamp(now)
  const id = `m-${date.replace(/-/g, '')}-${time.replace(/:/g, '')}-${nonce()}`
  append(fileOf(dir, id), `## ${date} ${time} · 메모 · ${id}${agent ? ` · ${nonce(agent)}` : ''}\n${escape(body)}`)
  return listMemos(dir).find((m) => m.id === id)!
}

/** 읽을 때 받은 hash와 지금 메모가 같은지. 없으면 404, 다르면 409 */
export function readMemo(dir: string, id: string, baseHash: string): Memo {
  const memo = listMemos(dir).find((m) => m.id === id)
  if (!memo) throw new WorkbenchError(404, t('그런 메모가 없습니다. 다른 컴퓨터에서 지웠거나 옮겼을 수 있습니다', 'No such memo. It may have been deleted or moved on another computer'))
  if (memo.hash !== baseHash) throw new ConflictError(t('그새 메모가 바뀌었습니다. 다시 읽은 뒤 고쳐 주세요', 'The memo changed in the meantime. Reload it and edit again'), memo.hash)
  return memo
}

function event(dir: string, id: string, action: Exclude<Action, '메모'>, body: string, now: Date, agent?: string): void {
  const { date, time } = stamp(now)
  append(fileOf(dir, id), `## ${date} ${time} · ${action} · ${id} · ${nonce(agent)}${body ? `\n${escape(body)}` : ''}`)
}

/** 글 고치기 · 끝냄 · 다시 열기. 바뀐 것만 덧붙인다 */
export function editMemo(dir: string, id: string, change: { baseHash: string; text?: string; done?: boolean; agent?: string }, now = new Date()): void {
  const memo = readMemo(dir, id, change.baseHash)
  if (change.text !== undefined) {
    const body = clean(change.text)
    if (!body) throw new WorkbenchError(400, t('메모 글이 필요합니다. 지우려면 삭제를 쓰세요', 'Memo text is required. Use Delete to remove it'))
    if (body !== memo.text) event(dir, id, '고침', body, now, change.agent)
  }
  if (change.done !== undefined && change.done !== memo.done) event(dir, id, change.done ? '끝냄' : '다시 엶', '', now)
}

/** 옮긴 표시 (옮긴 메모는 목록에서 빠진다). 옮긴 곳을 적어 둔다: 피드백 항목 키, 또는 프로젝트의 기록(1/1, `<프로젝트>/<기록 id>`) */
export function markMemoMoved(dir: string, id: string, to: string, place: '피드백' | '기록' = '피드백', now = new Date()): void {
  event(dir, id, '옮김', `- ${place}: ${to.replace(/\s+/g, ' ')}`, now)
}

/** 지우기: 그 메모의 항목을 파일에서 모두 뺀다. 파일은 비어도 남긴다 (맨 위 설명) */
export function deleteMemo(dir: string, id: string, baseHash: string): void {
  readMemo(dir, id, baseHash)
  const file = fileOf(dir, id)
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const kept: string[] = []
  let keep = true
  for (const l of text.split('\n')) {
    if (l.startsWith('## ')) keep = HEAD_RE.exec(l)?.[4] !== id
    if (keep) kept.push(l)
  }
  const out = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  writeAtomic(file, out ? `${out}\n` : '')
}
