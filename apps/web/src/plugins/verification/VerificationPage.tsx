import { BLOCK_KINDS, blockKindName } from '@rw/core'
import { BLOCK_STATES, type BlockState } from '@rw/core/plugins/verification'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { verificationList, type VerificationBlock, type VerificationList } from '../../api/verification'
import { t } from '../../i18n'
import { openBlock } from '../../noteBlocks'
import { Banner } from '../../parts/Banner'
import { Button, TextButton } from '../../parts/Button'
import { TitleText } from '../../parts/cardParts'
import { Empty, EmptyBox } from '../../parts/Empty'
import { FindBox } from '../../parts/FindBox'
import { ListTable, type ListColumn } from '../../parts/ListTable'
import { HeadPick, PageHead } from '../../parts/PageHead'
import { StatusDot } from '../../parts/StatusDot'
import { Tag } from '../../parts/Tag'
import { qk } from '../../queries'
import { changedDay, filterBlocks, FIRST_FILTER, FIRST_SORT, sortBlocks, STATE_NAME, type BlockFilter } from './list'

export const useVerification = (rid: string) => useQuery({ queryKey: qk.verification(rid), queryFn: () => verificationList(rid) })

const DOT: Partial<Record<BlockState, 'blocked' | 'in-progress' | 'solved'>> = { judge: 'blocked', recheck: 'blocked', checking: 'in-progress', approved: 'solved' }
function StateTag({ s }: { s: BlockState }) {
  const dot = DOT[s]
  return <Tag danger={s === 'counterexample'} data-ui="블록 상태">{dot && <StatusDot s={dot} name={STATE_NAME[s]} />}{STATE_NAME[s]}</Tag>
}

/** 제목이 없는 블록은 내용의 첫 줄을 옅게 보인다 */
const firstLine = (b: VerificationBlock) => b.body.split('\n').find((l) => l.trim()) ?? '—'
const COLUMNS: ListColumn<VerificationBlock>[] = [
  { id: 'kind', label: t('종류', 'Kind'), width: '104px', value: (b) => blockKindName(b.kind) },
  { id: 'title', label: t('제목', 'Title'), width: '220px', grow: true, value: (b) => b.title || firstLine(b), cell: (b) => (b.title ? <TitleText text={b.title} /> : <span className="muted"><TitleText text={firstLine(b)} /></span>) },
  { id: 'tag', label: t('태그', 'Tags'), width: '260px', value: (b) => b.tags.join(', '), cell: (b) => <span className="vf-tags">{b.tags.map((x) => <Tag label key={x}>{x}</Tag>)}</span> },
  { id: 'note', label: t('노트', 'Note'), width: '180px', value: (b) => b.note },
  { id: 'state', label: t('상태', 'Status'), width: '124px', value: (b) => STATE_NAME[b.state], cell: (b) => <StateTag s={b.state} /> },
  { id: 'at', label: t('바뀐 날', 'Changed'), width: '104px', value: (b) => changedDay(b.at), cell: (b) => <span className="muted">{changedDay(b.at)}</span> },
]

/**
 * 모아 보는 화면 (명세 123, 시안-16): 이 프로젝트의 블록과 상태. 열면 할 일(판정 대기 · 다시 확인 · 반례 있음)만 보이고, 상태를 「모두」로 바꾸면 나머지도 보인다.
 * 줄을 누르면 원래 노트의 그 블록으로 간다.
 */
export function VerificationPage({ rid }: { rid: string }) {
  const { data, error, refetch } = useVerification(rid)
  return <VerificationView data={data} onOpen={(b) => openBlock(rid, b)}
    head={error && <Banner danger>{t('목록을 읽지 못했습니다: ', 'Could not read the list: ')}{error.message} <TextButton onClick={() => void refetch()}>{t('다시 읽기', 'Reload')}</TextButton></Banner>} />
}

