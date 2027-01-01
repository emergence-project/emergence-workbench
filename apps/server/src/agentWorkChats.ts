/**
 * 작업 설명을 대화 기록에 적고 읽는 곳 (12/23 명세 127 PR 2). 계산은 agentWork.ts에 있다.
 * - work_note (에이전트): 작업을 더하고 고치고, 말을 작업에 잇고, 「작업 아님」 · 「바뀐 것 없음」을 적는다. 대화 기록만 고친다.
 * - 차례 (사용자만): 화면에서 끌어 바꾼 차례를 적는다. 에이전트의 도구는 이 길을 부르지 못하고(routes/agentBoard.ts), work_note는 차례를 건드리지 않는다.
 * - 걸린 것은 앱이 다음에 보내는 말 뒤에 붙는다 (workTell → agentPrompts.ts promptFor). 이것 때문에 대화를 깨우지 않는다.
 * - 작업 현황에는 board의 work로 준다. 다른 컴퓨터의 대화는 그 컴퓨터가 계산해 올린 것(agentShare.ts workBoard)을 읽기만 한다:
 *   올린 사본의 글에는 표시(이어 가기 · 섞여 읽힘 · 줄 섬)와 상태가 없어 여기서 다시 세면 결과가 달라진다.
 * - 읽지 못하는 work 칸(다른 버전이 쓴 모양)은 덮어쓰지 않는다: 말을 보내도 그대로 두고, work_note와 차례 바꾸기는 거절한다.
 */
import type { ChatBoard } from '@rw/core/contract/agentBoard'
import { CENTRAL_RID, type Chat } from '@rw/core/contract/agentChats'
import { WORK_SKIPPED_MAX, WorkBoard, type WorkNote, type WorkNoteBody, type WorkNoted, type WorkOrderBody } from '@rw/core/contract/agentWork'
import { LIVE, now, rowOf, type SendBody, type Stored } from './agentChatsBase.js'
import { boardSelf, ownerOf } from './agentBoard.js'
import { CentralOpenChats } from './agentCentralOpen.js'
import { otherMachineChats } from './agentShare.js'
import { applyWorkNote, boardWork, linkChat, newNote, noteOf, setRank, tracksWork, userPlaced, workTell, type WorkEnv } from './agentWork.js'
import { WORK_BRIEF, WORK_TELL_HEAD } from './agentWorkText.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

export abstract class WorkChats extends CentralOpenChats {
  private workEnv(c: Stored): WorkEnv {
    // 자기 자신과 중앙은 맡은 대화가 될 수 없다
    return { dir: this.cwdOf(c), chat: (id) => { const k = id === c.id ? undefined : this.chats.get(id); return k && k.rid !== CENTRAL_RID ? ownerOf(k, this.chats) : undefined } }
  }

  protected override checkWork(c: Stored, work: string): void {
    if (!noteOf(c)?.items.some((x) => x.id === work)) throw new WorkbenchError(400, t(`작업 목록에 ${work}이(가) 없습니다`, `work: no such item in your work list (${work}). Add it with work_note first, or leave work out`))
  }
  /** 연 대화를 맡긴 작업에 잇는다. 그사이 작업이 목록에서 빠졌으면 잇지 않는다: 그 대화는 앱이 만든 줄로 보인다 */
  protected override linkWork(c: Stored, work: string, kid: { id: string; title: string }): void {
    const w = noteOf(c)
    if (!w || !linkChat(w, work, kid)) return
    c.work = w
    this.keepWork(c)
  }

  /** 작업 설명을 두는 대화의 work 칸의 사본 (없으면 지금부터 쓰기 시작한다: 그 전의 말은 세지 않는다). 고친 뒤 c.work에 넣는다: 도중에 거절되면 반쯤 고친 것이 남지 않게 */
  private noteFor(c: Stored): WorkNote {
    if (c.machine) throw new WorkbenchError(409, t('다른 컴퓨터의 대화는 여기서 고치지 않습니다', 'This conversation belongs to another computer'))
    if (!tracksWork(c)) throw new WorkbenchError(409, t('이 대화는 작업 목록을 두지 않습니다', 'This conversation keeps no work list'))
    return this.noteOr(c) ?? this.unread()
  }
  /** work 칸의 사본. 칸이 없으면 새 목록, 칸이 있는데 읽지 못하면 없음 (덮어쓰면 작업 목록과 사용자가 정한 차례가 사라진다) */
  private noteOr(c: Stored): WorkNote | undefined { return noteOf(c) ?? (c.work === undefined ? newNote(now()) : undefined) }
  private unread(): never { throw new WorkbenchError(409, t('이 대화의 작업 목록을 읽지 못했습니다 (다른 버전의 앱이 적은 모양입니다). 덮어쓰지 않았습니다', 'The work list of this conversation could not be read (another version of the app wrote it). It was not overwritten')) }

