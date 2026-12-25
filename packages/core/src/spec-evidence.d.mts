/** 근거가 진짜인지 보는 것: repo = 이 저장소(소문자 「주인/이름」, 모르면 null), merged = 이 저장소의 main에 합친 PR인가, has = 저장소에 있는 파일인가, points = 근거 줄이 가리키는 것이 모두 진짜인가 */
export interface RealEvidence { repo: string | null; merged(n: number): boolean; has(path: string): boolean; points(v: string, file: string): boolean }
export function realEvidence(v: string, real: Pick<RealEvidence, 'repo' | 'merged' | 'has'>, file?: string): boolean
/** main의 git 기록과 파일 목록으로 만든다. origin = 이 저장소의 git 주소: 모르면 PR의 주소는 세지 않는다 */
export function realFrom(merged: Iterable<number>, files: Iterable<string>, origin?: string | null): RealEvidence
