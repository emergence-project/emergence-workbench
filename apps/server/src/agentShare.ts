/**
 * 다른 컴퓨터의 대화 보기와 이 컴퓨터에서 이어 하기 (11/20 사용자 결정 "읽기만 보이게" + 「요약으로 이어 하기」).
 *
 * 대화 기록은 컴퓨터마다 앱 설정 폴더(agent-chats/)에 있어, 맥미니에서 돌린 대화가 맥북 보관함에 보이지 않았다.
 * - 올리기: 맞추기(routes/backup.ts)가 이 컴퓨터의 대화를 개인 저장소 _chats/<컴퓨터>/<id>.json으로 올린다. 줄은 내 지시 · 에이전트 글 ·
 *   물음 · 계획 · 시안 카드에 한 답 · 고친 파일(+n −n) · 오류만 담는다(도구 줄 · 생각 · 명령의 허락 카드 · 고친 내용은 빼서 작게). 열쇠 · 토큰 · 달력 주소는 가린다.
 *   긴 대화에서 잘린 앞줄은 그 곁의 <id>.older.jsonl로 올린다 (명세 186, chatBackup.ts). 중앙 대화도 올린다(11/20: 서버로 중앙을 하나로 모으면서 맥마다 돌던 예전 중앙도 다른 맥에서 읽기만 보이게).
 *   작업 설명(명세 127 PR 2)은 이 컴퓨터가 계산한 화면의 모양(workBoard: 줄 · 정리 전인 말 · 걸린 수)으로 올려 다른 컴퓨터의 작업 현황에서 읽기만 보인다.
 *   올리는 글에는 표시(이어 가기 · 섞여 읽힘 · 줄 섬)와 도는 상태가 없어, 받는 쪽이 다시 세면 결과가 달라진다.
 * - 보기: 다른 컴퓨터의 대화는 목록에 그 컴퓨터 이름(machine)을 달고 보관함에 읽기 전용으로 보인다(꺼내기 · 지우기 · 보내기 없음).
 *   이 컴퓨터의 이름으로 올렸는데 이 컴퓨터에 없는 대화(이름이 같은 옛 컴퓨터의 것)도 같이 보인다 (명세 186 PR 2, sameName).
 * - 이어 하기: 「이 맥에서 이어 하기」를 누르면 같은 프로젝트 · 범위 · 설정으로 이 컴퓨터의 새 대화를 만들고 앞 줄을 그대로 옮긴다.
 *   Claude 세션 파일은 옮기지 않는다(컴퓨터마다 경로가 다르고 크다): 첫 지시에 앞 대화의 요약(carryText)을 붙여 넘긴다.
 *   같은 대화를 두 번 이어 오면 처음 만든 대화를 연다.
 * - 보관 요청 (11/20 사용자 "대화를 여는 권한도 있으니 닫을 권한도"): 중앙의 chat_archive가 다른 컴퓨터의 대화를 고르면 이 컴퓨터는 바꿀 수 없으니
 *   요청을 _chats/<이 컴퓨터>/_archive.json으로 올린다. 대상 컴퓨터는 맞추기 뒤 자기 앞으로 온 요청을 읽어, 그 대화가 일하는 중이 아니고
 *   요청 뒤에 다시 쓰지 않았으면 보관한다(applyArchiveAsks). 요청은 대상이 보관됐거나 · 요청 뒤에 다시 쓰였거나 · 없어지면 다음 올리기에서 빠진다.
 *   끝난 대화 복구(chat_unarchive, 11/20 사용자 "종료된 대화를 복구하는 것도")는 같은 길로 undo 요청을 보낸다. 지우기는 중앙에게 없다(사용자만).
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { CENTRAL_RID, ChatItem, ChatRow, type CentralArchived, type Chat, type ChatHit } from '@rw/core/contract/agentChats'
import { agentAsks } from '@rw/core'
import { LIVE, rowOf, type Stored } from './agentChats.js'
import { inList } from './agentChatsList.js'
import { findChats } from './agentChatFind.js'
import { olderFile, readOlder } from './agentChatOlder.js'
import { MockupChats } from './agentMockupChats.js'
import { packFile } from './agentTidy.js'
import { RELAY_HEAD, outsideHead, readOutsideHead, readTalkHead, talkHead, speaker } from './agentRelay.js'
import { machineName } from './backup.js'
import { answerText, FILES_EXT, goneChats, masked, type ChatUpload } from './chatBackup.js'
import { isShown, type StoredFile } from './chatUploads.js'
import { t } from './i18n.js'
import { assertRealInside, WorkbenchError } from './workbench.js'
import type { WorkBoard } from '@rw/core/contract/agentWork'
import { boardWork, carriedNote, noteOf, toldAsks, workCarry } from './agentWork.js'

/** 개인 저장소 안 대화 폴더 */
export const SHARE_ROOT = '_chats'
/** 다른 컴퓨터의 대화 하나 */
export interface ForeignChat { machine: string; row: ChatRow; items: ChatItem[]; /** 그 컴퓨터에서 보관했는가 (row.archived는 여기서 늘 true) */ archived: boolean; /** 그 대화의 작업 설명: 그 컴퓨터가 올릴 때 계산한 화면의 모양 (명세 127 PR 2, contract/agentWork.ts WorkBoard. 읽는 곳이 모양을 본다) */ workBoard?: unknown; /** 그 대화의 작업 목록 원본 (WorkNote): 이어 갈 때 가져온다 */ work?: unknown }
/** 다른 컴퓨터에 보내는 보관 요청 (중앙의 chat_archive). machine = 그 대화가 있는 컴퓨터, undo = 보관함에서 꺼내기 (chat_unarchive) */
export interface ArchiveAsk { machine: string; id: string; title: string; reason: string; at: string; undo?: boolean }
/** _chats/<컴퓨터>/ 안 보관 요청 파일 이름 (대화 파일과 섞이지 않게 _로 시작) */
export const ARCHIVE_ASKS = '_archive'
/** 이 컴퓨터가 보낸 보관 요청을 두는 파일 (대화 폴더 안. .json으로 끝나지 않아 대화로 읽히지 않는다) */
const ASKS_FILE = 'archive-asks.jsonl'
/** 이어 올 때 첫 지시에 붙이는 앞 대화의 길이 (글자) */
export const CARRY_MAX = 12_000

