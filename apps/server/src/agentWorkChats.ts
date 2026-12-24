/**
 * 작업 설명을 대화 기록에 적고 읽는 곳 (12/23 명세 127 PR 2). 계산은 agentWork.ts에 있다.
 * - work_note (에이전트): 작업을 더하고 고치고, 말을 작업에 잇고, 「작업 아님」 · 「바뀐 것 없음」을 적는다. 대화 기록만 고친다.
 * - 차례 (사용자만): 화면에서 끌어 바꾼 차례를 적는다. 에이전트의 도구는 이 길을 부르지 못하고(routes/agentBoard.ts), work_note는 차례를 건드리지 않는다.
 * - 걸린 것은 앱이 다음에 보내는 말 뒤에 붙는다 (workTell → agentPrompts.ts promptFor). 이것 때문에 대화를 깨우지 않는다.
 * - 작업 현황에는 board의 work로 준다. 다른 컴퓨터의 대화는 올라온 사본(agentShare.ts)에서 읽기만 한다.
 */
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import type { Chat } from '@rw/core/contract/agentChats'
import type { WorkNote, WorkNoteBody, WorkNoted, WorkOrderBody } from '@rw/core/contract/agentWork'
import { now, rowOf, type SendBody, type Stored } from './agentChatsBase.js'
import { CentralOpenChats } from './agentCentralOpen.js'
import { otherMachineChats } from './agentShare.js'
import { applyWorkNote, boardWork, newNote, noteOf, tracksWork, workTell, type WorkEnv } from './agentWork.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export abstract class WorkChats extends CentralOpenChats {
  private workEnv(c: Stored): WorkEnv { return { dir: this.cwdOf(c) } }

  /** 작업 설명을 두는 대화의 work 칸의 사본 (없으면 지금부터 쓰기 시작한다: 그 전의 말은 세지 않는다). 고친 뒤 c.work에 넣는다: 도중에 거절되면 반쯤 고친 것이 남지 않게 */
  private noteFor(c: Stored): WorkNote {
    if (c.machine) throw new WorkbenchError(409, t('다른 컴퓨터의 대화는 여기서 고치지 않습니다', 'This conversation belongs to another computer'))
    if (!tracksWork(c)) throw new WorkbenchError(409, t('이 대화는 작업 설명을 두지 않습니다', 'This conversation keeps no work description'))
    return noteOf(c) ?? newNote(now())
  }

  /** work_note (MCP). 대화의 마지막 움직임 시각(updated)은 그대로 둔다: 에이전트의 다른 움직임이 이미 그 시각을 고친다 */
  workNote(id: string, b: WorkNoteBody): WorkNoted {
    const c = this.must(id), w = this.noteFor(c)
    const text = applyWorkNote(c, w, b, this.workEnv(c), now())
    c.work = w
    this.keepWork(c)
    return { text, stale: boardWork(c, this.workEnv(c))?.stale ?? 0 }
  }
  /** 중앙 대화의 work_note (중앙의 도구는 대화 id를 모른다) */
  workNoteCentral(b: WorkNoteBody): WorkNoted {
    const c = this.central()
    if (!c) throw new WorkbenchError(404, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.workNote(c.id, b)
  }

  /** 사용자가 정한 차례. 없는 작업 id는 버린다. 다음에 보내는 말에 그 차례를 한 번 알린다 */
  workOrder(id: string, b: WorkOrderBody): ChatBoard {
    const c = this.must(id), w = this.noteFor(c)
    const ids = new Set(w.items.map((x) => x.id))
    w.order = [...new Set(b.order)].filter((x) => ids.has(x))
    delete w.orderTold
    c.work = w
    this.keepWork(c)
    return this.board(id)
  }

  /** 대화 파일에 적고 화면에 알린다 (작업 현황은 대화 목록의 알림으로 다시 받는다). updated는 고치지 않는다: 차례를 바꾼 것은 대화가 움직인 것이 아니다 */
  private keepWork(c: Stored): void {
    this.write(c)
    this.deps.notify(rowOf(c))
  }

  /** 다음에 보내는 말 뒤에 붙일 것을 대화에 걸어 둔다 (promptFor가 한 번 붙이고 지운다). 작업 설명을 처음 쓰는 대화는 지금부터 센다 */
  private tellWork(c: Stored | undefined): void {
    if (!c || c.machine || !tracksWork(c)) return
    const w = noteOf(c) ?? newNote(now())
    c.work = w
    const tell = workTell(c, w, this.workEnv(c))
    if (tell) { c.workTell = tell; if (w.order?.length) w.orderTold = true } else delete c.workTell
  }
  override send(id: string, m: SendBody, prompt?: string): Chat {
    this.tellWork(this.chats.get(id))
    return super.send(id, m, prompt)
  }
  protected override start(c: Stored, m: SendBody, prompt?: string): void {
    this.tellWork(c)
    super.start(c, m, prompt)
  }

  override board(id: string): ChatBoard {
    const b = super.board(id), c = this.chats.get(id)
    if (c) { const work = boardWork(c, this.workEnv(c)); return work ? { ...b, work } : b }
    // 다른 컴퓨터의 대화: 올라온 사본에서 읽기만 (그 컴퓨터의 파일은 여기 없으니 명세 · 작업 노트가 바뀌었는지는 보지 않는다)
    const f = otherMachineChats(this.shareDir).find((x) => x.row.id === id)
    const work = f?.work === undefined ? undefined : boardWork({ ...f.row, items: f.items, work: f.work }, {}, { readonly: true })
    return work ? { ...b, work } : b
  }
}
