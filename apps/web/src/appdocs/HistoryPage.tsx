import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ACTIVITY_KINDS, type ActivityKind, type ActivityRow, type ErrorRow } from '@rw/core/contract/appHistory'
import { appHistoryApi } from '../api/appHistory'
import { t } from '../i18n'
import { TextButton } from '../parts/Button'
import { Empty, EmptyBox } from '../parts/Empty'
import { ListTable, type ListColumn } from '../parts/ListTable'
import { PickChip } from '../parts/PickChip'
import { Segmented } from '../parts/Segmented'
import { qk } from '../queries'
import { Reading } from './DocView'
import { atTime } from './docTime'

const stateOf = (r: ErrorRow): string => ({
  again: t(`재발 (#${r.pr} 뒤)`, `Again (after #${r.pr})`), fixed: t(`수정 (#${r.pr})`, `Fixed (#${r.pr})`),
  reported: t('보고함', 'Reported'), candidate: t('피드백 후보', 'Feedback candidate'), open: '',
})[r.state]

const COLS: ListColumn<ErrorRow>[] = [
  { id: 'id', label: t('번호', 'ID'), width: '88px', value: (r) => r.id },
  { id: 'title', label: t('오류', 'Error'), width: '200px', grow: true, value: (r) => r.title },
  { id: 'count', label: t('횟수', 'Count'), width: '60px', num: true, value: (r) => r.count.toLocaleString() },
  { id: 'last', label: t('마지막', 'Last'), width: '128px', value: (r) => atTime(r.last) },
  { id: 'state', label: t('상태', 'State'), width: '132px', value: stateOf },
]

const kindName = (k: ActivityKind): string => ({ git: t('깃', 'Git'), run: t('실행', 'Runs'), setting: t('설정', 'Settings'), app: t('앱', 'App') })[k]

const ACTIVITY_COLS: ListColumn<ActivityRow>[] = [
  { id: 'at', label: t('때', 'When'), width: '128px', value: (r) => atTime(r.at) },
  { id: 'kind', label: t('종류', 'Kind'), width: '64px', value: (r) => kindName(r.kind) },
  { id: 'text', label: t('한 일', 'What'), width: '200px', grow: true, value: (r) => r.text },
  {
    id: 'link', label: t('이어진 곳', 'Link'), width: '132px', value: (r) => (r.pr ? `PR #${r.pr}` : r.chat ? t('대화', 'Conversation') : ''),
    cell: (r) => (r.pr ? r.url ? <TextButton href={r.url} target="_blank" rel="noreferrer">PR #{r.pr}</TextButton> : `PR #${r.pr}` : r.chat ? <TextButton href={`#/agent/${r.chat}`}>{t('대화', 'Conversation')}</TextButton> : null),
  },
]

/** 앱 이력 (12/27): 오류와 활동. 보기만 하고 고치는 것은 없다. 활동의 거르기는 고르기 알약이다 (탭과 모양을 가른다, 12/27 사용자) */
export function HistoryPage() {
  const [tab, setTab] = useState<'errors' | 'activity'>('errors')
  const [kind, setKind] = useState<ActivityKind | undefined>()
  const button = (id: typeof tab, name: string) => <button type="button" role="radio" aria-checked={tab === id} className={tab === id ? 'on' : undefined} onClick={() => setTab(id)}>{name}</button>
  return <>
    <div className="ad-history-bar">
      <Segmented small role="radiogroup" aria-label={t('이력', 'History')} data-ui="앱 이력 고르기">{button('errors', t('오류', 'Errors'))}{button('activity', t('활동', 'Activity'))}</Segmented>
      {tab === 'activity' && <div className="ad-history-kinds" role="group" aria-label={t('활동 필터', 'Filter activity')} data-ui="앱 활동 필터">
        <PickChip small on={!kind} onClick={() => setKind(undefined)}>{t('모두', 'All')}</PickChip>
        {ACTIVITY_KINDS.map((k) => <PickChip small key={k} on={kind === k} onClick={() => setKind(kind === k ? undefined : k)}>{kindName(k)}</PickChip>)}
      </div>}
    </div>
    {tab === 'errors' ? <Errors /> : <Activity kind={kind} />}
  </>
}

function Activity({ kind }: { kind: ActivityKind | undefined }) {
  const query = useQuery({ queryKey: qk.appActivity(kind), queryFn: () => appHistoryApi.activity(kind), staleTime: 30_000 })
  if (query.isPending) return <Reading />
  if (query.isError) return <EmptyBox data-ui="읽지 못함"><p>{t('앱 이력을 읽지 못했습니다', 'Could not read the app history')}: {query.error.message}</p><TextButton onClick={() => void query.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox>
  const { rows, total, device } = query.data
  if (!rows.length) return <Empty>{t('최근 90일 동안 적은 활동이 없습니다', 'No activity in the last 90 days')}</Empty>
  return <section className="info-sec" data-ui="앱 활동 이력">
    <p className="h-sub">{t(`이 컴퓨터(${device})에서 최근 90일 동안 한 일. 깃은 앱에 합쳐진 PR 모두입니다.`, `The last 90 days on this computer (${device}). Git lists every pull request merged into the app.`)}{total > rows.length && ` ${t(`${total.toLocaleString()}개 가운데 최근 ${rows.length}개`, `Newest ${rows.length} of ${total.toLocaleString()}`)}`}</p>
    <div className="ad-history"><ListTable rows={rows} cols={ACTIVITY_COLS} rowKey={(r) => `${r.at} ${r.kind} ${r.pr ?? r.chat ?? r.text}`} label={t('앱 활동', 'App activity')} onRow={() => undefined} rowUi="앱 활동 줄" rowItem={(r) => r.at} /></div>
  </section>
}

/** 앱이 적은 오류의 표 (승인 시안 A). 줄을 누르면 에이전트가 도구 history_read로 받는 글을 그대로 보인다 */
function Errors() {
  const query = useQuery({ queryKey: qk.appHistory, queryFn: () => appHistoryApi.errors(), staleTime: 30_000 })
  const [picked, setPicked] = useState<string | null>(null)
  const one = useQuery({ queryKey: qk.appHistoryOne(picked ?? ''), queryFn: () => appHistoryApi.errors(picked!), enabled: !!picked, staleTime: 30_000 })
  if (query.isPending) return <Reading />
  if (query.isError) return <EmptyBox data-ui="읽지 못함"><p>{t('앱 이력을 읽지 못했습니다', 'Could not read the app history')}: {query.error.message}</p><TextButton onClick={() => void query.refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox>
  const { rows, device } = query.data
  if (!rows.length) return <Empty>{t('이 컴퓨터에서 적은 오류가 없습니다', 'No errors recorded on this computer')}</Empty>
  return <section className="info-sec" data-ui="앱 오류 이력">
    <p className="h-sub">{t(`이 컴퓨터(${device})에서 난 오류 ${rows.length}가지`, `${rows.length} kinds of error on this computer (${device})`)}</p>
    <div className="ad-history"><ListTable rows={rows} cols={COLS} rowKey={(r) => r.id} label={t('앱 오류', 'App errors')} picked={picked} onRow={(r) => setPicked(picked === r.id ? null : r.id)} rowUi="앱 오류 줄" rowItem={(r) => r.id} /></div>
    {picked && (one.isError ? <p className="error-text">{one.error.message}</p> : one.data && <pre className="ad-given" data-ui="앱 오류의 글">{one.data.text}</pre>)}
  </section>
}
