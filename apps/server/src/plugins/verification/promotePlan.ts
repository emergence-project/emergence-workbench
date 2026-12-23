/** 라이브러리에 올릴 때 함께 옮길 블록 정하기 (명세 123). 옮기는 일은 promote.ts */
import { LIBRARY_RID } from '@rw/core'
import type { PromotePlan, VerificationBlock } from '@rw/core/contract/verification'
import type { DocPlace } from '../../docs.js'
import { t } from '../../i18n.js'
import { placedBlocks } from '../../noteBlocks.js'

/** 함께 옮길 블록: 참조를 끝까지 따라가 라이브러리에 없는 것 모두. 참조하는 것이 앞에 온다 */
export function moving(own: readonly VerificationBlock[], shared: ReadonlySet<string>, label: string): { moves: VerificationBlock[]; stop?: string } {
  const moves: VerificationBlock[] = [], seen = new Set<string>()
  let stop: string | undefined
  const walk = (at: string) => {
    if (seen.has(at)) return
    seen.add(at)
    const b = own.find((x) => x.label === at)
    if (!b) { if (!shared.has(at)) stop ??= t(`참조한 블록을 찾을 수 없습니다 (${at})`, `A referenced block was not found (${at})`); return }
    for (const ref of b.refs) walk(ref.slice(-5))
    moves.push(b)
    if (shared.has(at)) stop ??= t(`라이브러리에 같은 이름표의 블록이 있습니다 (${at})`, `The library already has a block with this label (${at})`)
    // 맡긴 일이 끝나지 않은 블록을 옮기면 그 작업이 가리키는 블록이 사라진다
    else if (at !== label && b.state !== 'approved' && b.state !== 'none') stop ??= t(`「${b.title || at}」의 판정을 먼저 끝내세요`, `Finish judging "${b.title || at}" first`)
  }
  walk(label)
  if (own.find((x) => x.label === label)?.state !== 'approved') stop = t('승인한 블록만 라이브러리에 올립니다', 'Only an approved block goes to the library')
  return { moves, ...(stop && { stop }) }
}

export const sharedLabels = (place: DocPlace) => new Set(placedBlocks(place.wbOf(LIBRARY_RID), true).flatMap((p) => p.block.label ?? []))
export function promotePlan(place: DocPlace, own: readonly VerificationBlock[], label: string): PromotePlan {
  const { moves, stop } = moving(own, sharedLabels(place), label)
  return { moves: moves.map((b) => ({ label: b.label!, title: b.title, body: b.body, kind: b.kind, note: b.note, state: b.state })), ...(stop && { stop }) }
}