  /** work_note (MCP). 대화의 마지막 움직임 시각(updated)은 그대로 둔다: 에이전트의 다른 움직임이 이미 그 시각을 고친다 */
  workNote(id: string, b: WorkNoteBody): WorkNoted {
    const c = this.must(id), w = this.noteFor(c)
    const text = applyWorkNote(c, w, b, this.workEnv(c), now())
    c.work = w
    // 줄 선 말에 붙으려고 걸려 있던 알림은 지금 목록으로 다시 만든다 (방금 고친 것을 또 알리지 않게)
    if (c.workTell) { const tell = workTell(c, w, this.workEnv(c)); if (tell) c.workTell = tell; else delete c.workTell }
    this.keepWork(c)
    return { text, stale: boardWork(c, this.workEnv(c))?.stale ?? 0 }
  }
  /** 중앙 대화의 work_note (중앙의 도구는 대화 id를 모른다) */
  workNoteCentral(b: WorkNoteBody): WorkNoted {
    const c = this.central()
    if (!c) throw new WorkbenchError(404, t('중앙 대화가 없습니다', 'There is no central conversation'))
    return this.workNote(c.id, b)
  }

  /** 사용자가 정한 차례나 한 작업의 순위. 차례에서 없는 작업 id는 버린다. 다음에 보내는 말에 그 차례를 한 번 알린다 */
  workOrder(id: string, b: WorkOrderBody): ChatBoard {
    const c = this.must(id), w = this.noteFor(c)
    if ('rank' in b) {
      const item = w.items.find((x) => x.id === b.id)
      if (!item) throw new WorkbenchError(404, t('그 작업이 목록에 없습니다', 'That work item is not in the list'))
      setRank(item, b.rank)
      item.rankSet = true
    } else {
      const ids = new Set(w.items.map((x) => x.id))
      w.order = [...new Set(b.order)].filter((x) => ids.has(x))
    }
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

  /**
   * 다음에 보내는 말 뒤에 붙일 것을 대화에 걸어 둔다 (promptFor가 한 번 붙이고 지운다). 작업 설명을 처음 쓰는 대화는 지금부터 센다.
   * 도는 차례에 섞이거나 줄 서는 말에는 새로 걸지 않는다: 그 차례가 끝나기 전이라 에이전트가 아직 설명을 고칠 수 있다.
   * 이 기능 전에 세션을 연 대화(work 칸이 없는데 세션이 있다)는 여는 안내(WORK_BRIEF)를 받지 못했다: 그 안내를 이 말 뒤에 한 번 붙인다
   */
  private tellWork(c: Stored | undefined): void {
    if (!c || c.machine || !tracksWork(c)) return
    const first = c.work === undefined, w = this.noteOr(c)
    if (!w) return
    c.work = w
    if (first && c.sessionId) { c.workTell = `${WORK_TELL_HEAD}\n${WORK_BRIEF}`; return }
    if (LIVE.has(c.state)) return
    const tell = workTell(c, w, this.workEnv(c))
    if (tell) { c.workTell = tell; if (userPlaced(w)) w.orderTold = true } else delete c.workTell
  }
  override send(id: string, m: SendBody, prompt?: string): Chat {
    const c = this.chats.get(id)
    this.tellWork(c)
    const r = super.send(id, m, prompt)
    if (m.app && c) this.appSaid(c, m.text)
    return r
  }
  /** 앱이 쓴 글(SendBody app)은 내 말로 세지 않는다: 그 줄의 시각을 적어 둔다. 대화 글의 모양은 바꾸지 않는다 */
  private appSaid(c: Stored, text: string): void {
    const w = noteOf(c), it = [...c.items].reverse().find((x) => x.kind === 'user')
    if (!w || it?.kind !== 'user' || it.text !== text) return
    w.app = [...(w.app ?? []), it.at].slice(-WORK_SKIPPED_MAX)
    c.work = w
    this.write(c)
  }
  protected override start(c: Stored, m: SendBody, prompt?: string): void {
    this.tellWork(c)
    super.start(c, m, prompt)
  }

  override board(id: string): ChatBoard {
    const b = super.board(id), c = this.chats.get(id)
    if (c) { const work = boardWork(c, this.workEnv(c)); return work ? { ...b, work, self: boardSelf(c, this.chats.values(), this.boardMore()) } : b }
    // 다른 컴퓨터의 대화: 그 컴퓨터가 올릴 때 계산한 것을 읽기만 한다 (여기서 다시 세지 않는다). 모양이 다르면(다른 버전) 절을 보이지 않는다
    const f = otherMachineChats(this.shareDir).find((x) => x.row.id === id)
    const work = f?.workBoard === undefined ? undefined : WorkBoard.safeParse(f.workBoard)
    return work?.success ? { ...b, work: { ...work.data, readonly: true as const } } : b
  }
}
