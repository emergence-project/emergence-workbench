import { conceptBaseName, conceptIdOfFile, conceptLinkTarget } from '@rw/core'
import { ConceptRow } from '@rw/core/contract/concepts'
import { scanConceptFiles } from './conceptFiles.js'
import type { ConceptIndex } from './conceptIndex.js'

/**
 * 옵시디언과 같이 파일 이름으로 잇기 (명세 86 PR 3, 86-3).
 * - resolveLink: [[폴더/파일 이름]]이 노트 경로와 꼭 맞으면 그 노트, 아니면 ConceptIndex.resolve (제목 > 다른 이름 > 파일 이름 순).
 * - linkTargetOf: [[링크]]에 쓸 이름. 파일 이름이고, 같은 파일 이름(대소문자 무시)의 노트가 또 있거나
 *   그 이름이 다른 노트의 제목 · 다른 이름이라 앱이 다른 노트로 읽으면 라이브러리 안 경로.
 */

export function resolveLink(index: ConceptIndex, name: string): ConceptRow | null {
  const bare = name.replace(/#.*$/, '').trim().replace(/\.md$/, '')
  const id = bare.includes('/') ? conceptIdOfFile(`${bare}.md`) : null
  // rows()는 제목 key로도 찾으니 id만 보는 list로
  const hit = id ? index.list({ ids: [id], limit: 1 }).items[0] : undefined
  // 목록 줄의 다른 칸은 뺀다
  return hit ? ConceptRow.strip().parse(hit) : index.resolve(name)
}

/** 색인 판마다 파일 이름(소문자) → 노트 수 */
const baseNames = new WeakMap<ConceptIndex, { at: number; count: Map<string, number> }>()

function sameBaseName(index: ConceptIndex, name: string): number {
  index.refresh()
  let seen = baseNames.get(index)
  if (seen?.at !== index.revision) {
    seen = { at: index.revision, count: new Map() }
    for (const n of scanConceptFiles(index.lib, index.skipDirs()).notes) {
      const k = conceptBaseName(n.id).toLowerCase()
      seen.count.set(k, (seen.count.get(k) ?? 0) + 1)
    }
    baseNames.set(index, seen)
  }
  return seen.count.get(name.toLowerCase()) ?? 0
}

export function linkTargetOf(index: ConceptIndex, id: string): string {
  const name = conceptLinkTarget(id, sameBaseName(index, conceptBaseName(id)) > 1)
  return name.includes('/') || resolveLink(index, name)?.id === id ? name : conceptLinkTarget(id, true)
}
