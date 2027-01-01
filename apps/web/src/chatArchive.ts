// 대화 목록을 나눠 받는다 (12/31): 보관하지 않은 대화는 바뀔 때마다, 보관한 대화는 지문(ChatList.archive)이 바뀐 때에만 (서버 agentChatsList.ts).
// 보관한 대화도 기록 · 작업 · 피드백 · 링크의 화면이 찾으므로 합친 목록을 준다. 받는 쪽은 나눠 받은 것을 모른다
import { inList } from '@rw/core'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'

/** partial = 보관한 대화를 아직 받지 못했다: 목록에 없는 대화를 「없음」이라고 말하지 않는다 */
export type ChatListed = ChatList & { partial?: true }
export const isPartial = (data: unknown): boolean => !!data && typeof data === 'object' && 'partial' in data && data.partial === true
type Fetch = (q: { rid?: string | undefined; also?: boolean; part: 'live' | 'archive' }) => Promise<ChatList>

/** 받지 못했을 때 다시 해 보기까지 */
const RETRY_MS = 10_000

export function chatLists(fetchPart: Fetch, retryMs = RETRY_MS) {
  let have: { stamp: string; rows: ChatRow[] } | null = null
  let coming: { stamp: string; done: Promise<boolean> } | null = null
  const watchers = new Set<() => void>()
  const tell = () => { for (const f of watchers) f() }

  const load = (stamp: string): Promise<boolean> => {
    if (coming?.stamp === stamp) return coming.done
    const mine = { stamp, done: Promise.resolve(false) }
    coming = mine
    mine.done = fetchPart({ part: 'archive' }).then((r) => {
      // 그 사이 더 새 지문으로 받기 시작했으면 그것이 이긴다
      if (coming === mine) have = { stamp, rows: r.chats }
      return true
    }, () => false).finally(() => { if (coming === mine) coming = null })
    return mine.done
  }

  return {
    /** 나눠 받은 목록이 온전해졌거나 다시 받아 볼 때 */
    watch: (f: () => void): (() => void) => { watchers.add(f); return () => { watchers.delete(f) } },
    async list(rid?: string, also = false): Promise<ChatListed> {
      const got = await fetchPart({ rid, also, part: 'live' })
      // 서버로 정한 컴퓨터가 앞 버전이면 나누지 않고 모두 온다
      if (got.archive === undefined) return got
      if (have?.stamp !== got.archive) {
        const first = !have, done = load(got.archive)
        // 처음에는 기다리지 않고 지금 쓰는 대화부터 보인다. 그 뒤에는 옛 목록이 보이는 동안 기다려, 막 보관한 대화가 잠깐 사라지지 않게 한다
        if (first) { void done.then((ok) => { if (ok) tell(); else setTimeout(tell, retryMs) }); return { ...got, partial: true } }
        await done
      }
      const live = new Set(got.chats.map((c) => c.id))
      return { ...got, chats: [...got.chats, ...(have?.rows ?? []).filter((c) => !live.has(c.id) && inList(c, rid, also))].sort((a, b) => Number(!!a.machine) - Number(!!b.machine) || b.updated.localeCompare(a.updated)) }
    },
  }
}
