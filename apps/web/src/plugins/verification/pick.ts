// 기계 검증 칸이 보이는 것: 세부정보에 연 블록 하나와 지금 보기 (명세 123). 이 화면에서만 쥐고, 다시 열면 목록에서 시작한다
import { isBlockTodo } from '@rw/core/plugins/verification'
import { useQuery } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { approvedTexts, verificationAll, verificationList, type VerificationBlock } from '../../api/verification'
import { openRight, tiny } from '../../noteScreen'
import { qk } from '../../queries'
import type { Picked } from './list'

export const useVerification = (rid: string, enabled = true) => useQuery({ queryKey: qk.verification(rid), queryFn: () => verificationList(rid), enabled })
/** 범위를 「모두」로 바꾼 때만 읽는다 */
export const useAllVerification = (enabled: boolean) => useQuery({ queryKey: qk.verificationAll, queryFn: verificationAll, enabled })
/** 승인한 뒤 바뀐 블록마다 승인한 때의 글. 「다시 확인」일 때만 읽는다 */
export function useApproved(rid: string, { state, claim }: VerificationBlock) {
  const q = useQuery({ queryKey: qk.verificationApproved(rid, claim?.task ?? '', claim?.id ?? ''), queryFn: () => approvedTexts(rid, claim?.task ?? '', claim?.id ?? ''), enabled: state === 'recheck' && !!claim })
  return state === 'recheck' ? q : { data: undefined, error: null }
}
/** 버튼과 줄에 붙는 수: 이 프로젝트에서 사용자가 볼 블록 */
export const useTodoCount = (rid: string, enabled: boolean): number => useVerification(rid, enabled).data?.blocks.filter((b) => isBlockTodo(b.state)).length ?? 0

export type PaneView = 'list' | 'detail'
const picked = tiny<{ rid: string; at: Picked } | null>(null)
const view = tiny<PaneView>('list')
export const usePaneView = () => useSyncExternalStore(view.subscribe, view.get, view.get)
export const setPaneView = (v: PaneView) => view.set(v)
export function usePicked(rid: string): Picked | null {
  const p = useSyncExternalStore(picked.subscribe, picked.get, picked.get)
  return p?.rid === rid ? p.at : null
}
/** 오른쪽 칸을 열어 이 블록의 세부정보를 보인다 */
export function showBlock(rid: string, { doc, n, label }: Picked): void {
  picked.set({ rid, at: { doc, n, ...(label && { label }) } })
  view.set('detail')
  openRight('ext:verification')
}
