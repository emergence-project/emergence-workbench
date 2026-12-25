import { AboutRailCount, aboutRailRoute } from '../AboutPage'
import type { AppDocs } from '../api'
import { countBadge } from '../format'
import { t } from '../i18n'
import { qk, queryClient } from '../queries'
import { useRuleAsks } from '../ResearchTables'
import type { Route } from '../router'
import { docTurns, turnCount, useDocTurns } from './turns'

/** 레일의 앱 문서 버튼: 내 차례(주황, 명세 133 C7 · C34)는 문서 홈 · 왼쪽 문서 홈 줄의 수와 같다. 결정을 기다리는 규칙 · 실험은 이 수에 더하지 않고 풍선말에만 적는다:
 *  그 수는 왼쪽 「앱 소개」 줄과 알림 종에 따로 있다. 내 차례가 없으면 소개의 수(결정을 기다리는 규칙 · 실험, 없으면 확인 전인 절의 옅은 수) */
export function DocsRailCount() {
  const docs = turnCount(useDocTurns()), asks = useRuleAsks().length
  if (!docs) return <AboutRailCount />
  const title = [t(`앱 문서의 내 차례 ${docs}`, `Your turn in App docs: ${docs}`), asks && t(`결정을 기다리는 규칙 · 실험 ${asks}`, `Rules or experiments awaiting a decision: ${asks}`)].filter(Boolean).join(' · ')
  return <span {...countBadge(docs)} data-ui="앱 문서 내 차례 수" title={title} />
}
/** 수가 가리키는 곳으로 연다: 문서 홈의 「내 차례」, 없으면 소개의 확인할 곳 */
export const docsRailRoute = (): Route => (docTurns(queryClient.getQueryData<AppDocs>(qk.appDocs)).length ? { page: 'docs' } : aboutRailRoute())
