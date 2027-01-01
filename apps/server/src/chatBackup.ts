/**
 * 대화 백업 (명세 186): 개인 저장소의 _chats/<컴퓨터>/에 무엇을 어떻게 두는가. 무엇을 올릴지는 agentShare.ts가 만들고, 맞추기는 backup.ts가 한다.
 *
 * - <id>.json: 줄인 대화 (agentShare.ts sharedFiles). <id>.older.jsonl: 긴 대화에서 잘린 앞줄 (agentChatOlder.ts와 같은 꼴, 옛 버전의 앱은 읽지 않고 지나친다).
 * - 이 컴퓨터에 없다는 것만으로 지우지 않는다: 새 컴퓨터의 이름이 옛 컴퓨터와 같거나 대화 파일을 읽지 못하면, 빈 목록이 백업을 덮었다.
 *   사용자가 지운 대화(noteGone)만 _deleted/로 옮긴다. 목록(otherMachineChats)은 그 폴더를 읽지 않는다.
 * - 저장소에는 글을 그대로 두지 않고 열쇠 · 토큰 · 달력 주소를 가려서 둔다 (maskKeys). 정해진 꼴만 알아본다. 이 컴퓨터의 원본은 바꾸지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { ChatItem } from '@rw/core/contract/agentChats'
import { OLDER_EXT } from './agentChatOlder.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { maskKeys } from './mcpCentralRead.js'
import { BIG_FILE } from './personalRepo.js'

export const DELETED_DIR = '_deleted'
/** 사용자가 지운 대화의 id를 한 줄에 하나씩 적는 파일 (대화 폴더 안. .json으로 끝나지 않아 대화로 읽히지 않는다) */
const GONE_FILE = 'deleted-chats.txt'
const NAME = /^[\w-]+$/

/** 안에 든 글을 모두 가린 사본 */
export function masked(v: unknown): unknown {
  if (typeof v === 'string') return maskKeys(v)
  if (Array.isArray(v)) return v.map(masked)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, masked(x)]))
  return v
}

/** 물음 · 계획 · 시안 카드에 한 답을 글로. 답하지 않은 카드와 명령의 허락 카드는 없음 */
export function answerText(it: Extract<ChatItem, { kind: 'ask' }>): string | undefined {
  if (!it.answer || it.expired) return undefined
  const ok = it.answer !== 'deny'
  const said = (what: string) => [what, it.note].filter(Boolean).join(' · ')
  const verdict = ok ? t('진행', 'Go ahead') : t('진행하지 않음', 'Not approved')
  if (it.questions) {
    const rows = it.questions.map((q) => `${q.question} → ${it.picked?.[q.question] ?? t('답하지 않음', 'Not answered')}`)
    return [t('[물음에 한 답]', '[Answers to questions]'), ...rows, ...(it.note ? [it.note] : [])].join('\n')
  }
  if (it.plan !== undefined) return [t('[계획에 한 답]', '[Answer to a plan]'), it.plan, `→ ${said(verdict)}`].join('\n')
  if (it.mockup) {
    const pick = ok && it.choice !== undefined ? it.mockup.options[it.choice] : undefined
    return [t('[시안에 한 답]', '[Answer to a mockup]'), `${it.mockup.q ?? it.mockup.files.join(', ')} → ${said(pick ?? verdict)}`].join('\n')
  }
  return undefined
}

/** 사용자가 대화를 지웠다: 다음 맞추기가 백업의 것을 _deleted/로 옮긴다. 적지 못해도 지우기는 그대로 한다 (백업에 남을 뿐이다) */
export function noteGone(dir: string, id: string): void {
  try { fs.appendFileSync(path.join(dir, GONE_FILE), `${id}\n`) } catch (e) { console.warn(`[chat] ${id}: could not note the deletion for the backup: ${e instanceof Error ? e.message : String(e)}`) }
}
export function goneChats(dir: string): string[] {
  try { return [...new Set(fs.readFileSync(path.join(dir, GONE_FILE), 'utf8').split('\n').filter((l) => NAME.test(l)))] } catch { return [] }
}

export interface ChatUpload {
  /** 대화 id → 내용 (_로 시작하면 컴퓨터끼리 보내는 쪽지) */
  files: Record<string, string>
  /** 대화 id → 잘린 앞줄 */
  older?: Record<string, string>
  /** 사용자가 지운 대화 */
  gone?: string[]
}
export interface ChatsStored { count: number; bytes: number; /** 너무 커서 올리지 않은 대화의 id */ skipped: string[] }

/** 이 폴더가 링크나 파일로 바뀌어 있으면 걷어 내고 폴더로 만든다: 저장소가 사본 바깥을 가리키게 두지 않는다 */
function realDir(dir: string): void {
  const st = fs.lstatSync(dir, { throwIfNoEntry: false })
  if (st && !st.isDirectory()) fs.rmSync(dir)
  fs.mkdirSync(dir, { recursive: true })
}

/** 개인 저장소 사본(dir)의 _chats/<컴퓨터>/를 이번에 올릴 것으로 맞추고, 거기 든 대화의 수와 크기를 센다 */
export function writeChats(dir: string, machine: string, up: ChatUpload, max = BIG_FILE): ChatsStored {
  const to = path.join(dir, '_chats', machine)
  realDir(path.dirname(to)); realDir(to)
  const has = (id: string) => Object.hasOwn(up.files, id)
  // 쪽지는 지금 것만 둔다
  for (const f of fs.readdirSync(to)) if (/^_[\w-]+\.json$/.test(f) && !has(f.slice(0, -5))) fs.rmSync(path.join(to, f), { recursive: true })
  for (const id of up.gone ?? []) {
    if (!NAME.test(id) || has(id)) continue
    for (const f of [`${id}.json`, `${id}${OLDER_EXT}`]) {
      if (!fs.existsSync(path.join(to, f))) continue
      realDir(path.join(to, DELETED_DIR))
      fs.renameSync(path.join(to, f), path.join(to, DELETED_DIR, f))
    }
  }
  const skipped = new Set<string>()
  const put = (id: string, ext: string, body: string) => {
    if (!NAME.test(id)) return
    // 큰 파일 하나가 있으면 GitHub가 올리기 전체를 거절한다. 전에 올린 것은 그대로 둔다
    if (Buffer.byteLength(body) > max) skipped.add(id)
    else writeAtomic(path.join(to, `${id}${ext}`), body)
  }
  for (const [id, body] of Object.entries(up.files)) put(id, '.json', body)
  for (const [id, body] of Object.entries(up.older ?? {})) put(id, OLDER_EXT, body)
  const kept = fs.readdirSync(to, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('_') && !e.name.startsWith('.'))
  return {
    count: kept.filter((e) => e.name.endsWith('.json')).length,
    bytes: kept.reduce((n, e) => n + fs.statSync(path.join(to, e.name)).size, 0),
    skipped: [...skipped],
  }
}
