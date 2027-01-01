// 병합 창을 여는 곳. 창은 앱에 하나 있고(MergeHost.tsx) 화면은 파일만 넘긴다: 창 옆의 대화가 다시 노트와 파일을 그려, 화면이 창을 바로 불러오면 서로 물린다
import { useEffect, useRef } from 'react'
import type { MergeFile } from './mergeFile'

export interface Opening { files: MergeFile[]; /** 저장했거나 그냥 닫았을 때 */ onClose?(): void }

let show: ((o: Opening) => void) | null = null
export const hostMerge = (on: (o: Opening) => void): (() => void) => { show = on; return () => { if (show === on) show = null } }

/** 지금 화면에서 저장이 충돌해 멈춘 글들. 하나를 열면 나머지도 그 창에서 차례로 본다 */
const waiting = new Map<symbol, () => MergeFile | undefined>()

/** file = 충돌한 동안만 준다. 돌려주는 함수로 병합 창을 연다 */
export function useMergeWindow(file: MergeFile | undefined): ((onClose?: () => void) => void) | undefined {
  const now = useRef(file)
  now.current = file
  const on = !!file
  useEffect(() => {
    if (!on) return
    const id = Symbol('merge')
    waiting.set(id, () => now.current)
    return () => { waiting.delete(id) }
  }, [on])
  return file && ((onClose) => {
    const others = [...waiting.values()].flatMap((get) => get() ?? [])
    // 누른 글이 맨 앞이다 (Map은 처음 넣은 자리를 지킨다)
    show?.({ files: [...new Map([file, ...others].map((f) => [f.key, f])).values()], ...(onClose && { onClose }) })
  })
}
