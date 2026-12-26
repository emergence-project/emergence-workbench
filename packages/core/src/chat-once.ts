/**
 * 한 줄을 판정하는 동안 이미 판정한 안쪽 글의 답을 외운다 (chat-auto.ts에서 나눔, 명세 127 · 안정성 검토 #15).
 * 겹친 감싸기는 같은 안쪽을 여러 길로 다시 만난다. 답은 외우지 않을 때와 같아야 한다.
 */
import type { ChatKind, Where } from './chat-auto.js'

type Ask = { abs: string; raw: string; ok: boolean }
/** lift = 그 글이 xargsLift를 켰는지, asked = 판정하며 inside에 물은 경로와 그 답 (안에서 외운 판정은 그 판정째) */
interface Known { kind: ChatKind; lift: boolean; asked: (Ask | Known)[] }
/** xargs가 값을 모르는 낱말을 붙였는가 (chat-auto.ts가 켜고 읽는다) */
export const xargsLift = { seen: false }

/** 외운 답을 다시 쓸 때 inside에 다시 묻는 횟수의 한도 (판정 한 번에). inside를 부른 수로 막는 쪽의 한도(agentOutside.ts, 2000)보다 넉넉해야 한다 */
const ASK_AGAIN = 10_000
type State = { kinds: Map<string, Known>; asked?: Known['asked'] | undefined; left: number }
const fresh = (): State => ({ kinds: new Map(), left: ASK_AGAIN })
let now = fresh()

/** 줄 하나의 판정: 외운 답은 이 안에서만 쓴다. forget = 지금까지 외운 것을 버린다 (읽는 법을 바꿀 때) */
export function perLine<T>(judge: (forget: () => void) => T): T {
  const before = now
  now = fresh()
  try { return judge(() => { now = fresh() }) } finally { now = before }
}
/** 경로가 폴더 안인지 묻고 적어 둔다 */
export function askInside(o: Where, abs: string, raw: string): boolean {
  const ok = o.inside(abs, raw)
  now.asked?.push({ abs, raw, ok })
  return ok
}
/** 물었던 경로를 같은 차례로 다시 묻는다: 부른 수를 세는 inside가 외우지 않을 때와 같이 세게. 하나라도 답이 다르면 false. 한도를 다 쓰면 맨 앞 하나만 묻는다 */
function sameAnswers(k: Known, o: Where): boolean {
  for (const a of k.asked) {
    if ('kind' in a) { if (!sameAnswers(a, o)) return false }
    else { now.left--; if (o.inside(a.abs, a.raw) !== a.ok) return false }
    if (now.left <= 0) break
  }
  return true
}
/**
 * 외운 답이 있으면 그것을, 없으면 판정해 외운다. again을 주면 다시 쓸 때마다 경로를 다시 묻고, 그 답이 달라졌으면 다시 판정한다.
 * 주지 않으면 다시 묻지 않는다 (명세 127부터 외우던 commandKind: 부르는 수도 그때 그대로)
 */
export function once(key: string, judge: () => ChatKind, again?: Where): ChatKind {
  const lifted = xargsLift.seen, outer = now.asked
  let had = now.kinds.get(key)
  if (!had || (again && !sameAnswers(had, again))) {
    const asked: Known['asked'] = []
    xargsLift.seen = false
    now.asked = again && asked
    try { had = { kind: judge(), lift: xargsLift.seen, asked } } finally { now.asked = outer }
    now.kinds.set(key, had)
  }
  if (again && had.asked.length) outer?.push(had)
  xargsLift.seen = lifted || had.lift
  return had.kind
}
