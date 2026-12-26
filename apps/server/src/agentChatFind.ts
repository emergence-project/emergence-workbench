/**
 * 지난 대화의 글에서 찾기 (12/26 사용자 승인 「대화 목록의 찾기가 제목뿐 아니라 대화 내용과 보관함까지」).
 * 찾는 글은 화면에 보이는 말뿐이다: 사용자의 말 · 에이전트의 답 · 방 사람의 답. 도구 줄 · 생각 · 앱이 보낸 말은 보지 않는다.
 * 긴 대화가 많아도 서버가 멈추지 않게: 파일은 비동기로 읽고 풀고, 대화 사이마다 다른 요청에 차례를 넘기고, 화면이 그만두면 멈춘다.
 * 결과는 사용자의 화면에만 준다 (routes/agentChatPast.ts): 에이전트가 다른 대화의 글을 이 길로 읽지 않는다.
 */
import fs from 'node:fs/promises'
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import type { ChatHit, ChatItem } from '@rw/core/contract/agentChats'
import { readOlder } from './agentChatOlder.js'

const gunzip = promisify(zlib.gunzip)
/** 찾은 줄에 보이는 앞뒤 글자 수 */
const BEFORE = 30, AFTER = 90

/** 찾을 대화 하나. 줄이 메모리에 있거나(items), 보관하며 압축한 파일에 있다(packed). older = 긴 대화에서 잘린 앞줄의 파일 */
export interface FindIn { id: string; items: readonly ChatItem[]; packed?: string; older?: string }

/** 그 줄에서 사람이 읽는 말 (없으면 빈 글) */
export function said(it: ChatItem): string {
  if (it.kind === 'user') return it.auto ? '' : it.text
  if (it.kind === 'text') return it.sub ? '' : it.text
  return it.kind === 'member' ? it.text ?? '' : ''
}

/** 찾은 말의 앞뒤를 한 줄로. 자른 쪽에 …을 단다 */
export function snippet(text: string, at: number, length: number): string {
  const from = Math.max(0, at - BEFORE), to = Math.min(text.length, at + length + AFTER)
  return `${from > 0 ? '… ' : ''}${text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < text.length ? ' …' : ''}`
}

/** 가장 나중에 한 말부터 찾는다 */
export function findLine(items: readonly ChatItem[], needle: string): string | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const text = said(items[i]!), at = text ? text.toLowerCase().indexOf(needle) : -1
    if (at >= 0) return snippet(text, at, needle.length)
  }
  return undefined
}

/** 압축해 둔 줄. 깨졌거나 그 사이 지웠으면 빈 목록 (찾기만 하므로 모양은 kind와 text만 본다) */
async function packedItems(file: string): Promise<ChatItem[]> {
  try {
    const v: unknown = JSON.parse((await gunzip(await fs.readFile(file))).toString('utf8'))
    return Array.isArray(v) ? v.filter(readable) : []
  } catch { return [] }
}
const readable = (x: unknown): x is ChatItem => !!x && typeof x === 'object' && 'kind' in x && (!('text' in x) || typeof x.text === 'string') && (x.kind !== 'user' && x.kind !== 'text' || 'text' in x)

export async function findChats(q: string, chats: readonly FindIn[], stopped: () => boolean = () => false): Promise<ChatHit[]> {
  const needle = q.trim().toLowerCase(), hits: ChatHit[] = []
  if (!needle) return hits
  for (const c of chats) {
    await new Promise<void>((r) => { setImmediate(r) })
    if (stopped()) break
    const text = findLine(c.packed ? await packedItems(c.packed) : c.items, needle) ?? (c.older && findLine(await readOlder(c.older).catch(() => []), needle))
    if (text) hits.push({ id: c.id, text })
  }
  return hits
}
