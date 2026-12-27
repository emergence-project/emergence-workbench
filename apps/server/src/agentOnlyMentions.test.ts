// 중괄호 펼침이 든 줄 (12/27 독립 검토). 판정 함수만 부른다 (명령을 돌리지 않는다)
import { describe, expect, it } from 'vitest'
import { stateOnlyCommand } from '@rw/core'
import { onlyMentions } from './agentOnlyMentions.js'

/** 셸이 펼치면 옵션이나 하위 명령이 되는 꼴 */
const BRACED = [
  'find . -{exec,x} git push . \\;', "find . -e{xec,xecdir} cat 'git push' \\;", 'find . -name x -{ok,print} git push \\;', 'find . {-exec,git,push,.} \\;',
  "rg --pr{e,x}=sh 'git push'", '{git,push}', 'git{,x} push', 'git {push,.}', "git log {--grep,a} 'git push'",
]

describe('중괄호 펼침', () => {
  it('공용 목록(stateOnlyCommand)이 이미 받지 않는다', () => {
    for (const c of BRACED) expect(stateOnlyCommand(c), c).toBe('no')
  })
  it('말하기만 하는 줄로 보지 않는다', () => {
    for (const c of BRACED) expect(onlyMentions(c), c).toBe(false)
  })
  it('공용 목록이 글로만 보는 자리(echo · grep)도 여기서는 받지 않는다', () => {
    for (const c of ['echo {git,push}', "grep 'a{1,2} git push' f"]) expect(onlyMentions(c), c).toBe(false)
  })
  it('중괄호가 없으면 받고, 커밋 글의 중괄호는 따옴표 안이라 받는다', () => {
    for (const c of ["find . -name 'git push'", "rg 'git push' docs", 'git commit -m "git push {a,b}"']) expect(onlyMentions(c), c).toBe(true)
  })
})
