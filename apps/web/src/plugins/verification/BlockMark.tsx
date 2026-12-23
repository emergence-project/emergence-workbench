import { findBlock } from '@rw/core'
import { t } from '../../i18n'
import type { MarkedBlock } from '../../BlockMarks'
import { TagButton } from '../../parts/Tag'
import { StateFace } from './blockParts'
import { STATE_NAME } from './list'
import { showBlock, useVerification, useWithShared } from './pick'

/** 노트의 블록 띠에 보이는 상태. 누르면 세부정보를 연다. 검증 전인 블록에는 두지 않아 노트가 조용하다 */
export function BlockMark({ rid, doc, at }: { rid: string; doc: string; at: MarkedBlock }) {
  const own = useVerification(rid).data?.blocks, blocks = useWithShared(rid, own, 'ref' in at ? [at.ref] : [], doc)
  const b = 'ref' in at ? findBlock(blocks, at.ref, doc) : blocks.find((x) => x.label === at.label)
  if (!b || b.state === 'none') return null
  return <TagButton plain type="button" danger={b.state === 'counterexample'} data-ui="블록 띠 상태" title={t(`${STATE_NAME[b.state]} · 세부정보 열기`, `${STATE_NAME[b.state]} · open details`)} onClick={() => showBlock(b.rid ?? rid, b)}><StateFace s={b.state} /></TagButton>
}
