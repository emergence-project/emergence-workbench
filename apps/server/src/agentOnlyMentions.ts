/**
 * 앱이 맡는 명령(agentPolicy.ts APP_OWNED)의 낱말이 줄에 있어도, 그 일을 실행하지 않는 것이 분명한 줄인가 (12/26, 순수 함수).
 * 막을 꼴을 적지 않고 풀 꼴만 적은 닫힌 목록이다. 읽지 못한 줄은 분명하지 않은 것이라 풀지 않는다:
 * 로컬 원격으로 올리기(git push . …)처럼 로그인 없이 되는 일이 있어, 격리가 로그인 정보를 가리는 것은 푸는 근거가 되지 못한다.
 */
import { stateOnlyCommand } from '@rw/core'

/**
 * 글을 적어 하는 커밋 하나뿐인 줄 (앞에 git add 하나까지). 커밋 글은 셸이 아무것도 펼치지 않는 따옴표 안에만 둔다:
 * 큰따옴표 안의 $ · ` · \ · ! 와, 따옴표 뒤에 바로 붙은 글은 받지 않는다. 따옴표 밖의 줄바꿈도 받지 않는다
 */
const PLAIN_COMMIT = /^[ \t]*(?:git[ \t]+add(?:[ \t]+[\w./-]+)+[ \t]*&&[ \t]*)?git[ \t]+commit(?:[ \t]+(?:-q|-a|--quiet|--all|-(?:q|a)?m[ \t]+(?:'[^']*'|"[^"$`\\!]*")))+[ \t]*$/

/**
 * 치환 글자: 작은따옴표 안에 있어도 받지 않는다. 셸의 내장 명령이 인자를 수식으로 다시 읽으며 돌린다
 * (zsh 에서 printf -v 'b[$(명령)]' x 가 그 명령을 돌리는 것을 확인했다)
 */
const SUBSTITUTES = /`|\$[({[]/

/** 상태만 보는 명령의 닫힌 목록(중앙이 격리 없이 쓰는 stateOnlyCommand)이거나, 글을 적은 커밋 */
export const onlyMentions = (cmd: string): boolean => PLAIN_COMMIT.test(cmd) || (!SUBSTITUTES.test(cmd) && stateOnlyCommand(cmd) === 'ok')
