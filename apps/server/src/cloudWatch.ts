/**
 * 터미널에서 클라우드 대화가 열린 것을 알아본다 (명세 154). 앱이 넣는 명령(cloudLink.ts)이 claude의 앞뒤에 표시를 찍고,
 * 앞 표시와 뒤 표시 사이에 나온 주소만 앞 표시에 적힌 대화의 것으로 본다. 여러 대화가 셸 하나를 함께 써도, 사용자가 직접 연 클라우드 대화가 섞여도 바뀌지 않는다.
 * 명령을 치거나 실행하지 않는다: 보기만 한다
 */
import { plainOutput } from './terminal.js'

/** 표시는 터미널이 모르는 제어 글(OSC)이라 화면에 보이지 않는다. 번호는 쓰는 곳이 알려지지 않은 것으로 골랐다 */
const OSC = 7154
/** 표시를 찍는 셸 글. 되비친 명령 줄에는 \033이 글자 그대로 있어 표시로 읽히지 않는다 */
export const markCommand = (chat = ''): string => `printf '\\033]${OSC};${chat}\\007'`
// eslint-disable-next-line no-control-regex
const MARK = new RegExp(`\u001b\\]${OSC};([\\w-]*)\u0007`)
/** 번호 뒤의 ?까지 와야 다 온 것이다: 출력은 아무 데서나 나뉘어 오고, 줄이 바뀌어 잘릴 수도 있다 */
const OPENED = /https:\/\/claude\.ai\/code\/(session_\w{8,100})(?=\?)/
const KEEP = 4000

export interface CloudOpened { chat: string; session: string }

export class CloudWatch {
  /** 지금 도는 명령의 대화. 뒤 표시가 오거나 주소를 읽으면 비운다 */
  private chat: string | undefined
  private tail = ''

  /** 셸에 들어간 글. Ctrl-Z로 멈춘 명령은 뒤 표시를 찍지 못한 채 프롬프트로 돌아오므로 여기서 잊는다 */
  put(d: string): void {
    if (d === '\u001a') { this.chat = undefined; this.tail = '' }
  }

  /** 셸이 낸 글: 표시 사이에 클라우드 주소가 나왔으면 대화마다 한 번 돌려준다 */
  out(d: string): CloudOpened[] {
    const got: CloudOpened[] = []
    const look = (s: string) => {
      const session = this.chat && OPENED.exec(plainOutput(s))?.[1]
      if (!this.chat || !session) return
      got.push({ chat: this.chat, session })
      this.chat = undefined
    }
    this.tail += d
    for (let m = MARK.exec(this.tail); m; m = MARK.exec(this.tail)) {
      look(this.tail.slice(0, m.index))
      this.chat = m[1] || undefined
      this.tail = this.tail.slice(m.index + m[0].length)
    }
    look(this.tail)
    this.tail = this.tail.slice(-KEEP)
    return got
  }
}
