import { BLOCK_KINDS, blockKindName, LIBRARY_RID } from '@rw/core'
import { BLOCK_STATES } from '@rw/core/plugins/verification'
import { useState, type ReactNode } from 'react'
import type { VerificationList } from '../../api/verification'
import { t } from '../../i18n'
import { Banner } from '../../parts/Banner'
import { Button, TextButton } from '../../parts/Button'
import { TitleText } from '../../parts/cardParts'
import { Empty, EmptyBox } from '../../parts/Empty'
import { FindBox } from '../../parts/FindBox'
import { ListTable, type ListColumn } from '../../parts/ListTable'
import { HeadPick, PageHead } from '../../parts/PageHead'
import { Tag } from '../../parts/Tag'
import { firstLine, StateTag } from './blockParts'
import { changedDay, filterBlocks, findPicked, FIRST_FILTER, FIRST_SORT, groupBlocks, isHidden, sortBlocks, STATE_NAME, type BlockFilter, type GroupBy, type Row } from './list'
import { go } from '../../router'
import { CheckButton } from './CheckSettings'
import { showBlock, useAllVerification, usePicked, useVerification } from './pick'

const COLUMNS: ListColumn<Row>[] = [
  { id: 'kind', label: t('종류', 'Kind'), width: '104px', value: (b) => blockKindName(b.kind) },
  { id: 'title', label: t('제목', 'Title'), width: '200px', grow: true, value: (b) => b.title || firstLine(b), cell: (b) => (b.title ? <TitleText text={b.title} /> : <span className="muted"><TitleText text={firstLine(b)} /></span>) },
  { id: 'tag', label: t('태그', 'Tags'), width: '200px', value: (b) => b.tags.join(', '), cell: (b) => <span className="vf-tags">{b.tags.map((x) => <Tag label key={x}>{x}</Tag>)}</span> },
  { id: 'note', label: t('노트', 'Note'), width: '150px', value: (b) => b.note },
  { id: 'state', label: t('상태', 'Status'), width: '124px', value: (b) => STATE_NAME[b.state], cell: (b) => <StateTag s={b.state} /> },
  { id: 'uses', label: t('사용처', 'Used'), width: '76px', num: true, value: (b) => (b.uses ? String(b.uses) : ''), tip: (b) => t(`참조하거나 끼워 넣은 곳 ${b.uses}`, `Referenced or embedded in ${b.uses}`) },
  { id: 'at', label: t('바뀐 날', 'Changed'), width: '104px', value: (b) => changedDay(b.at), cell: (b) => <span className="muted">{changedDay(b.at)}</span> },
]
/** 범위가 「모두」면 프로젝트를 더하고, 좁은 화면에서도 보이게 상태를 제목 바로 뒤에 둔다 */
const ALL_COLUMNS: ListColumn<Row>[] = COLUMNS.filter((c) => c.id !== 'state').flatMap((c) => c.id === 'title' ? [c, ...COLUMNS.filter((x) => x.id === 'state'), { id: 'project', label: t('프로젝트', 'Project'), width: '140px', value: (b: Row) => b.project ?? '' }] : [c])

/**
 * 모아 보는 화면 (명세 123, 시안-16): 이 프로젝트의 블록과 상태. 열면 할 일(판정 대기 · 다시 확인 · 반례 있음)만 보이고, 상태를 「모두」로 바꾸면 나머지도 보인다.
 * 줄을 누르면 오른쪽 「기계 검증」 칸에 그 블록의 세부정보를 연다.
 */
export function VerificationPage({ rid }: { rid: string }) {
  const [scope, setScope] = useState<Scope>('project')
  const own = useVerification(rid), all = useAllVerification(scope === 'all'), { data, error, refetch } = scope === 'all' ? all : own
  const at = usePicked(rid), here = findPicked(own.data?.blocks ?? [], at), failed = scope === 'all' ? all.data?.failed ?? [] : []
  // 라이브러리의 블록은 그 개념노트로, 다른 프로젝트의 블록은 그 프로젝트로 가서 연다: 세부정보의 작업과 노트가 그 프로젝트의 것이다
  const open = (b: Row) => { const to = b.rid ?? rid; if (to === LIBRARY_RID) go({ page: 'library', topic: b.doc }); else if (to !== rid) go({ page: 'verification', rid: to }); showBlock(to, b) }
  return <VerificationView key={scope} data={data} scope={scope} onScope={setScope} act={<CheckButton rid={rid} />} picked={here && { ...here, ...(scope === 'all' && { rid }) }} onOpen={open}
    head={<>
      {error && <Banner danger>{t('목록을 읽지 못했습니다: ', 'Could not read the list: ')}{error.message} <TextButton onClick={() => void refetch()}>{t('다시 읽기', 'Reload')}</TextButton></Banner>}
      {failed.length > 0 && <Banner>{t('읽지 못한 프로젝트: ', 'Projects that could not be read: ')}{failed.join(', ')}</Banner>}
    </>} failed={!!error} />
}

type Scope = 'project' | 'all'
const keyOf = (b: Row) => `${b.rid ?? ''}:${b.doc}:${b.n}`

