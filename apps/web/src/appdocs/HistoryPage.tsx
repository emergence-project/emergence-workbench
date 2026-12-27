import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { ErrorRow } from '@rw/core/contract/appHistory'
import { appHistoryApi } from '../api/appHistory'
import { t } from '../i18n'
import { TextButton } from '../parts/Button'
import { Empty, EmptyBox } from '../parts/Empty'
import { ListTable, type ListColumn } from '../parts/ListTable'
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

/** 앱 이력 (12/27 승인 시안 A): 앱이 적은 오류의 표. 줄을 누르면 에이전트가 도구 history_read로 받는 글을 그대로 보인다. 고치는 것은 없다 */
export function HistoryPage() {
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