/** 올릴 줄: 내 지시 · 에이전트 글(하위 에이전트 빼고) · 물음 · 계획 · 시안 카드에 한 답 · 고친 파일(내용 빼고) · 오류 */
export function shareItems(items: ChatItem[]): ChatItem[] {
  const out: ChatItem[] = []
  for (const it of items) {
    // 중앙이 전한 말은 새 칸 없이 글 머리 「[중앙이 전함] 」으로 올린다: 옛 버전의 ChatItem은 strict라 relayed 칸이 있으면 그 줄을 버린다.
    // 새 버전은 읽을 때 그 머리를 relayed로 되돌린다 (relayedFromShare)
    // 첨부의 onScreen(12/25)도 같은 까닭으로 뺀다
    // 붙인 그림의 파일(pics, 명세 186 PR 5)도 같은 까닭으로 새 칸 대신 첨부로 올린다: 옛 버전에는 이름 칩으로 보인다 (picsFromShare가 되돌린다)
    if (it.kind === 'user' && !it.auto) {
      const attach = [...(it.attach ?? []).map(({ onScreen: _, ...a }) => a), ...(it.pics ?? []).map((ref, i) => ({ kind: 'upload' as const, ref, label: it.imageNames?.[i] ?? '', crop: ref }))]
      out.push({ kind: 'user', at: it.at, text: sharedText(it), ...(attach.length && { attach }), ...(!it.pics && it.images && { images: it.images, ...(it.imageNames && { imageNames: it.imageNames }) }) })
    }
    else if (it.kind === 'text' && !it.sub) out.push({ kind: 'text', at: it.at, text: it.text })
    else if (it.kind === 'edit') out.push({ kind: 'edit', at: it.at, file: it.file, parts: [], added: it.added, removed: it.removed, ...(it.via && { via: it.via }) })
    else if (it.kind === 'error') out.push({ kind: 'error', at: it.at, text: it.text })
    else if (it.kind === 'ask') { const text = answerText(it); if (text) out.push({ kind: 'text', at: it.answeredAt ?? it.at, text }) }
  }
  return out
}

/**
 * 올리는 사용자 줄의 글: 중앙이 전한 말은 머리 「[중앙이 전함] 」, 사용자가 쓴 글이 마침 그 머리(나 표시 글자)로 시작하면 앞에 보이지 않는 표시 글자(U+2060)를 붙여
 * 받는 쪽이 중앙의 말로 잘못 읽지 않게 한다 (옛 버전은 글을 그대로 보인다: 표시 글자는 보이지 않는다)
 */
const MARK = '\u2060'
function sharedText(it: Extract<ChatItem, { kind: 'user' }>): string {
  if (it.from) return `${talkHead(it.from)} ${it.text}`
  if (it.outside !== undefined) return `${outsideHead(it.outside)} ${it.text}`
  if (it.relayed) return `${RELAY_HEAD} ${it.text}`
  return readTalkHead(it.text) || readOutsideHead(it.text) || it.text.startsWith(`${RELAY_HEAD} `) || it.text.startsWith(MARK) ? `${MARK}${it.text}` : it.text
}