export function VerificationView({ data, head, failed, act, onOpen, first, picked, scope = 'project', onScope }: { data: (Omit<VerificationList, 'blocks'> & { blocks: Row[] }) | undefined; scope?: Scope; onScope?(s: Scope): void; /** 읽지 못했다: 기다리는 글을 보이지 않는다 */ failed?: boolean; /** 머리줄 오른쪽 끝의 행동 */ act?: ReactNode; /** 세부정보에 열린 블록 */ picked?: Row; head?: ReactNode; onOpen(b: Row): void; /** 처음 고른 것 (시험용) */ first?: Partial<BlockFilter> & { group?: GroupBy } }) {
  const [filter, setFilter] = useState<BlockFilter>(() => { const { group: _, ...f } = first ?? {}; return { ...FIRST_FILTER, ...f } })
  const [group, setGroup] = useState<GroupBy>(first?.group ?? 'none'), [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const [sort, setSort] = useState(FIRST_SORT)
  const set = (f: Partial<BlockFilter>) => setFilter((old) => ({ ...old, ...f }))
  const every = data?.blocks ?? [], all = every.filter((b) => !isHidden(b)), stored = every.filter((b) => b.archived).length
  const rows = sortBlocks(filterBlocks(every, filter, data?.tagNames), sort)
  const tags = [...new Set(all.flatMap((b) => b.tags))].sort((a, b) => a.localeCompare(b))
  const todo = filter.state === 'todo'
  const narrowed = !!filter.q.trim() || filter.kind !== 'all' || filter.tag !== 'all'
  // 고른 것이 목록에서 사라져도(태그를 뗌 · 상태가 바뀜) 고르기 상자가 빈칸이 되지 않게 남긴다
  const kinds = BLOCK_KINDS.filter((k) => k === filter.kind || all.some((b) => b.kind === k))
  const states = BLOCK_STATES.filter((s) => s === filter.state || all.some((b) => b.state === s))
  const table = (list: Row[], label: string) => <ListTable rows={list} cols={scope === 'all' ? ALL_COLUMNS : COLUMNS} rowKey={keyOf} picked={picked ? keyOf(picked) : null} label={label} sort={sort}
    onSort={(col) => setSort((s) => ({ col, dir: s.col === col ? (s.dir === 1 ? -1 : 1) : col === 'at' || col === 'uses' ? -1 : 1 }))}
    onRow={onOpen} rowTip={() => t('세부정보 보기', 'Show details')} rowUi="블록 줄" rowItem={(b) => b.title || blockKindName(b.kind)} headUi="블록 표 머리" />
  return (
    <div className="ws-doc" data-ui="기계 검증 화면">
      <section className="pane vf-page">
        <PageHead ui="기계 검증 머리"
          find={<div className="pf" data-ui="블록 찾기"><FindBox value={filter.q} placeholder={t('제목, 내용, 태그로 찾기', 'Find by title, text or tag')} aria-label={t('블록 찾기', 'Find blocks')} onChange={(e) => set({ q: e.target.value })} /></div>}
          title={rows.length > 0 && <span data-ui="블록 수">{todo ? t(`할 일 ${rows.length}개`, `To do: ${rows.length}`) : t(`블록 ${rows.length}개`, `Blocks: ${rows.length}`)}</span>}>
          {onScope && <HeadPick label={t('범위', 'Scope')} ui="범위 고르기" value={scope} onChange={(e) => onScope(e.target.value === 'all' ? 'all' : 'project')}>
            <option value="project">{t('이 프로젝트', 'This project')}</option>
            <option value="all">{t('모두', 'All')}</option>
          </HeadPick>}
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
            {(stored > 0 || filter.state === 'archived') && <option value="archived">{t(`보관함 ${stored}`, `Archive ${stored}`)}</option>}
          </HeadPick>
          <HeadPick label={t('묶기', 'Group')} ui="묶기 고르기" value={group} onChange={(e) => setGroup((['project', 'note', 'tag'] as const).find((x) => x === e.target.value) ?? 'none')}>
            <option value="none">{t('안 함', 'None')}</option>
            {scope === 'all' && <option value="project">{t('프로젝트', 'Project')}</option>}
            <option value="note">{t('노트', 'Note')}</option>
            <option value="tag">{t('태그', 'Tag')}</option>
          </HeadPick>
          {act}
        </PageHead>
        <div className="scroll vf-scroll">
          {head}
          {rows.length > 0 && group === 'none' && table(rows, t('블록 목록', 'Block list'))}
          {group !== 'none' && groupBlocks(rows, group).map((g) => {
            const key = `${group}:${g.id}`, open = !folded.has(key), name = g.name || t('태그 없음', 'No tag')
            return <details key={key} className="record-done-fold task-list-fold" data-ui="블록 묶음" data-ui-item={name} open={open}
              onToggle={(e) => { const now = e.currentTarget.open; if (now !== open) setFolded((old) => { const next = new Set(old); if (now) next.delete(key); else next.add(key); return next }) }}>
              <summary>{name} <span className="n">{g.rows.length}</span>{!todo && g.todo > 0 && <span className="turn"> {t(`할 일 ${g.todo}`, `To do ${g.todo}`)}</span>}</summary>
              {open && table(g.rows, name)}
            </details>
          })}
          {!data && !failed && <Empty className="vf-empty">{t('불러오는 중…', 'Loading…')}</Empty>}
          {data && !rows.length && <EmptyBox className="vf-empty" data-ui="블록 없음">
            <p>{narrowed ? t('맞는 블록 없음', 'No matching blocks') : todo ? t('할 일 없음', 'Nothing to do') : !all.length ? t('블록 없음. 노트에 정리나 정의를 블록으로 적으면 여기에 모입니다.', 'No blocks. Theorems and definitions you write as blocks in notes appear here.') : t('이 상태의 블록 없음', 'No blocks with this status')}</p>
            {all.length > 0 && (narrowed || filter.state !== 'all') && <Button sm data-ui="블록 모두 보기" onClick={() => setFilter({ ...FIRST_FILTER, state: 'all' })}>{t('모두 보기', 'Show all')}</Button>}
          </EmptyBox>}
        </div>
      </section>
    </div>
  )
}
