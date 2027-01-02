/** devWork.mjs의 타입. 설명은 그 파일에 있다 */
import type { GatheredWork } from '@rw/core'

/** git -C dir args. 던지지 않는다: 돌리지 못했거나 시간이 지났으면 code가 음수다 */
export type WorkGit = (dir: string, args: string[], o: { env: Record<string, string>; input?: string }) => Promise<{ code: number; out: string }>
export interface WorkPr { number: number; branch: string; oid?: string; trusted: boolean }

export function foldersInOrder(dirs: readonly string[], held?: readonly string[]): string[]
export function readStatus(out: string): { head: string | null; branch: string | null; dirty: string[] }
export interface KeptWork { known: Map<string, { code: number; out: string }>; open(main: string): string; /** 임시 폴더를 지우고 외운 답을 버린다 */ drop(): Promise<void> }
export function keepWork(): KeptWork
/** origin/main이 없으면 null */
export function gatherWork(o: {
  /** 이 저장소의 맨 위 폴더 */
  root: string
  /** 이 저장소의 다른 사본 (앱 폴더와 따로 둔 작업 폴더) */
  work?: string | undefined
  /** 앱 고치기 대화의 작업 폴더들이 있는 곳 */
  chats?: string | undefined
  git: WorkGit
  /** 기다리는 동안 작업 폴더를 먼저 읽는다 */
  prs: Promise<readonly WorkPr[]>
  /** 이때(ms) 뒤로 고친 일만 서로 견준다 */
  since: number
  /** 이때(ms)가 지나면 더 부르지 않고 모은 것만 cut: true로 준다 */
  until?: number
  /** 앱이 다음에 물을 때까지 들고 있는 것: 올리기만 한 브랜치와, 서로 합쳐 본 답 */
  memo?: Map<string, unknown>
  /** 앱이 이어 쓰는 임시 폴더와 git의 답. 없으면 한 번 쓰고 지운다 */
  kept?: KeptWork
}): Promise<GatheredWork | null>