/** 첨부로 올린 그림(shareItems)을 붙인 그림으로 되돌린다: ref와 crop이 같은 것은 이것뿐이다 */
function picsFromShare(it: ChatItem): ChatItem {
  if (it.kind !== 'user') return it
  const pics = (it.attach ?? []).filter((a) => a.kind === 'upload' && a.crop === a.ref && isShown(a.ref))
  if (!pics.length) return it
  const { attach, ...rest } = it, left = attach!.filter((a) => !pics.includes(a))
  return { ...rest, ...(left.length && { attach: left }), images: pics.length, ...(pics.some((a) => a.label) && { imageNames: pics.map((a) => a.label) }), pics: pics.map((a) => a.ref) }
}

/** 이 줄들이 쓰는 올린 파일: 붙인 그림 · 영역 그림 · 붙인 파일 */
const fileRefs = (items: readonly ChatItem[]): string[] => items.flatMap((it) => (it.kind !== 'user' ? [] : [
  ...(it.pics ?? []), ...(it.attach ?? []).flatMap((a) => [...(a.crop ? [a.crop] : []), ...(a.kind === 'upload' ? [a.ref] : [])])]))

/** 올린 줄의 머리를 되돌린다 (shareItems의 거꾸로): 표시 글자로 시작하면 그 글자만 떼고(사용자의 글), 「[중앙이 전함] 」이면 relayed */
export function relayedFromShare(shared: ChatItem): ChatItem {
  const it = picsFromShare(shared)
  if (it.kind !== 'user' || it.relayed) return it
  if (it.text.startsWith(MARK)) return { ...it, text: it.text.slice(MARK.length) }
  const talk = readTalkHead(it.text)
  if (talk) return { ...it, ...talk, relayed: true }
  const out = readOutsideHead(it.text)
  if (out) return { ...it, ...out, relayed: true }
  if (!it.text.startsWith(`${RELAY_HEAD} `)) return it
  return { ...it, text: it.text.slice(RELAY_HEAD.length + 1), relayed: true }
}

/** 대화가 많아도 서버를 멈추지 않게, 10ms 넘게 일했으면 다른 요청에 차례를 넘긴다 */
function breather(): () => Promise<void> {
  let since = performance.now()
  return async () => {
    if (performance.now() - since < 10) return
    await new Promise<void>((r) => { setImmediate(r) })
    since = performance.now()
  }
}

/** 보관하며 압축해 둔 줄까지 (대화를 메모리에 다시 풀지 않고 읽는다). 읽지 못하면 없음 */
function itemsOf(dir: string, c: Stored): ChatItem[] | undefined {
  if (!c.packed) return c.items
  try {
    const items: unknown = JSON.parse(zlib.gunzipSync(fs.readFileSync(packFile(dir, c.id))).toString('utf8'))
    return Array.isArray(items) ? items.flatMap((x) => { const r = ChatItem.safeParse(x); return r.success ? [r.data] : [] }) : undefined
  } catch { return undefined }
}

/** 다른 컴퓨터가 올린 대화. 파일이 바뀌지 않았으면 읽어 둔 것을 쓴다 */
const cache = new Map<string, { mtime: number; chat: ForeignChat | null }>()
export function otherMachineChats(dir: string | undefined, machine = machineName()): ForeignChat[] {
  if (!dir) return []
  const root = path.join(dir, SHARE_ROOT)
  let names: string[] = []
  try { names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== machine).map((d) => d.name).sort() } catch { return [] }
  return names.flatMap((m) => chatsIn(path.join(root, m), m))
}

/** 한 컴퓨터가 올린 대화들. skip이 참인 id는 파일을 열지 않는다 */
function chatsIn(folder: string, machine: string, skip: (id: string) => boolean = () => false): ForeignChat[] {
  let files: string[] = []
  try { files = fs.readdirSync(folder).filter((f) => f.endsWith('.json') && !f.startsWith('_') && !skip(f.slice(0, -5))) } catch { return [] }
  const out: ForeignChat[] = []
  for (const f of files) {
    const file = path.join(folder, f)
    let mtime = 0
    try { mtime = fs.statSync(file).mtimeMs } catch { continue }
    const hit = cache.get(file)
    const chat = hit && hit.mtime === mtime ? hit.chat : readForeign(file, machine)
    cache.set(file, { mtime, chat })
    if (chat) out.push(chat)
  }
  return out
}

/** 올린 앞줄의 수 (writeChats가 한 줄에 하나씩 쓴다). 대화를 열 때마다 물으므로 파일이 바뀌지 않았으면 센 것을 쓴다. 없으면 0 */
const counted = new Map<string, { mtime: number; n: number }>()
function countOlder(file: string): number {
  try {
    const mtime = fs.statSync(file).mtimeMs, hit = counted.get(file)
    if (hit?.mtime === mtime) return hit.n
    const n = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).length
    counted.set(file, { mtime, n })
    return n
  } catch { return 0 }
}

