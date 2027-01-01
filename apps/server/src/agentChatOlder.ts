/**
 * 긴 대화에서 잘린 앞줄 (12/26 사용자 승인 「긴 대화에서 잘린 앞부분도 펼쳐 봅니다. 앞으로 잘리는 줄부터 저장합니다」).
 * 대화 파일은 마지막 400줄만 두고(agentChatsBase.ts write), 잘린 줄은 옆의 <id>.older.jsonl에 덧붙인다. 한 줄에 하나: { n, it }.
 * n = 대화의 몇째 잘린 줄인가. 덧붙인 뒤 대화 파일을 쓰기 전에 앱이 꺼지면 같은 줄을 다시 덧붙이므로, 읽을 때 n이 같으면 나중 것만 쓴다.
 * 이름이 .json으로 끝나지 않아 대화로 읽히지 않는다. 화면과 찾기(agentChatFind.ts)만 읽고, 에이전트에게는 가지 않는다.
 * 백업(개인 저장소의 _chats/<컴퓨터>/)에도 같은 이름과 꼴로 있어, 이 컴퓨터에 없는 대화의 앞부분을 여기서 읽는다 (명세 186 PR 2, agentShare.ts).
 */
import fs from 'node:fs'
import path from 'node:path'
import { ChatItem } from '@rw/core/contract/agentChats'

export const OLDER_EXT = '.older.jsonl'
export const olderFile = (dir: string, id: string) => path.join(dir, `${id}${OLDER_EXT}`)

/** 잘린 줄을 덧붙인다. from = 그 첫 줄의 n. 쓰지 못하면 던진다 (부르는 쪽이 줄을 버리지 않는다) */
export function appendOlder(file: string, items: readonly ChatItem[], from: number): void {
  // 앞에 줄바꿈: 지난번에 반쪽으로 끊긴 줄이 있어도 새 줄이 거기에 붙지 않는다
  fs.appendFileSync(file, `\n${items.map((it, i) => JSON.stringify({ n: from + i, it })).join('\n')}`)
}

/** 압축 기록의 수 (대화 파일의 cutCompacts: 잘린 앞줄에 있던 압축) */
export const compactsIn = (items: readonly ChatItem[]): number => items.filter((i) => i.kind === 'compact').length

/** 저장해 둔 앞줄의 압축 수: cutCompacts를 적기 전에 잘린 대화에 앱을 켤 때 한 번 센다. 읽지 못하면 undefined (다음에 켤 때 다시) */
export function savedCompacts(file: string): number | undefined {
  let text: string
  try { text = fs.readFileSync(file, 'utf8') } catch (e) { return e instanceof Error && 'code' in e && e.code === 'ENOENT' ? 0 : undefined }
  const seen = new Set<number>() // 같은 줄을 두 번 덧붙였을 수 있다
  for (const line of text.split('\n')) {
    if (!line.includes('"kind":"compact"')) continue
    try {
      const v: { n?: unknown; it?: { kind?: unknown } } = JSON.parse(line)
      if (typeof v.n === 'number' && v.it?.kind === 'compact') seen.add(v.n)
    } catch { /* 반쪽으로 쓰인 줄 */ }
  }
  return seen.size
}

/** 저장해 둔 앞줄을 차례대로.파일이 없거나 읽지 못하는 줄은 건너뛴다. 되돌리기 점은 뺀다 (지금 줄에만 되돌릴 수 있다) */
export async function readOlder(file: string): Promise<ChatItem[]> {
  let text: string
  try { text = await fs.promises.readFile(file, 'utf8') } catch (e) {
    if (e instanceof Error && 'code' in e && e.code === 'ENOENT') return []
    throw e
  }
  const at = new Map<number, ChatItem>()
  let since = performance.now()
  for (const line of text.split('\n')) {
    if (!line) continue
    // 긴 파일도 서버를 멈추지 않게 10ms마다 다른 요청에 차례를 넘긴다
    if (performance.now() - since > 10) { await new Promise<void>((r) => { setImmediate(r) }); since = performance.now() }
    try {
      const v: unknown = JSON.parse(line)
      if (!v || typeof v !== 'object' || !('n' in v) || typeof v.n !== 'number' || !('it' in v)) continue
      const it = ChatItem.safeParse(v.it)
      if (it.success) at.set(v.n, it.data)
    } catch { /* 반쪽으로 쓰인 줄 */ }
  }
  return [...at].sort((a, b) => a[0] - b[0]).map(([, it]) => (it.kind === 'user' ? { ...it, point: undefined } : it))
}