export function VerificationView({ data, head, onOpen, first }: { data: VerificationList | undefined; head?: React.ReactNode; onOpen(b: VerificationBlock): void; /** 처음 고른 것 (시험용) */ first?: Partial<BlockFilter> }) {
  const [filter, setFilter] = useState<BlockFilter>({ ...FIRST_FILTER, ...first })
  const [sort, setSort] = useState(FIRST_SORT)
  const set = (f: Partial<BlockFilter>) => setFilter((old) => ({ ...old, ...f }))
  const all = data?.blocks ?? []
  const rows = sortBlocks(filterBlocks(all, filter, data?.tagNames), sort)
  const tags = [...new Set(all.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b))
  const todo = filter.state === 'todo'
  const narrowed = !!filter.q.trim() || filter.kind !== 'all' || filter.tag !== 'all'
  // 고른 것이 목록에서 사라져도(태그를 뗌 · 상태가 바뀜) 고르기 상자가 빈칸이 되지 않게 남긴다
  const kinds = BLOCK_KINDS.filter((k) => k === filter.kind || all.some((b) => b.kind === k))
  const states = BLOCK_STATES.filter((s) => s === filter.state || all.some((b) => b.state === s))
  return (
    <div className="ws-doc" data-ui="기계 검증 화면">
      <section className="pane vf-page">
        <PageHead ui="기계 검증 머리"
          find={<div className="pf" data-ui="블록 찾기"><FindBox value={filter.q} placeholder={t('제목, 내용, 태그로 찾기', 'Find by title, text or tag')} aria-label={t('블록 찾기', 'Find blocks')} onChange={(e) => set({ q: e.target.value })} /></div>}
          title={rows.length > 0 && <span data-ui="블록 수">{todo ? t(`할 일 ${rows.length}개`, `To do: ${rows.length}`) : t(`블록 ${rows.length}개`, `Blocks: ${rows.length}`)}</span>}>
          <HeadPick label={t('종류', 'Kind')} ui="종류 고르기" value={filter.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="all">{t('모두', 'All')}</option>
            {kinds.map((k) => <option key={k} value={k}>{blockKindName(k)}</option>)}
          </HeadPick>
          <HeadPick label={t('태그', 'Tag')} ui="태그 고르기" value={filter.tag} onChange={(e) => set({ tag: e.target.value })}>
            <option value="all">{t('모두', 'All')}</option>
            {[...new Set(filter.tag === 'all' ? tags : [...tags, filter.tag])].map((x) => <option key={x} value={x}>{x}</option>)}
          </HeadPick>
          <HeadPick label={t('상태', 'Status')} ui="상태 고르기" value={filter.state} onChange={(e) => set({ state: e.target.value })}>
            <option value="todo">{t('할 일', 'To do')}</option>
            <option value="all">{t('모두', 'All')}</option>
            {states.map((s) => <option key={s} value={s}>{STATE_NAME[s]}</option>)}
          </HeadPick>
        </PageHead>
        <div className="scroll vf-scroll">
          {head}
          {rows.length > 0 && <ListTable rows={rows} cols={COLUMNS} rowKey={(b) => `${b.doc}:${b.n}`} label={t('블록 목록', 'Block list')} sort={sort}
            onSort={(col) => setSort((s) => ({ col, dir: s.col === col ? (s.dir === 1 ? -1 : 1) : col === 'at' ? -1 : 1 }))}
            onRow={onOpen} rowTip={() => t('노트에서 보기', 'Show in the note')} rowUi="블록 줄" rowItem={(b) => b.title || blockKindName(b.kind)} headUi="블록 표 머리" />}
          {!data && !head && <Empty className="vf-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
          {data && !rows.length && <EmptyBox className="vf-empty" data-ui="블록 없음">
            <p>{narrowed ? t('맞는 블록 없음', 'No matching blocks') : todo ? t('할 일 없음', 'Nothing to do') : !all.length ? t('블록 없음. 노트에 정리나 정의를 블록으로 적으면 여기에 모입니다.', 'No blocks. Theorems and definitions you write as blocks in notes appear here.') : t('이 상태의 블록 없음', 'No blocks with this status')}</p>
            {all.length > 0 && (narrowed || filter.state !== 'all') && <Button sm data-ui="블록 모두 보기" onClick={() => setFilter({ ...FIRST_FILTER, state: 'all' })}>{t('모두 보기', 'Show all')}</Button>}
          </EmptyBox>}
        </div>
      </section>
    </div>
  )
}
