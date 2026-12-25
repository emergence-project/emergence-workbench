// 환경에 폴더를 추가하거나 접근을 바꿀 때 목록을 정리한다 (명세 138, 12/25 사용자 「상위 폴더가 등록되면 하위는 등록하지 않는다」).
// 이미 저장된 목록은 조용히 고치지 않는다: 사용자가 추가하거나 바꿀 때만 부른다
import { within } from './agentPlaces.js'
import type { AddedFolder } from './envFolderParts.js'

export interface Merged {
  list: AddedFolder[]
  /** f를 이미 품은 상위 폴더 (가장 가까운 것): f는 목록에 넣지 않는다 */
  covered?: string
  /** 「읽기」를 골랐지만 covered가 「읽기와 수정」이라 수정할 수 있다 */
  editable?: true
  /** 목록에서 합친 하위 폴더 */
  merged: string[]
  /** 합치면 「읽기」에서 「읽기와 수정」이 되는 폴더: 사용자에게 한 번 확인받는다 */
  widened: string[]
}
/** bad = 지금 쓰이지 않는 폴더 (상위여도 하위를 덮지 않고, 하위여도 그대로 둔다). low = 「읽기와 수정」이지만 지금은 「읽기」로만 쓰이는 폴더 */
export interface Now { bad(x: AddedFolder): boolean; low(x: AddedFolder): boolean }

const below = (a: AddedFolder, b: AddedFolder) => a.path !== b.path && within(a.path, b.path)
/** 가장 가까운 상위 폴더 */
const nearest = (list: AddedFolder[], f: AddedFolder, o: Now) => list.filter((p) => below(f, p) && !o.bad(p)).sort((a, b) => b.path.length - a.path.length)[0]
/** f를 「읽기」로 막는 폴더: 「읽기와 수정」 안의 「읽기」 폴더는 그 안까지 읽기만 한다 (envFolders.ts wallFor) */
export const heldBy = (list: AddedFolder[], f: AddedFolder, o: Now): AddedFolder | undefined =>
  list.find((r) => r.access === 'read' && !o.bad(r) && below(f, r) && list.some((w) => w.access === 'write' && !o.bad(w) && !o.low(w) && below(r, w)))
/** 실제로 수정할 수 있는 폴더인가 */
const edits = (list: AddedFolder[], x: AddedFolder, o: Now) => x.access === 'write' && !o.low(x) && !heldBy(list, x, o)

/**
 * 가장 가까운 상위가 같거나 더 넓은 접근이면 하위는 목록에 두지 않는다. 상위가 「읽기」이고 하위가 「읽기와 수정」이면 따로 둔다.
 * asked = 에이전트의 카드에서 추가: 접근을 좁히지 않고, 수정으로 넓어지는 하위는 합치지 않고 둔다
 */
export function mergeFolder(now: AddedFolder[], f: AddedFolder, o: Now & { asked?: boolean }): Merged {
  const had = now.find((x) => x.path === f.path), rest = now.filter((x) => x !== had)
  if (o.asked && had && (had.access === 'write' || f.access === 'read')) return { list: now, merged: [], widened: [] }
  const up = nearest(rest, f, o), open = !!up && edits(rest, up, o)
  // 이미 있던 폴더를 「읽기」로 바꾸려는데 상위가 「읽기와 수정」이면, 합친 뒤에도 수정할 수 있다: 이것도 확인받는다
  if (up && (open || f.access === 'read')) { const editable = open && f.access === 'read'; return { list: o.asked ? now : rest, covered: up.path, ...(editable && { editable }), merged: [], widened: had && editable ? [f.path] : [] } }
  const merged: string[] = [], widened: string[] = []
  // 바깥 것부터: 사이에 남는 폴더가 있으면 그 폴더의 하위이므로 f에 합치지 않는다
  for (const c of rest.filter((x) => below(x, f) && !o.bad(x)).sort((a, b) => a.path.length - b.path.length)) {
    if (nearest([...rest.filter((x) => !merged.includes(x.path)), f], c, o) !== f) continue
    const wider = f.access === 'write' && c.access === 'read'
    if (!(wider ? !o.asked : c.access === 'read' || (f.access === 'write' && !o.low(f)))) continue
    merged.push(c.path); if (wider) widened.push(c.path)
  }
  return { list: [...(had ? now.map((x) => (x === had ? f : x)) : [...now, f])].filter((x) => !merged.includes(x.path)), merged, widened }
}

/** 목록에서 제거한다. widened = 제거하면 상위의 「읽기와 수정」을 따라 수정할 수 있게 되는 「읽기」 폴더 (합칠 때처럼 확인받는다) */
export function removeFolder(now: AddedFolder[], path: string, o: Now): Pick<Merged, 'list' | 'widened'> {
  const had = now.find((x) => x.path === path), list = now.filter((x) => x !== had), up = had && nearest(list, had, o)
  return { list, widened: had?.access === 'read' && !o.bad(had) && up && edits(list, up, o) ? [path] : [] }
}
