import { useEffect, useRef } from 'react'

/**
 * 댓글을 보내면 차례가 바뀌어 카드가 목록의 다른 자리로 옮겨 가고, 방금 쓴 댓글이 화면 밖에 남았다 (12/28 피드백 03:24).
 * 이 카드에서 보낸 글이 목록에 들어오면 그 말풍선까지 내린다. says = 지금 달린 글의 수
 */
export function useShowSent(says: number) {
  const unit = useRef<HTMLDivElement>(null)
  const sent = useRef(false)
  useEffect(() => {
    if (!sent.current) return
    sent.current = false
    // 긴 답이 접힌 뒤의 높이로 내린다 (Clamp가 그린 뒤에 잰다)
    const frame = requestAnimationFrame(() => [...unit.current?.querySelectorAll('.kcard-thread-say') ?? []].at(-1)?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [says])
  /** 보내기를 감싼다: 보내지 못했으면 내리지 않는다 */
  const sending = async (send: () => Promise<boolean>) => {
    sent.current = true
    const ok = await send()
    if (!ok) sent.current = false
    return ok
  }
  return { unit, sending }
}
