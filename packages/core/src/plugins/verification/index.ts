/** 기계 검증 확장의 이름표와 블록 상태 계산 (명세 123, 서버 · 화면이 함께 읽는다) */
import type { PluginManifest } from '../manifest.js'
import type { Claim, TaskV2 } from '../../contract/tasks.js'

export const VERIFICATION_MANIFEST: PluginManifest = {
  id: 'verification',
  name: { ko: '기계 검증', en: 'Machine verification' },
  summary: { ko: '노트의 정리와 정의를 모아, 확인할 것과 상태를 한 화면에서 보기', en: 'Lists the theorems and definitions in your notes with their verification status' },
  version: '0.1.0',
  minApp: '0.1.0',
  stage: 'experiment',
  installedByDefault: false,
  reads: [{ ko: '프로젝트의 노트에 있는 블록, 작업의 주장과 판정, git 이력', en: "Blocks in the project's notes, claims and verdicts in tasks, and git history" }],
  about: { part: 'project', anchor: 'verification' },
  contributes: { places: [
    { where: 'sidebar-row', label: { ko: '프로젝트 사이드바 › 기계 검증', en: 'Project sidebar › Machine verification' } },
    { where: 'rail-pane', label: { ko: '오른쪽 레일 › 기계 검증', en: 'Right rail › Machine verification' } },
    { where: 'block-bar', label: { ko: '노트 › 블록의 제목 띠와 ⋯ 메뉴', en: "Note › a block's title bar and ⋯ menu" } },
  ] },
}

/**
 * 블록의 상태. 저장하지 않고 블록을 가리키는 작업의 주장에서 읽을 때마다 계산한다. 앞의 셋이 사용자의 할 일이고, 차례가 상태 열의 정렬 차례다.
 * judge 판정 대기 · recheck 다시 확인 · counterexample 반례 있음 · revise 고칠 것 · checking 검증 중 · none 검증 전 · paused 멈춤 · approved 승인 · false 성립하지 않음
 */
export const BLOCK_STATES = ['judge', 'recheck', 'counterexample', 'revise', 'checking', 'none', 'paused', 'approved', 'false'] as const
export type BlockState = (typeof BLOCK_STATES)[number]
export const isBlockTodo = (s: BlockState): boolean => s === 'judge' || s === 'recheck' || s === 'counterexample'

type StateClaim = Pick<Claim, 'verdict' | 'negative' | 'evidence'>
/** 주장 하나로 본 블록의 상태. changed = 승인한 뒤 근거가 바뀜(지문 비교). 닫은 작업의 판정하지 않은 주장은 할 일이 아니다 */
export function blockState(c: StateClaim | undefined, { changed = false, closed }: { changed?: boolean; closed?: NonNullable<TaskV2['closed']>['kind'] } = {}): BlockState {
  switch (c?.verdict) {
    case 'approve': return changed ? 'recheck' : c.negative ? 'false' : 'approved'
    case 'send-back': return closed ? 'none' : 'revise'
    case 'pause': return 'paused'
    case 'discard': return 'none'
    case 'reject': return 'false'
    case undefined: break
  }
  if (!c) return 'none'
  if (closed) return closed === 'pause' ? 'paused' : 'none'
  return c.negative ? 'counterexample' : c.evidence.length ? 'judge' : 'checking'
}

/** 지금 맡길 수 있는가: 맡긴 적이 없거나 폐기했거나, 맡은 작업을 닫아 이어 갈 곳이 없다. 열린 작업의 주장은 그 작업에서 의견으로 이어 간다 */
export const canHandOver = (s: BlockState, closed: boolean): boolean => s === 'none' || (closed && (s === 'paused' || s === 'recheck'))

export interface LinkedClaim { task: string; claim: Claim }
/** 이름표마다 지금 볼 주장 하나: 나중 작업의 나중 주장. 새 주장으로 바뀐 것과 폐기한 것은 뺀다 */
export function claimsByBlock(tasks: readonly { id: string; created: string; v2?: Pick<TaskV2, 'claims'> | undefined }[]): Map<string, LinkedClaim> {
  const out = new Map<string, LinkedClaim>()
  for (const t of [...tasks].sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id))) {
    for (const claim of t.v2?.claims ?? []) if (claim.block && !claim.replacedBy && claim.verdict !== 'discard') out.set(claim.block, { task: t.id, claim })
  }
  return out
}

/** 찾는 글의 낱말이 모두 제목 · 내용 · 태그(개념노트의 다른 이름도) · 조건 · Lean 이름에 있는 블록. 화면과 에이전트가 같은 것을 찾는다 */
export function findBlocks<T extends { title: string; body: string; tags: string[]; condition?: string | undefined; lean?: { name: string } | undefined }>(blocks: readonly T[], q: string, tagNames: Readonly<Record<string, readonly string[]>> = {}): T[] {
  const words = q.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return [...blocks]
  return blocks.filter((b) => {
    const text = [b.title, b.body, b.condition ?? '', b.lean?.name ?? '', ...b.tags, ...b.tags.flatMap((x) => tagNames[x] ?? [])].join('\n').normalize('NFC').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}
