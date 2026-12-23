// 프로젝트의 노트에 있는 블록 (명세 123): 끼워 넣은 블록을 그리고, 원래 블록으로 가고, 다른 노트의 블록을 고를 때 함께 쓴다
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { docsApi, type DocBlock } from './api'
import { msKey, setSession } from './blockSession'
import { qk } from './queries'
import { go } from './router'

/** 끼워 넣은 블록과 참조가 쓰는 모양 (참조 줄은 이 노트의 것만 쓰므로 싣지 않는다) */
export type FoundBlock = DocBlock & { refs: string[]; from: number; to: number }

export function useProjectBlocks(rid: string | undefined): FoundBlock[] | undefined {
  const { data } = useQuery({ queryKey: qk.blocks(rid ?? ''), queryFn: () => docsApi(rid!).blocks(), enabled: !!rid })
  return useMemo(() => data?.map((b) => ({ ...b, refs: [], from: 0, to: 0 })), [data])
}

/** 원래 블록이 있는 노트를 열고 그 블록으로 내려간다 (본문 찾기와 같은 길) */
export function openBlock(rid: string, b: Pick<DocBlock, 'doc' | 'key' | 'line' | 'title' | 'kind'>): void {
  setSession(msKey(rid, b.key), { reveal: { file: b.doc, line: b.line, word: b.title || b.kind, nonce: Date.now() } })
  go({ page: 'part', rid, file: b.doc })
}
