import { awaitsUserReview } from '@rw/core'
import { useProjectInfo, useRecords, useTaskScan } from './projectQueries'
import { splitJudge } from './taskView'
import { myTurnCount } from './turnCounts'
import { userTurnRecords } from './workRecords'

/**
 * 이 프로젝트의 「내 차례」 자료 (명세 59): 판단할 지시 · 확인만 남은 지시 · 에이전트가 물은 기록 · 검토할 문서와 그 수.
 * 현황 화면과 오른쪽 기록 칸이 같은 자료로 센다. 수는 myTurnCount (사이드바 기록 줄 · 기록 화면과 같은 셈)
 */
export function useMyTurn(rid: string, enabled = true) {
  const scan = useTaskScan(rid, enabled)
  const tasks = scan.data?.tasks
  const judge = tasks ? splitJudge(tasks) : { decide: [], confirm: [] }
  const reviews = (useProjectInfo(rid, enabled).data?.reviews ?? []).filter((r) => awaitsUserReview(r.status))
  const asks = userTurnRecords(useRecords(rid, enabled).data?.files ?? [])
  return { scan, tasks, decide: judge.decide, confirm: judge.confirm, asks, reviews, count: myTurnCount({ ask: asks.length, task: judge.decide.length, review: reviews.length }) }
}
