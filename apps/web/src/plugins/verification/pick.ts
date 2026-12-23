// 기계 검증 칸이 보이는 것: 세부정보에 연 블록 하나와 지금 보기 (명세 123). 이 화면에서만 쥐고, 다시 열면 목록에서 시작한다
import { findBlock, LIBRARY_RID } from '@rw/core'
import { isBlockTodo } from '@rw/core/plugins/verification'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useSyncExternalStore } from 'react'
import { approvedTexts, pairedCode, verificationAll, verificationList, type VerificationBlock } from '../../api/verification'
import { openRight, tiny } from '../../noteScreen'
import { qk } from '../../queries'
import type { Picked, Row } from './list'

export const useVerification = (rid: string, enabled = true) => useQuery({ queryKey: qk.verification(rid), queryFn: () => verificationList(rid), enabled })
/** 이 블록들이 참조하는 것까지 찾을 수 있는 블록. 이 프로젝트에 없는 참조가 있을 때만 라이브러리를 읽는다 (라이브러리의 것에는 rid가 붙는다) */
export function useWithShared(rid: string, own: readonly VerificationBlock[] | undefined, refs: readonly string[], doc: string): Row[] {
  const far = rid !== LIBRARY_RID && !!own && refs.some((r) => !findBlock(own, r, doc))
  const shared = useVerification(LIBRARY_RID, far).data?.blocks
  return useMemo(() => [...own ?? [], ...(far ? shared ?? [] : []).map((b): Row => ({ ...b, rid: LIBRARY_RID }))], [own, far, shared])
}
/** 라이브러리의 검증 코드를 둔 프로젝트. null = 고르지 않음 */
export const usePair = (enabled = true) => useQuery({ queryKey: qk.verificationPair, queryFn: pairedCode, enabled })
/** 이 블록의 검증 코드가 있는 프로젝트 */
export function useCodeRid(rid: string): string | null | undefined {
  const pair = usePair(rid === LIBRARY_RID).data
  return rid === LIBRARY_RID ? pair?.rid : rid
}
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
/** 세부정보에 연 블록과 그것이 있는 곳: 프로젝트의 노트에서도 끼워 넣은 라이브러리의 블록을 연다 */
export const usePickedAt = () => useSyncExternalStore(picked.subscribe, picked.get, picked.get)
export function usePicked(rid: string): Picked | null {
  const p = usePickedAt()
  return p?.rid === rid ? p.at : null
}
/** 오른쪽 칸을 열어 이 블록의 세부정보를 보인다 */
export function showBlock(rid: string, { doc, n, label }: Picked): void {
  picked.set({ rid, at: { doc, n, ...(label && { label }) } })
  view.set('detail')
  openRight('ext:verification')
}
