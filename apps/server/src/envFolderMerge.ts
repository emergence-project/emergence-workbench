// 환경에 폴더를 추가하거나 접근을 바꿀 때 목록을 정리한다 (명세 138, 12/25 사용자 「상위 폴더가 등록되면 하위는 등록하지 않는다」).
// 이미 저장된 목록은 조용히 고치지 않는다: 사용자가 추가하거나 바꿀 때만 부른다
import { within } from './agentPlaces.js'
import type { AddedFolder } from './envFolderParts.js'

export interface Merged {
  list: AddedFolder[]
  /** f를 이미 품은 상위 폴더: f는 목록에 넣지 않는다 */
  covered?: string
  /** 목록에서 합친 하위 폴더 */
  merged: string[]
  /** 합치면 「읽기」에서 「읽기와 수정」이 되는 폴더: 사용자에게 한 번 확인받는다 */
  widened: string[]
}

/**
 * 상위가 같거나 더 넓은 접근이면 하위는 목록에 두지 않는다. 상위가 「읽기」이고 하위가 「읽기와 수정」이면 따로 둔다.
 * bad = 지금 쓰이지 않는 폴더 (상위여도 하위를 덮지 않고, 하위여도 그대로 둔다). low = 「읽기와 수정」이지만 지금은 「읽기」로만 쓰이는 폴더.
 * asked = 에이전트의 카드에서 추가: 접근을 좁히지 않고, 수정으로 넓어지는 하위는 합치지 않고 둔다
 */
export function mergeFolder(now: AddedFolder[], f: AddedFolder, o: { bad(x: AddedFolder): boolean; low(x: AddedFolder): boolean; asked?: boolean }): Merged {
  const had = now.find((x) => x.path === f.path), rest = now.filter((x) => x !== had)
  if (o.asked && had && (had.access === 'write' || f.access === 'read')) return { list: now, merged: [], widened: [] }
  const covers = (p: AddedFolder, c: AddedFolder) => p.path !== c.path && within(c.path, p.path) && ((p.access === 'write' && !o.low(p)) || c.access === 'read')
  const up = rest.find((p) => covers(p, f) && !o.bad(p))
  // 이미 있던 폴더를 「읽기」로 바꾸려는데 상위가 「읽기와 수정」이면, 합친 뒤에도 수정할 수 있다: 이것도 확인받는다
  if (up) return { list: o.asked ? now : rest, covered: up.path, merged: [], widened: had && f.access === 'read' && up.access === 'write' && !o.low(up) ? [f.path] : [] }
  const inside = rest.filter((c) => covers(f, c) && !o.bad(c)), widened = f.access === 'write' ? inside.filter((c) => c.access === 'read').map((c) => c.path) : []
  const drop = inside.map((c) => c.path).filter((p) => !(o.asked && widened.includes(p)))
  return { list: [...(had ? now.map((x) => (x === had ? f : x)) : [...now, f])].filter((x) => !drop.includes(x.path)), merged: drop, widened: o.asked ? [] : widened }
}
