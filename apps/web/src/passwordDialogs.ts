// 앱 비밀번호 창의 차례 (12/27 피드백): 창을 연 일은 저마다 끝(done)을 꼭 한 번 듣는다.
// - 자리는 둘: 일을 묻는 창(ask)과 그 위에 뜰 수 있는 정하기 · 바꾸기 · 잊었을 때의 창(mode). 자리가 차 있으면 뒤에 온 창은 기다린다.
//   앞 창을 갈음하지 않는다: 넣던 비밀번호와 Enter가 다른 일의 창으로 들어갈 수 있다.
// - 처리 중(busy)인 창은 취소로 끝내지 않는다: 서버에서는 될 수 있는 일을 취소로 알리게 된다.

export type Slot = 'ask' | 'mode'
export interface Entry<T> { id: number; what: T; busy: boolean }
export interface Shown<A, M> { ask?: Entry<A> | undefined; mode?: Entry<M> | undefined }
type Waiting<A, M> = { done(ok: boolean): void } & ({ slot: 'ask'; what: A } | { slot: 'mode'; what: M })

export function passwordDialogs<A, M>(draw: (s: Shown<A, M>) => void) {
  let now: Shown<A, M> = {}
  let waiting: Waiting<A, M>[] = []
  let last = 0
  const dones: Partial<Record<Slot, (ok: boolean) => void>> = {}
  /** 묻는 창은 정하는 창 아래에 새로 끼어들지도 않는다 */
  const free = (slot: Slot) => !now[slot] && !(slot === 'ask' && now.mode)
  const fill = () => {
    waiting = waiting.filter((w) => {
      if (!free(w.slot)) return true
      const id = ++last
      now = w.slot === 'ask' ? { ...now, ask: { id, what: w.what, busy: false } } : { ...now, mode: { id, what: w.what, busy: false } }
      dones[w.slot] = w.done
      return false
    })
    draw(now)
  }
  const add = (w: Waiting<A, M>) => { waiting.push(w); fill() }
  /** 그 자리의 창을 끝내고, 기다리던 창을 띄운다 */
  const end = (slot: Slot, ok: boolean) => {
    if (!now[slot]) return
    const done = dones[slot]
    now = { ...now, [slot]: undefined }
    delete dones[slot]
    fill()
    done?.(ok)
  }
  /** 취소 단추 · Esc · 바깥 누르기 · 화면이 바뀜. 처리 중이면 그대로 둔다 */
  const cancel = (slot: Slot) => { if (!now[slot]?.busy) end(slot, false) }
  return {
    ask: (what: A) => new Promise<boolean>((done) => { add({ slot: 'ask', what, done }) }),
    mode: (what: M) => new Promise<boolean>((done) => { add({ slot: 'mode', what, done }) }),
    end, cancel,
    busy: (slot: Slot, busy: boolean) => {
      const e = now[slot]
      if (!e) return
      now = { ...now, [slot]: { ...e, busy } }
      draw(now)
    },
    /** 화면이 바뀌었다: 기다리던 창은 띄우지 않고 취소로 끝낸다 */
    leave: () => {
      const gone = waiting
      waiting = []
      for (const w of gone) w.done(false)
      cancel('mode')
      cancel('ask')
    },
  }
}
