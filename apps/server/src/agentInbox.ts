// 에이전트 대화의 지시 줄 (agentChats.ts에서 나눔, 11/9 구조 래칫)

/** 차례 사이에 지시를 넘기는 줄. close하면 남은 것을 다 읽은 뒤 끝난다 */
export class Inbox<T> implements AsyncIterable<T> {
  private items: T[] = []
  private wake?: () => void
  closed = false
  /** 도는 차례가 바로 받는다 (acpSteer.ts). true면 줄에 넣지 않는다 */
  take?: (x: T) => boolean
  push(x: T): boolean {
    if (this.closed) return false
    if (this.take?.(x)) return true
    this.items.push(x)
    this.ping()
    return true
  }
  /** 도는 차례가 받지 못한 것을 줄 앞에 되돌린다 (닫힌 뒤에도: 앱이 꺼내 다음에 보낸다) */
  unshift(xs: readonly T[]): void { this.items.unshift(...xs); this.ping() }
  close(): void { this.closed = true; this.ping() }
  /** 아직 읽지 않은 수 */
  get size(): number { return this.items.length }
  /** 읽지 않고 남은 것을 꺼낸다 */
  drain(): T[] { return this.items.splice(0) }
  /** 읽지 않고 남은 것 (꺼내지 않는다) */
  peek(): readonly T[] { return this.items }
  private ping(): void { const w = this.wake; this.wake = undefined; w?.() }
  async *[Symbol.asyncIterator](): AsyncIterator<T> {
    for (;;) {
      const x = this.items.shift()
      if (x !== undefined) { yield x; continue }
      if (this.closed) return
      await new Promise<void>((r) => { this.wake = r })
    }
  }
}

/**
 * 실행기(Claude Code)에 넘겼지만 에이전트가 아직 읽지 않은 지시 (11/19 "중앙 대화에 보낸 글 누락").
 * SDK는 일하는 중에 넘긴 지시를 inbox에서 곧바로 가져가 제 줄에 둔다. 그래서 그 차례를 멈추거나 실패해 닫으면
 * inbox에는 남은 것이 없는데 지시는 읽히지 않고 사라졌다. 넘길 때 uuid를 붙이고, 주 에이전트의 답이 그 uuid를
 * 읽었다고 알리면(user_message_uuids) 지운다. 닫힐 때 남은 것을 앱이 「다음에 보냄」으로 되돌린다.
 * 사용자의 말로 연 차례는 첫 답에만 uuid를 붙인다. 그 차례가 일하는 중에 읽은 지시는 차례 끝의 결과에만 적혀 온다(sdk.d.ts의 user_message_uuids).
 * 그래서 잘 끝난 결과도 읽는다: 답만 보던 때에는 이미 답한 말이 남아, 에이전트를 닫을 때 새 차례로 한 번 더 갔다 (1/2 피드백).
 * 실패하거나 멈춘 차례의 결과는 읽지 않는다: 답하지 못한 말일 수 있어 「다음에 보냄」으로 되돌린다.
 * 답에 uuid를 붙이지 않는 옛 Claude Code면(한 번도 본 적 없으면) 아무것도 되돌리지 않는다 (같은 지시를 두 번 보내지 않게).
 */
export class Unread<T, U extends string = string> {
  private sent = new Map<string, { uuid: U; turn: T }>()
  private stamped = false
  /** 넘기는 지시 하나와 거기 붙인 uuid */
  add(turn: T, uuid: U): void { this.sent.set(uuid, { uuid, turn }) }
  /** 주 에이전트의 답이 읽었다고 알린 지시들 */
  read(uuids: readonly string[]): void {
    if (!uuids.length) return
    this.stamped = true
    for (const u of uuids) this.sent.delete(u)
  }
  clear(): void { this.sent.clear() }
  /** 앱이 다시 켜져도 남게 적어 둘 것 (명세 162) */
  get kept(): { sent: { uuid: U; turn: T }[]; stamped: boolean } { return { sent: [...this.sent.values()], stamped: this.stamped } }
  restore(k: { sent: readonly { uuid: U; turn: T }[]; stamped: boolean }): void { for (const x of k.sent) this.sent.set(x.uuid, x); this.stamped = k.stamped }
  /** 읽히지 않은 지시 (넘긴 차례대로) */
  left(): T[] {
    return this.stamped ? [...this.sent.values()].map((x) => x.turn) : []
  }
}