function readForeign(file: string, machine: string): ForeignChat | null {
  let raw: unknown
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
  if (!raw || typeof raw !== 'object' || !('row' in raw) || !('items' in raw)) return null
  // 다른 판의 앱이 올린 칸은 버리고 아는 칸만 읽는다
  const row = ChatRow.strip().safeParse(raw.row)
  if (!row.success) return null
  const items = Array.isArray(raw.items) ? raw.items.flatMap((x) => { const r = ChatItem.safeParse(x); return r.success ? [relayedFromShare(r.data)] : [] }) : []
  // 이 컴퓨터에서는 돌지 않는다: 보관함에서 읽기만 (상태는 끝남으로, 잡은 파일 · 차례 표시 · 수정 검토로 가는 고친 파일 목록은 뺀다)
  const { live: _l, tasks: _t, compacting: _c, draft: _d, queue: _q, queueWhy: _qw, since: _s, wait: _w, waiting: _wt, fix: _f, byText: _bt, archiveLater: _al, ...rest } = row.data
  return { machine, row: { ...rest, state: 'idle', claims: [], changed: [], archived: true, machine }, items, archived: row.data.archived, ...('workBoard' in raw && raw.workBoard !== undefined && { workBoard: raw.workBoard }), ...('work' in raw && { work: raw.work }) }
}

/** 앞 대화를 이어 받는 첫 지시 머리 (줄이 길면 앞을 자른다) */
export function carryText(f: ForeignChat): string {
  // 앱이 보낸 말(보고 부탁 등)은 사용자 말이 아니다 (올릴 때 shareItems가 빼지만 옛 사본에도)
  const lines = f.items.flatMap((it) => it.kind === 'user' ? (it.auto || it.nudge ? [] : [`${speaker(it)}: ${it.text}`]) : it.kind === 'text' ? [`Agent: ${it.text}`] : it.kind === 'edit' ? [`(edited ${it.file} +${it.added} −${it.removed})`] : [])
  let body = lines.join('\n\n')
  if (body.length > CARRY_MAX) body = `…\n${body.slice(body.length - CARRY_MAX)}`
  return [
    `[This conversation continues one that ran on another computer (${f.machine}). You do not have its session; here is what was said. Files it read are not in your context: read them again if you need them.]`,
    body,
    ...workCarry(f.work, f.machine),
    '[End of the earlier conversation. The new message follows.]',
  ].join('\n\n')
}

/** 이름이 같은 옛 컴퓨터의 대화는 읽기만 한다: 말을 전하거나 보관을 청할 컴퓨터가 없다 */
const lostNote = (f: ForeignChat): string => t(`이 대화는 이름이 같은(${f.machine}) 옛 컴퓨터가 백업한 것이라 읽기만 합니다. 이어 가려면 사용자가 그 대화에서 「이 컴퓨터에서 이어 하기」를 누르도록 알리세요`, `This conversation was backed up by an earlier computer with the same name (${f.machine}) and is read-only. Tell the user to press "Continue on this computer" in it to carry on`)

function isAsk(x: unknown): x is ArchiveAsk {
  if (!x || typeof x !== 'object') return false
  const o = Object.fromEntries(Object.entries(x))
  return ['machine', 'id', 'title', 'reason', 'at'].every((k) => typeof o[k] === 'string') && (o.undo === undefined || typeof o.undo === 'boolean')
}

/** 다른 컴퓨터에서 이어 온 대화의 원래 대화 */
function fromOf(c: object): { machine: string; id: string } | undefined {
  if (!('from' in c) || !c.from || typeof c.from !== 'object' || !('machine' in c.from) || !('id' in c.from)) return undefined
  const { machine, id } = c.from
  return typeof machine === 'string' && typeof id === 'string' ? { machine, id } : undefined
}

/** 대화 목록 · 올리기 · 이어 하기 (FeedbackChats · CentralChats가 잇는다) */
export class SharedChats extends MockupChats {
  /** 다른 컴퓨터의 대화를 읽을 개인 저장소 사본 (routes/agentChats.ts가 정한다. 없으면 이 컴퓨터 것만) */
  shareDir?: string

