// 다시 쓰는 사이 승인한 새 문단 (12/28 피드백 「다시 받은 새 문단 제안이 옛 글과 겹침」).
// 의견을 받은 대화는 「앞 문단 뒤에 새 글을 넣자」고 다시 쓴다. 그사이 사용자가 옛 제안을 승인했으면 앞 문단은 그대로 있으므로,
// 그 글이 별개의 새 문단이 되어 옛 글과 나란히 들어갔다. 승인해 넣은 글을 그 대화의 차례가 끝날 때까지 기억해, 뒤에 온 새 글을 넣은 문단의 고침으로 돌린다
import type { WriteRequest } from './agentEdits.js'
import { similarity } from './agentEditsDiff.js'
import { addsOnly, type Suggestion } from './agentSuggest.js'
import { partText } from './agentSuggestParts.js'

/** 승인해 노트에 들어간 새 문단: before = 그 제안이 붙던 문단, text = 넣은 글, chat = 그 제안을 다시 쓰던 대화. used = 그 자리에 온 새 글을 한 번 돌렸다 */
export interface Landed { key: string; chat: string; before: string; text: string; used?: true }

/** 자리가 달라도 이만큼 닮으면 넣은 글을 다시 쓴 것으로 본다 (다른 새 글을 승인하면 붙일 자리가 옮겨 간다) */
const SAME_TEXT = 0.6

type Adding = Pick<Suggestion, 'before' | 'after' | 'add'>
/** 새 문단만 넣는 글에서 넣는 부분. 새 문단만 넣는 글이 아니면 빈 글 */
function addedText(s: Adding): string {
  if (!s.before) return s.after.trim()
  if (!addsOnly(s)) return ''
  return partText({ ...s, add: { seq: 0, side: s.after.startsWith(s.before) ? 'after' : 'before' } })
}

/** 승인한 제안이 새 문단을 넣었으면 기억할 것. asked = 의견을 보낼 때의 제안, done = 승인한 제안(붙을 자리가 옮겨 갔을 수 있다), after = 실제로 넣은 글 */
export function landedOf(asked: Suggestion, done: Suggestion, after: string, chat: string): Landed | undefined {
  const text = addsOnly(done) ? addedText({ ...done, after: after.trim() }) : ''
  return text ? { key: done.key, chat, before: asked.before.trim(), text } : undefined
}

/**
 * 이 대화의 쓰기(edits)에서, 넣은 문단(landed)을 다시 쓴 새 문단을 그 문단의 고침으로 돌린다. 방금 승인한 글이므로 늘 제안으로 둔다(hold).
 * 닮은 글을 먼저 보고, 없으면 같은 자리에 처음 온 새 글을 다시 쓴 것으로 본다. text = 지금 글, used = 돌린 것의 번호 (쓰기가 성공하면 적는다)
 */
export function onLanded(text: string, edits: WriteRequest['edits'], landed: ReadonlyMap<string, Landed>): { edits: WriteRequest['edits']; used: string[] } {
  const out = [...edits], used: string[] = []
  for (const [id, was] of landed) {
    const at = text.indexOf(was.text)
    if (at < 0 || text.indexOf(was.text, at + 1) >= 0) continue // 그사이 고쳤거나 한 곳으로 좁힐 수 없다
    const adds = out.map((e, i) => ({ i, old: e.old.trim(), added: e.old.includes(was.text) ? '' : addedText({ before: e.old.trim(), after: e.new.trim() }) })).filter((x) => x.added)
    const near = adds.map((x) => ({ ...x, like: similarity(x.added, was.text) })).filter((x) => x.like >= SAME_TEXT).sort((a, b) => b.like - a.like)[0]
    const hit = near ?? (was.used ? undefined : adds.find((x) => x.old === was.before))
    if (!hit) continue
    const { small: _, ...rest } = out[hit.i]!
    out[hit.i] = { ...rest, old: was.text, new: hit.added, hold: true }
    used.push(id)
  }
  return { edits: out, used }
}
