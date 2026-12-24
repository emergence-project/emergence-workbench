import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { appDocsApi } from '../api'
import { ABOUT_PARTS } from '../aboutContent'
import { ABOUT_INDEX } from '../about/pages'
import { ABOUT_MD } from '../about/md'
import { lang } from '../i18n'
import { qk } from '../queries'
import { docsModel } from './model'

/** 규칙 셋은 머리말이 없고, 짝인 소개 글(source가 고정 사본 app-guide/를 가리킨다)이 한 줄 설명을 가진다 */
const PAIRED = new Map([...ABOUT_MD.values()].flatMap((m) => (m.source?.startsWith('app-guide/') && m.summary ? [[m.source.replace('app-guide/', '.agents/'), m.summary] as const] : [])))

/** 앱 문서의 글 목록. 왼쪽 목록과 가운데 화면이 같은 것을 읽는다 */
export function useDocs() {
  const query = useQuery({ queryKey: qk.appDocs, queryFn: appDocsApi.list, staleTime: 30_000 })
  const model = useMemo(() => docsModel({ list: query.data, index: ABOUT_INDEX, about: ABOUT_PARTS, lang, paired: PAIRED }), [query.data])
  return { query, list: query.data, model }
}