  /** 개인 저장소에 올릴 파일: 대화 id → 내용 (예전 중앙과 다른 컴퓨터에서 이어 온 앞 줄도 함께, 이 컴퓨터 것으로) */
  async sharedFiles(seen?: (id: string, items: ChatItem[]) => void): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    const rest = breather()
    for (const c of [...this.chats.values()]) {
      await rest()
      const items = itemsOf(this.deps.dir, c)
      if (!items) continue // 압축해 둔 줄을 읽지 못했다: 빈 대화로 백업을 덮지 않는다
      seen?.(c.id, items)
      // 기다리는 카드(wait · waiting)는 올리지 않는다: 읽는 쪽이 버리는 칸이고, 새 값(시안 mockup)이 옛 버전에서 줄 전체를 못 읽게 한다 (11/30)
      const { wait: _w, waiting: _wt, isolated: _i, unboxed: _u, asked: _a, handedTo: _h, fix: _f, byText: _bt, archiveLater: _l, cloud: _c, comment: _m, originAsks: _o, openedBy: _by, ...row } = rowOf(c)
      // 작업 설명은 row · items 곁의 새 칸(workBoard)으로 올린다: 옛 버전은 row와 items만 읽어 이 칸을 그냥 지나친다 (명세 127 PR 2)
      // 목록의 원본(work)도 곁에 올린다: workBoard에는 맡긴 작업과 사용자가 정한 차례가 없어, 이어 가는 대화가 목록을 되살리지 못한다 (명세 186 PR 3)
      const workBoard = this.sharedWork(c), work = workBoard && noteOf(c)
      out[c.id] = JSON.stringify(masked({ row: { ...row, state: LIVE.has(row.state) ? 'idle' : row.state }, items: shareItems(items), ...(workBoard && { workBoard }), ...(work && { work }) }))
    }
    const asks = this.pendingAsks()
    if (asks.length) out[ARCHIVE_ASKS] = JSON.stringify(masked(asks))
    return out
  }

  /** 올릴 것 모두 (명세 186, chatBackup.ts): 줄인 대화, 긴 대화에서 잘린 앞줄(같은 규칙으로 줄이고 가린다), 사용자가 지운 대화 */
  async upload(): Promise<ChatUpload> {
    // 대화를 먼저 읽는다: 그사이 앞줄이 잘려 나가면 한 번 겹칠 뿐 빠지지 않는다
    const attached: Record<string, StoredFile[]> = {}
    const attach = (id: string, items: ChatItem[]) => {
      const got = [...new Set(fileRefs(items))].flatMap((ref) => this.deps.uploads?.toBackup(ref, id) ?? [])
      if (got.length) attached[id] = [...(attached[id] ?? []), ...got]
    }
    const files = await this.sharedFiles(attach)
    const older: Record<string, string> = {}
    const rest = breather()
    for (const c of [...this.chats.values()]) {
      if (c.olderFrom === undefined) continue
      let lines: ChatItem[]
      try { lines = await readOlder(olderFile(this.deps.dir, c.id)) } catch { continue } // 읽지 못하면 전에 올린 것을 둔다
      attach(c.id, lines)
      const body: string[] = []
      for (const it of shareItems(lines)) { await rest(); body.push(JSON.stringify({ n: body.length, it: masked(it) })) }
      if (body.length) older[c.id] = `${body.join('\n')}\n`
    }
    return { files, older, attached, gone: goneChats(this.deps.dir).filter((id) => !this.chats.has(id)) }
  }

  /** 올릴 작업 설명: 이 컴퓨터의 글 · 상태 · 파일로 지금 계산한 것. 맡긴 작업은 맡은 대화의 상태를 함께 올리지 않으므로 끝난 것만 */
  private sharedWork(c: Stored): WorkBoard | undefined { return c.work === undefined ? undefined : boardWork(c, { dir: this.cwdOf(c), share: true }) }

  /** 이 컴퓨터가 보낸 보관 요청 가운데 아직 적용되지 않은 것 (적용됐거나 · 요청 뒤에 다시 쓰였거나 · 대화가 없어진 것은 버린다) */
  private pendingAsks(): ArchiveAsk[] {
    const file = path.join(this.deps.dir, ASKS_FILE)
    let all: ArchiveAsk[] = []
    try { all = fs.readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { const x: unknown = JSON.parse(l); return isAsk(x) ? [x] : [] } catch { return [] } }) } catch { return [] }
    const foreign = new Map(otherMachineChats(this.shareDir).map((f) => [`${f.machine}/${f.row.id}`, f]))
    const keep = all.filter((a) => { const f = foreign.get(`${a.machine}/${a.id}`); return !!f && f.archived === !!a.undo && f.row.updated <= a.at })
    if (keep.length !== all.length) fs.writeFileSync(file, keep.map((a) => JSON.stringify(a)).join('\n'))
    return keep
  }

  /**
   * 하위 대화가 아닌 대화를 보관한다 (중앙의 chat_archive), undo면 보관함에서 꺼낸다 (chat_unarchive). 이 컴퓨터의 대화는 바로, 다른 컴퓨터의 대화는 요청으로.
   * 일하는 중 · 이미 그 상태인 대화는 거절한다. 지우지 않는다(지우기는 사용자만)
   */
  archiveOrAsk(id: string, reason: string, undo = false): CentralArchived {
    const c = this.chats.get(id)
    if (c?.rid === CENTRAL_RID) throw new WorkbenchError(400, t('중앙 대화는 이렇게 보관하거나 꺼내지 않습니다', 'The central conversation is not archived or restored this way'))
    const out = c ? this.archiveHere(c, undo) : this.askArchive(id, reason, undo)
    const central = [...this.chats.values()].filter((x) => x.rid === CENTRAL_RID && !x.archived).sort((a, b) => b.updated.localeCompare(a.updated))[0]
    const where = out.machine ? t(` (${out.machine}, 다음 맞추기 때)`, ` (${out.machine}, at its next sync)`) : ''
    const [ko, en] = undo ? ['복구', 'restored'] : ['보관', 'archived']
    central?.items.push({ kind: 'text', at: new Date().toISOString(), text: t(`자동: ${ko} · ${out.title}${where} · ${reason.trim()}`, `Automatic: ${en} · ${out.title}${where} · ${reason.trim()}`) })
    if (central) this.touch(central)
    return out
  }

  private archiveHere(c: Stored, undo: boolean): CentralArchived {
    if (!undo && c.archived) throw new WorkbenchError(409, t('이미 보관함에 있습니다', 'Already archived'))
    if (undo && !c.archived) throw new WorkbenchError(409, t('보관함에 없습니다', 'Not archived'))
    if (LIVE.has(c.state)) throw new WorkbenchError(409, t('일하는 중이라 보관하지 않습니다. 끝나기를 기다리세요', 'Still working; wait until it finishes before archiving'))
    if (!undo && (agentAsks(c.items, c.prWait) || toldAsks(c))) throw new WorkbenchError(409, t('에이전트가 사용자에게 묻고 답을 기다리는 대화라 보관하지 않습니다', 'The agent asked the user and waits for an answer; not archived'))
    this.archive(c.id, !undo)
    return { id: c.id, title: c.title }
  }

  private askArchive(id: string, reason: string, undo: boolean): CentralArchived {
    const f = this.foreign(id)
    if (!f) throw new WorkbenchError(404, t('그런 대화가 없습니다', 'No such conversation'))
    if (f.machine === machineName()) throw new WorkbenchError(409, lostNote(f)) // 청을 받을 컴퓨터가 없다
    if (!undo && f.archived) throw new WorkbenchError(409, t(`${f.machine}에서 이미 보관했습니다`, `Already archived on ${f.machine}`))
    if (undo && !f.archived) throw new WorkbenchError(409, t(`${f.machine}에서 보관함에 있지 않습니다`, `Not archived on ${f.machine}`))
    if (!undo && f.row.asks) throw new WorkbenchError(409, t('에이전트가 사용자에게 묻고 답을 기다리는 대화라 보관하지 않습니다', 'The agent asked the user and waits for an answer; not archived'))
    if (this.pendingAsks().some((x) => x.id === id)) throw new WorkbenchError(409, t(`이미 ${f.machine}에 청했습니다. 다음 맞추기를 기다리세요`, `Already asked of ${f.machine}; wait for its next sync`))
    const ask: ArchiveAsk = { machine: f.machine, id, title: f.row.title, reason: reason.trim().slice(0, 300), at: new Date().toISOString(), ...(undo && { undo: true }) }
    fs.appendFileSync(path.join(this.deps.dir, ASKS_FILE), `\n${JSON.stringify(ask)}`)
    return { id, title: f.row.title, machine: f.machine }
  }

  /**
   * 맞추기 뒤: 다른 컴퓨터가 이 컴퓨터 앞으로 올린 보관 · 꺼내기 요청을 적용한다 (routes/backup.ts).
   * 그 대화가 일하는 중이거나 · 요청 뒤에 다시 쓰였거나(이 컴퓨터에서 다시 열어 이어 함) · 이미 그 상태면 두지 않는다. 바꾼 대화 id를 돌려준다
   */
  applyArchiveAsks(machine = machineName()): string[] {
    if (!this.shareDir) return []
    const root = path.join(this.shareDir, SHARE_ROOT)
    let dirs: string[] = []
    try { dirs = fs.readdirSync(root).filter((d) => d !== machine) } catch { return [] }
    const done: string[] = []
    for (const d of dirs) {
      let asks: unknown
      try { asks = JSON.parse(fs.readFileSync(path.join(root, d, `${ARCHIVE_ASKS}.json`), 'utf8')) } catch { continue }
      for (const a of Array.isArray(asks) ? asks.filter(isAsk) : []) {
        const c = this.chats.get(a.id)
        if (a.machine !== machine || !c || c.archived === !a.undo || LIVE.has(c.state) || c.updated > a.at) continue
        const text = a.undo ? t(`자동: ${d}의 중앙이 보관함에서 꺼냈습니다 · ${a.reason}`, `Automatic: restored from the archive by the central conversation on ${d} · ${a.reason}`) : t(`자동: ${d}의 중앙이 보관함에 넣었습니다 · ${a.reason}`, `Automatic: archived by the central conversation on ${d} · ${a.reason}`)
        // 꺼낼 때는 먼저 꺼낸다(압축한 줄을 푼다): 빈 줄 목록에 적으면 풀 때 이 줄이 덮여 사라진다
        if (a.undo) this.archive(a.id, false)
        this.must(a.id).items.push({ kind: 'text', at: new Date().toISOString(), text })
        if (a.undo) this.touch(c)
        else this.archive(a.id, true)
        done.push(a.id)
      }
    }
    return done
  }

  /** 이 컴퓨터의 대화와 다른 컴퓨터의 대화 (화면의 목록) */
  listAll(rid?: string, also = false): ChatRow[] {
    return [...this.list(rid, also), ...this.elsewhere().filter((f) => inList(f.row, rid, also)).map((f) => f.row)]
  }

  /**
   * 이 컴퓨터의 이름으로 백업했는데 이 컴퓨터에는 없는 대화 (명세 186 PR 2): 이름이 같은 옛 컴퓨터가 돌린 것이거나, 이 컴퓨터가 대화 파일을 잃은 것이다.
   * 사용자가 지운 대화는 뺀다 (다음 맞추기가 _deleted/로 옮길 때까지 백업 폴더에 남아 있다)
   */
  private sameName(): ForeignChat[] {
    if (!this.shareDir) return []
    const gone = new Set(goneChats(this.deps.dir)), me = machineName()
    return chatsIn(path.join(this.shareDir, SHARE_ROOT, me), me, (id) => this.chats.has(id) || gone.has(id))
  }
  /**
   * 위 대화의 id: 서버를 쓰는 컴퓨터가 목록을 합칠 때 (routes/chatPlace.ts). 옛 이름의 폴더에 더 늦은 것이 있는 대화도 넣는다:
   * 어느 폴더의 것을 보일지는 서버가 이미 하나로 골랐고, 이 컴퓨터의 사본이 서버보다 늦으면 고른 것이 달라 목록에서 빠질 수 있다
   */
  lostIds(): ReadonlySet<string> { return new Set(this.sameName().map((f) => f.row.id)) }

  /**
   * 이 컴퓨터에 없는 대화 모두: 다른 컴퓨터의 것과 sameName(). 컴퓨터의 이름을 바꾸면 같은 대화가 옛 이름과 새 이름의 폴더에 다 있다:
   * 늦게 쓴 것 하나만 둔다. 사용자가 지운 대화는 옛 이름의 폴더에 남아 있어도 뺀다
   */
  protected elsewhere(): ForeignChat[] {
    const gone = new Set(goneChats(this.deps.dir)), one = new Map<string, ForeignChat>()
    for (const f of [...otherMachineChats(this.shareDir), ...this.sameName()]) {
      const id = f.row.id, had = one.get(id)
      if (!this.chats.has(id) && !gone.has(id) && (!had || f.row.updated > had.row.updated)) one.set(id, f)
    }
    return [...one.values()]
  }
  /** 이 컴퓨터에 없는 대화의 앞줄 파일 (chatBackup.ts) */
  private olderOf(f: ForeignChat): string { return olderFile(path.join(this.shareDir!, SHARE_ROOT, f.machine), f.row.id) }

  /** 그 대화에 붙인 그림과 파일의 폴더 (chatBackup.ts) */
  private filesOf(f: ForeignChat): string { return path.join(this.shareDir!, SHARE_ROOT, f.machine, `${f.row.id}${FILES_EXT}`) }
  /** 대화에서 볼 그림 (chatUploads.ts crop): 이 컴퓨터에 없는 대화는 백업에 올린 것. 없으면 undefined */
  shownFile(ref: string, id?: string): string | undefined {
    const here = this.deps.uploads?.crop(ref, id)
    if (here || !id || !isShown(ref)) return here
    const f = this.foreign(id)
    if (!f) return undefined
    const dir = this.filesOf(f)
    try { return assertRealInside(dir, path.join(dir, ref.slice('upload:'.length)), 'No picture') } catch { return undefined }
  }

  /** 글에서 찾기 (agentChatFind.ts): 보관함까지, here가 아니면 다른 컴퓨터의 대화까지. 최근에 쓴 대화부터 */
  findSaid(q: string, { here = false, stopped }: { here?: boolean; stopped?: () => boolean } = {}): Promise<ChatHit[]> {
    const mine = [...this.chats.values()].map((c) => ({ id: c.id, updated: c.updated, items: c.items, ...(c.packed && { packed: packFile(this.deps.dir, c.id) }), ...(c.olderFrom !== undefined && { older: olderFile(this.deps.dir, c.id) }) }))
    const others = here ? [] : this.elsewhere().map((f) => ({ id: f.row.id, updated: f.row.updated, items: f.items, older: this.olderOf(f) }))
    return findChats(q, [...mine, ...others].sort((a, b) => b.updated.localeCompare(a.updated)), stopped)
  }

  /** 긴 대화에서 잘려 따로 저장한 앞줄 (agentChatOlder.ts). 이 컴퓨터에 없는 대화는 백업에 올린 것 */
  async olderItems(id: string): Promise<ChatItem[]> {
    if (this.chats.has(id)) return readOlder(olderFile(this.deps.dir, id))
    const f = this.foreign(id)
    if (!f) throw new WorkbenchError(404, t(`대화가 없음: ${id}`, `No such conversation: ${id}`))
    return (await readOlder(this.olderOf(f))).map(relayedFromShare)
  }

  protected foreign(id: string): ForeignChat | undefined {
    return this.elsewhere().find((f) => f.row.id === id)
  }

  /** 중앙이 다루는(보내기 · 답하기 · 닫기) 대화: chat_read로 읽히는 다른 컴퓨터의 대화면 「없음」이 아니라 그 까닭을 답한다 (12/30 피드백) */
  protected mustHere(id: string): Stored {
    const f = this.chats.has(id) ? undefined : this.foreign(id)
    if (f?.machine === machineName()) throw new WorkbenchError(409, lostNote(f))
    if (f) throw new WorkbenchError(409, t(`다른 컴퓨터(${f.machine})의 대화라 여기서는 읽기만 합니다. 전할 말은 사용자가 그 컴퓨터에서 하도록 알리세요`, `This conversation is on another computer (${f.machine}) and is read-only here. Tell the user to say it on that computer`))
    return this.must(id)
  }

  /** 대화 하나: 이 컴퓨터에 없으면 다른 컴퓨터의 것 (읽기만) */
  getAny(id: string): Chat {
    if (this.chats.has(id)) return this.get(id)
    const f = this.foreign(id)
    if (!f) return this.get(id) // 404
    const older = countOlder(this.olderOf(f))
    return { ...f.row, items: f.items, always: [], todos: [], ...(older && { trimmed: older, older }) }
  }

  /** 「이 맥에서 이어 하기」: 같은 프로젝트 · 범위 · 설정의 새 대화 (앞 줄을 옮기고, 첫 지시에 앞 대화를 붙인다). 이미 이어 왔으면 그 대화 */
  continueHere(id: string): Chat {
    const f = this.foreign(id)
    if (!f) throw new WorkbenchError(404, t('다른 컴퓨터의 대화가 아닙니다', 'Not a conversation from another computer'))
    const done = [...this.chats.values()].find((c) => fromOf(c)?.id === id)
    if (done) return this.get(done.id)
    const r = f.row
    // 중앙은 컴퓨터에 하나다 (11/26): 다른 컴퓨터의 옛 중앙 대화를 이어 오면 중앙이 둘이 되고, 방금 이어 온 쪽이 중앙 자리를 차지했다
    if (r.rid === CENTRAL_RID && [...this.chats.values()].some((c) => c.rid === CENTRAL_RID && !c.archived)) throw new WorkbenchError(409, t('이 컴퓨터에는 중앙 대화가 이미 있어 이어 오지 않습니다 (중앙은 컴퓨터에 하나). 이 대화는 읽기만 하고, 이어 갈 내용은 이 컴퓨터의 중앙에 말해 주세요', 'This computer already has a central conversation, so this one is not continued here (one central per computer). Read it here and tell this computer\'s central what to carry on'))
    if (r.scope.kind === 'app' && !this.app) throw new WorkbenchError(404, t('이 컴퓨터에는 앱 저장소가 없어 앱 고치기 대화를 이어 갈 수 없습니다', 'No app repository on this computer, so app conversations cannot continue here'))
    if (r.scope.kind !== 'app') {
      try { this.deps.project(r.rid) } catch { throw new WorkbenchError(404, t('이 컴퓨터에 그 프로젝트가 없습니다. 프로젝트를 받은 뒤 이어 가세요', 'That project is not on this computer. Get the project first, then continue')) }
    }
    const at = new Date().toISOString(), work = carriedNote(f.work, at)
    const c: Stored & { from: { machine: string; id: string }; carry: string } = {
      id: this.newChatId(new Date(at)),
      rid: r.rid, title: r.title, agent: r.agent, scope: r.scope, write: r.write, state: 'idle', mode: r.mode, model: r.model, effort: r.effort,
      claims: [], changed: [], todos: [], created: at, updated: at,
      items: [...f.items, { kind: 'user', at, auto: true, text: t(`${f.machine}에서 이어 왔습니다 · 다음 지시에 앞 대화를 붙여 넘깁니다`, `Continued from ${f.machine} · the earlier conversation goes with your next message`) }],
      ...(r.record && { record: { ...r.record } }), ...(work && { work }),
      from: { machine: f.machine, id }, carry: carryText(f),
    }
    this.deps.uploads?.bring(c.id, this.filesOf(f)) // 옮긴 앞 줄의 그림이 새 대화에서도 보이게
    this.chats.set(c.id, c)
    this.touch(c)
    return this.get(c.id)
  }
}
