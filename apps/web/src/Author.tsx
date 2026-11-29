import { Icon } from './icons'
import { agentName } from './taskView'

/** 쓴 이 이름: Claude가 쓴 기록 · 답은 이름 앞에 무채색 Claude 표시 (10/19 피드백 "무채색 로고". 주황은 내 차례에만).
 *  파일에 적힌 값(claude-code)이 아니라 화면 이름(Claude Code)으로 보인다 (11/29) */
export function Author({ by }: { by: string }) {
  return <>{/^claude/i.test(by) && <span className="ico agent-mark" aria-hidden>{Icon.claude}</span>}{agentName(by)}</>
}
