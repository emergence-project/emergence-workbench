// 오류로 끝난 차례를 앱 이력에 남기는 곳. appHistory.ts는 어디서나 부르는 잎이라, 대화 모듈을 부르는 거르기는 여기에 따로 둔다 (importCycles.test.ts)
import { apiLimitKind } from './agentApiLimit.js'
import { limitOf } from './agentBoard.js'
import { needsLogin } from './agentLastError.js'
import { noteError } from './appHistory.js'

/**
 * 에이전트가 오류로 끝낸 차례 (12/29): 프로세스는 살아 있어 비정상 종료가 아니지만, 대화에만 남아 되풀이되는지 알 수 없었다.
 * 사용자가 로그인하거나 한도가 풀리기를 기다리면 되는 것은 앱의 오류가 아니다
 */
export function noteFailedTurn(text: string, chat: string): void {
  if (needsLogin(text) || limitOf(text) || apiLimitKind(text) || text.includes('platform.claude.com')) return
  noteError({ kind: 'chat', title: text, text, chat })
}
