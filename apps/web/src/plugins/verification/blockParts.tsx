import { blockKindName } from '@rw/core'
import type { BlockState } from '@rw/core/plugins/verification'
import type { VerificationBlock } from '../../api/verification'
import { Card } from '../../parts/Card'
import { TitleText } from '../../parts/cardParts'
import { StatusDot } from '../../parts/StatusDot'
import { Tag } from '../../parts/Tag'
import { STATE_NAME } from './list'

const DOT: Partial<Record<BlockState, 'blocked' | 'in-progress' | 'solved'>> = { judge: 'blocked', recheck: 'blocked', checking: 'in-progress', approved: 'solved' }
export function StateFace({ s }: { s: BlockState }) {
  const dot = DOT[s]
  return <>{dot && <StatusDot s={dot} name={STATE_NAME[s]} />}{STATE_NAME[s]}</>
}
export const StateTag = ({ s }: { s: BlockState }) => <Tag danger={s === 'counterexample'} data-ui="블록 상태"><StateFace s={s} /></Tag>

/** 제목이 없는 블록은 내용의 첫 줄을 옅게 보인다 */
export const firstLine = (b: Pick<VerificationBlock, 'body'>) => b.body.split('\n').find((l) => l.trim()) ?? '—'
export const BlockName = ({ b }: { b: Pick<VerificationBlock, 'kind' | 'title' | 'body'> }) => <><strong>{blockKindName(b.kind)}</strong>{' · '}{b.title ? <TitleText text={b.title} /> : <span className="muted"><TitleText text={firstLine(b)} /></span>}</>

/** 블록 한 줄: 종류 · 제목과 상태. 누르면 세부정보 */
export function BlockRow({ b, on, onOpen }: { b: VerificationBlock; on?: boolean; onOpen(b: VerificationBlock): void }) {
  return <Card link on={on} role="button" tabIndex={0} data-ui="블록 카드" data-ui-item={b.title || blockKindName(b.kind)} onClick={() => onOpen(b)}
    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(b) } }}
    top={<><span className="vf-name"><BlockName b={b} /></span><StateTag s={b.state} /></>} />
}
