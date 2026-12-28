import { useEffect, useRef, useState } from 'react'
import { obj, store } from './store'

/**
 * 지난번에 본 뒤로 1절(계획)이 바뀌었나 (12/28). 에이전트는 사용자가 승인하기 전에 계획을 다시 낼 수 있다.
 * 작업 파일에는 칸을 더하지 않는다: 본 계획의 짧은 지문을 이 브라우저에만 남긴다. 없어지면 표시가 안 나올 뿐이다.
 */
const KEY = 'rw-task-plan-seen'
const MAX = 300
const read = () => store.get<Record<string, unknown>>(KEY, {}, obj)

/** 견주기만 하는 짧은 지문. 빈 글은 '' (처음 채운 계획은 바뀐 것이 아니다) */
export function planMark(text: string): string {
  const s = text.trim()
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return s && `${s.length}-${h.toString(36)}`
}

export function markPlanSeen(id: string, mark: string): void {
  const { [id]: old, ...rest } = read()
  if (old === mark) return
  store.set(KEY, Object.fromEntries([...Object.entries(rest), [id, mark]].slice(-MAX)))
}

/** changed = 지난번에 열어 본 계획과 다르다(이번에 여는 동안은 그대로 보인다). moved = 이 화면을 연 뒤에 바뀌었다. look = 지금 글을 보았다고 적는다 */
export function usePlanSeen(id: string, plan: string) {
  const mark = planMark(plan)
  const [first] = useState(() => { const v = read()[id]; return typeof v === 'string' && v ? v : mark })
  const opened = useRef(mark)
  useEffect(() => { markPlanSeen(id, mark) }, [id, mark])
  return { changed: !!first && first !== mark, moved: () => !!opened.current && opened.current !== mark, look: () => { opened.current = mark } }
}
