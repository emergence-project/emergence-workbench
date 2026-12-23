// 프로젝트의 노트에 있는 블록 (명세 123): 끼워 넣은 블록을 그리고, 원래 블록으로 가고, 다른 노트의 블록을 고를 때 함께 쓴다
import { LIBRARY_RID } from '@rw/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { docsApi, type DocBlock } from './api'
import { msKey, setSession } from './blockSession'
import { qk } from './queries'
import { go, parseRoute } from './router'

/** 끼워 넣은 블록과 참조가 쓰는 모양 (참조 줄은 이 노트의 것만 쓰므로 싣지 않는다). rid = 그 블록이 있는 곳 (프로젝트이거나 LIBRARY_RID) */
export type FoundBlock = DocBlock & { rid: string; refs: string[]; from: number; to: number }
const placed = (rid: string) => (b: DocBlock): FoundBlock => ({ ...b, rid, refs: [], from: 0, to: 0 })

/** 이 프로젝트의 블록과, 그 뒤에 라이브러리의 블록. 같은 이름표가 있으면 프로젝트의 것이 먼저다. 라이브러리가 없으면 프로젝트의 것만 */
export function useProjectBlocks(rid: string | undefined): FoundBlock[] | undefined {
  const own = useQuery({ queryKey: qk.blocks(rid ?? ''), queryFn: () => docsApi(rid!).blocks(), enabled: !!rid }).data
  const shared = useQuery({ queryKey: qk.blocks(LIBRARY_RID), queryFn: () => docsApi(LIBRARY_RID).blocks(), enabled: !!rid && rid !== LIBRARY_RID, retry: false })
  // 라이브러리를 읽는 동안 끼워 넣은 블록을 「찾을 수 없음」으로 보이지 않게 기다린다
  const ready = rid === LIBRARY_RID || !shared.isPending
  return useMemo(() => own && rid && ready ? [...own.map(placed(rid)), ...(rid === LIBRARY_RID ? [] : shared.data ?? []).map(placed(LIBRARY_RID))] : undefined, [own, rid, ready, shared.data])
}

/** 원래 블록이 있는 노트를 열고 그 블록으로 내려간다 (본문 찾기와 같은 길). 개념노트는 프로젝트에서 보고 있으면 그 프로젝트 안에서 연다 */
export function openBlock(rid: string, b: Pick<DocBlock, 'doc' | 'key' | 'line' | 'title' | 'kind'>): void {
  setSession(msKey(rid, rid === LIBRARY_RID ? b.doc : b.key), { reveal: { file: b.doc, line: b.line, word: b.title || b.kind, nonce: Date.now() } })
  if (rid !== LIBRARY_RID) return go({ page: 'part', rid, file: b.doc })
  const at = parseRoute(location.hash)
  go('rid' in at && at.rid && at.rid !== LIBRARY_RID ? { page: 'concept', rid: at.rid, id: b.doc } : { page: 'library', topic: b.doc })
}
