import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { notesApi, type NoteLeans, type NoteRow } from './api'
import { TagButton } from './parts/Tag'
import { TextButton } from './parts/Button'
import { qk } from './queries'
import { go, type Route } from './router'
import { t } from './i18n'

type Changed = NoteLeans['leans'][number]['changed']

/** 「확인함」인 노트가 링크한 글 가운데 확인한 날 뒤에 본문이 바뀐 것 (명세 156 C23). 없으면 undefined */
export function useLean(rid: string, row: Pick<NoteRow, 'file' | 'review'> | undefined): Changed | undefined {
  const leans = useQuery({ queryKey: qk.noteLeans(rid), queryFn: () => notesApi(rid).leans(), enabled: row?.review === 'ok' && rid !== LIBRARY_RID }).data
  return row?.review === 'ok' ? leans?.find((x) => x.file === row.file)?.changed : undefined
}

const routeOf = (rid: string, c: Changed[number]): Route => c.kind === 'concept' ? { page: 'concept', rid, id: c.id } : { page: 'part', rid: c.project?.rid ?? rid, file: c.file }

/** 주의 태그 「기댄 글이 바뀜」: 바뀐 글로 가는 링크. 여럿이면 가장 최근에 고친 글로 간다 */
export function LeanTag({ rid, changed }: { rid: string; changed: Changed }) {
  const names = changed.map((c) => c.title).join(', ')
  return (
    <TagButton caution type="button" data-ui="기댄 글이 바뀜"
      title={t(`확인한 뒤에 바뀐 글: ${names}. 누르면 그 글을 엽니다`, `Changed after your review: ${names}. Click to open it`)}
      onClick={(e) => { e.stopPropagation(); if (changed[0]) go(routeOf(rid, changed[0])) }}>
      {t('기댄 글이 바뀜', 'Source changed')}
    </TagButton>
  )
}

/** 노트 정보: 태그 옆에 바뀐 글의 이름을 모두 */
export function LeanList({ rid, changed }: { rid: string; changed: Changed }) {
  return (
    <span className="lean-list" data-ui="바뀐 글">
      <LeanTag rid={rid} changed={changed} />
      {changed.map((c) => <TextButton key={c.kind === 'concept' ? c.id : `${c.project?.rid ?? ''}:${c.file}`} type="button" title={c.title} onClick={() => go(routeOf(rid, c))}>{c.title}</TextButton>)}
    </span>
  )
}
