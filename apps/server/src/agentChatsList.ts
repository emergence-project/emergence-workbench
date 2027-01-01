/**
 * 대화 목록을 둘로 나눠 보내기 (12/31): 다른 컴퓨터로 가는 느린 길에서, 대화가 바뀔 때마다 보관한 대화까지 모두 다시 보내지 않게.
 * part=live는 보관하지 않은 대화와 보관한 대화 전체의 지문(archive), part=archive는 보관한 대화 전체다. 화면은 지문이 바뀐 때에만 보관한 대화를 다시 받는다
 * (apps/web/src/chatArchive.ts). part가 없으면 예전처럼 모두 보낸다: 에이전트 도구와 앞 버전의 앱
 */
import { createHash } from 'node:crypto'
import { inList } from '@rw/core'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'

export { inList }

export interface ListAsk { rid?: string | undefined; also?: boolean; part?: 'live' | 'archive' | undefined }
/** 주소의 물음을 읽는다. 모르는 part는 없는 것으로 본다 */
export const listAsk = (q: { rid?: string | undefined; also?: string | undefined; part?: string | undefined }): ListAsk =>
  ({ rid: q.rid || undefined, also: q.also === '1', part: q.part === 'live' || q.part === 'archive' ? q.part : undefined })

/** 보관한 대화의 지문. 줄의 어느 칸이든 바뀌면 달라진다. seed = 서버가 준 지문 (이 컴퓨터의 것과 합칠 때) */
export const archiveStamp = (rows: readonly ChatRow[], seed = ''): string =>
  createHash('sha1').update(JSON.stringify([seed, rows.filter((c) => c.archived)])).digest('base64url')

/** all = 모든 프로젝트의 대화 */
export function listPart(all: ChatRow[], { rid, also, part }: ListAsk): Pick<ChatList, 'chats' | 'archive'> {
  if (part === 'archive') return { chats: all.filter((c) => c.archived) }
  const chats = all.filter((c) => inList(c, rid, also))
  return part ? { chats: chats.filter((c) => !c.archived), archive: archiveStamp(all) } : { chats }
}
