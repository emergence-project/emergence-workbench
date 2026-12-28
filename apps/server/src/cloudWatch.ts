/**
 * 터미널에서 클라우드 대화가 열린 것을 알아본다 (명세 154): 앱이 넣은 명령(cloudLink.ts)이 그 셸에 들어간 뒤, 출력에 나온 대화 주소를 그 대화의 것으로 본다.
 * 셸마다 하나를 둔다. 명령을 치거나 실행하지 않는다: 보기만 한다
 */
import { plainOutput } from './terminal.js'

/** 앱이 넣는 명령이 읽는 글의 폴더 이름 (cloudLink.ts). 이것으로 어느 대화의 명령인지 안다 */
export const SEND_DIR = 'cloud-send'
const PUT = new RegExp(`/${SEND_DIR}/([\\w-]+)\\.txt`, 'g')
/** 번호 뒤의 ?까지 와야 다 온 것이다: 출력은 아무 데서나 나뉘어 오고, 줄이 바뀌어 잘릴 수도 있다 */
const OPENED = /https:\/\/claude\.ai\/code\/(session_\w{8,100})(?=\?)/
const KEEP = 4000

export class CloudWatch {
  private chat: string | undefined
  private tail = ''

  /** 셸에 들어간 글: 앱의 명령이면 그 대화를 기억하고, Ctrl-C면 잊는다 */
  put(d: string): void {
    const id = [...d.matchAll(PUT)].at(-1)?.[1]
    if (id) { this.chat = id; this.tail = '' } else if (d === '\u0003') this.chat = undefined
  }

  /** 셸이 낸 글: 기억한 대화의 클라우드 주소가 나왔으면 한 번 돌려준다 */
  out(d: string): { chat: string; session: string } | undefined {
    if (!this.chat) return undefined
    this.tail = (this.tail + d).slice(-KEEP)
    const session = OPENED.exec(plainOutput(this.tail))?.[1]
    if (!session) return undefined
    const chat = this.chat
    this.chat = undefined
    this.tail = ''
    return { chat, session }
  }
}
