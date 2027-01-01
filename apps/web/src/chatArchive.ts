// 대화 목록을 나눠 받는다 (12/31): 보관하지 않은 대화는 바뀔 때마다, 보관한 대화는 지문(ChatList.archive)이 바뀐 때에만 (서버 agentChatsList.ts).
// 보관한 대화도 기록 · 작업 · 피드백 · 링크의 화면이 찾으므로 합친 목록을 준다. 받는 쪽은 나눠 받은 것을 모른다
import { inList } from '@rw/core'
import type { QueryClient } from '@tanstack/react-query'
import type { ChatList, ChatRow } from '@rw/core/contract/agentChats'

/**
 * partial = 지금의 보관한 대화를 아직 받지 못했다: 목록에 없는 대화를 「없음」이라고 말하지 않는다.
 * failed = 그 까닭이 받기 실패일 때의 말. 앱이 스스로 다시 받고, 받으면 둘 다 없어진다
 */
export type ChatListed = ChatList & { partial?: true; failed?: string }
export const isPartial = (data: unknown): boolean => !!data && typeof data === 'object' && 'partial' in data && data.partial === true
type Fetch = (q: { rid?: string | undefined; also?: boolean; part: 'live' | 'archive' }) => Promise<ChatList>
/** why가 없으면 온전하지 않은 목록을 다시 부를 때(다 받았거나 다시 받아 볼 때), 있으면 보관한 대화를 받지 못한 까닭 */
type Watcher = (why?: string) => void

/** 받지 못했을 때 다시 해 보기까지 */
const RETRY_MS = 10_000

export function chatLists(fetchPart: Fetch, retryMs = RETRY_MS) {
  /** n = 받기의 차례. 늦게 온 옛것이 새것을 덮지 않게 */
  let have: { n: number; stamp: string; rows: ChatRow[] } | null = null
  let coming: { n: number; stamp: string; done: Promise<boolean> } | null = null
  let count = 0
  let failed: string | null = null
  /** 마지막에 온전하지 않은 채로 준 목록들 (rid · also) */
  const owed = new Set<string>()
  // 알림과 재시도는 부른 목록의 수와 상관없이 하나씩만 둔다: tell()이 온전하지 않은 목록을 모두 다시 부르므로, 부를 때마다 하나씩 달면 요청이 회차마다 몇 배가 된다
  let telling: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  const watchers = new Set<Watcher>()
  const tell = (why?: string) => { for (const f of watchers) f(why) }
  /** 방금 준 목록이 화면의 자료가 된 뒤에 알린다 (바로 알리면 그 목록이 빠진다) */
  const tellSoon = () => { telling ??= setTimeout(() => { telling = undefined; tell() }, 0) }
  const retryLater = () => { retry ??= setTimeout(() => { retry = undefined; tell() }, retryMs) }

  /** 보관한 대화를 받는다. 답 = 이때의 것이나 더 새것을 가졌는가 */
  const load = (stamp: string): Promise<boolean> => {
    if (coming?.stamp === stamp) return coming.done
    const n = ++count
    const done = fetchPart({ part: 'archive' }).then((r) => {
      if (!have || have.n < n) have = { n, stamp, rows: r.chats }
      failed = null
      clearTimeout(retry); retry = undefined
      if (owed.size) tellSoon()
    }, (e: unknown) => {
      // 그 사이 더 새 지문으로 받기 시작했으면 그것이 알린다
      if (coming?.n !== n) return
      const why = e instanceof Error ? e.message : String(e)
      // 「읽는 중」을 바로 오류로 바꾼다. 목록을 다시 부르지 않는다: 느린 길에서는 그 답을 기다리는 동안 까닭이 보이지 않는다
      if (failed !== why && owed.size) setTimeout(() => { if (failed === why) tell(why) }, 0)
      failed = why
      retryLater()
    }).then(() => { if (coming?.n === n) coming = null; return !!have && have.n >= n })
    coming = { n, stamp, done }
    return done
  }

  return {
    watch: (f: Watcher): (() => void) => { watchers.add(f); return () => { watchers.delete(f) } },
    async list(rid?: string, also = false): Promise<ChatListed> {
      const key = JSON.stringify([rid, also])
      let got: ChatList
      // 온전하지 않은 목록을 보이는 중에 이것마저 받지 못하면, 다시 부를 것이 없어 그대로 머문다
      try { got = await fetchPart({ rid, also, part: 'live' }) } catch (e) { if (owed.has(key)) retryLater(); throw e }
      // 서버로 정한 컴퓨터가 앞 버전이면 나누지 않고 모두 온다
      if (got.archive === undefined) { owed.delete(key); return got }
      let whole = have?.stamp === got.archive
      // 다시 받기를 기다리는 동안에는 대화가 바뀌어 목록을 불러도 보관한 대화를 또 묻지 않는다
      if (!whole && !retry) {
        const first = !have, done = load(got.archive)
        // 처음에는 기다리지 않고 지금 쓰는 대화부터 보인다. 그 뒤에는 옛 목록이 보이는 동안 기다려, 막 보관한 대화가 잠깐 사라지지 않게 한다
        if (!first) whole = await done
      }
      if (whole) owed.delete(key)
      else owed.add(key)
      const live = new Set(got.chats.map((c) => c.id))
      const chats = [...got.chats, ...(have?.rows ?? []).filter((c) => !live.has(c.id) && inList(c, rid, also))].sort((a, b) => Number(!!a.machine) - Number(!!b.machine) || b.updated.localeCompare(a.updated))
      return { ...got, chats, ...(!whole && { partial: true as const, ...(failed !== null && { failed }) }) }
    },
  }
}

/** 보관한 대화가 뒤따라 오거나 다시 받을 때가 되면 온전하지 않은 목록만 다시 부르고, 받지 못했으면 그 목록에 까닭을 적는다 (main.tsx) */
export const refreshPartial = (lists: Pick<ReturnType<typeof chatLists>, 'watch'>, client: QueryClient, queryKey: readonly string[]) =>
  lists.watch((why) => {
    if (why === undefined) return void client.invalidateQueries({ queryKey, predicate: (q) => isPartial(q.state.data) })
    // 낡았다고 적힌 것은 두고: 값을 적으면 새것으로 여겨 다시 받지 않는다. 그것은 다시 받을 때 까닭이 함께 온다
    client.setQueriesData<ChatListed>({ queryKey, predicate: (q) => isPartial(q.state.data) && !q.state.isInvalidated }, (d) => d && { ...d, failed: why })
  })
