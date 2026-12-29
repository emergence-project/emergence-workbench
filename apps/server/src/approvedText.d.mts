/** approvedText.mjs의 타입. 설명은 그 파일에 있다 */
export interface ApprovalGit {
  /** main의 커밋이나 이름 */
  main: string
  /** git args. 실패하면 던진다 */
  read(args: string[]): Promise<string>
  /** 그 커밋의 글. 읽지 못하면 null */
  blobAt(commit: string, file: string): Promise<string | null>
}
/** updated = 글을 마지막으로 고친 날 (2026-12-25) */
type Of<T> = (file: string, text: string, updated: string | null) => Promise<T>

export const DOC_PR: string
export const COMPARED_FROM: string
export function sha256(s: string): string
export function sectionsSum(text: string): string
export function savedLine(p: string, text: string): string
export function approvedLine(p: string, sum: string): string
export function pressedApproval(git: ApprovalGit, file: string): Promise<boolean>
export function approvedTexts(git: ApprovalGit): Of<string | null>
export function seenTexts(git: ApprovalGit): Of<{ approvedText: string | null; comparedText: string | null }>
