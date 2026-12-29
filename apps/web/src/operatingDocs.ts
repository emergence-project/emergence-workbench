// 운영 문서의 목록과 이름 (명세 158): 「규칙과 운영」, 연 글, 탭과 상단바가 같은 목록을 읽는다
import { useQuery } from '@tanstack/react-query'
import { api, type OperatingDocRow } from './api'
import { t } from './i18n'
import { cardDay } from './parts/cardParts'
import { qk } from './queries'

/** 운영 문서의 자리인가: workbench/operations/와 그 한 겹 폴더의 글 */
export const isOperatingDoc = (file: string): boolean => /^workbench\/operations\/(?:[^/]+\/)?[^/]+\.md$/.test(file)

/** 받은 제목. 탭 이름을 정하는 순수 함수(appCrumbs.ts tabTitle)가 읽는다 */
const titles = new Map<string, string>()
export const docTitle = (file: string): string | undefined => titles.get(file)
export const keepTitles = (docs: { file: string; title: string }[]): void => docs.forEach((d) => titles.set(d.file, d.title))

export const useOperatingDocs = (rid: string, enabled = true) => useQuery({
  queryKey: qk.operatingDocs(rid), enabled,
  queryFn: async () => { const got = await api.research(rid).operatingDocs(); keepTitles(got.docs); return got },
})

/** 마지막에 고친 이: 커밋하지 않은 고침은 이 앱에서 내가 쓴 것이다 (에이전트의 고침은 곧바로 커밋된다) */
export function lastEdit(d: Pick<OperatingDocRow, 'last' | 'mtime'>, now = new Date()): string {
  const agent = !d.last.uncommitted && !!d.last.commit?.authors.some((a) => a.agent)
  const day = (x: Date) => x.toLocaleDateString('sv'), at = day(new Date(d.last.uncommitted || !d.last.commit ? d.mtime : d.last.commit.at))
  const when = at === day(now) ? t('오늘', 'today') : at === day(new Date(now.getTime() - 86_400_000)) ? t('어제', 'yesterday') : cardDay(at, now)
  return `${agent ? t('에이전트', 'Agent') : t('나', 'Me')} · ${when}`
}
