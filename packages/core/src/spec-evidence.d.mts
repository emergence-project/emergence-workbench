/** 근거가 진짜인지 보는 것: merged = 이 저장소의 main에 합친 PR인가, has = 저장소에 있는 파일이나 폴더인가, points = 근거 줄이 가리키는 것이 모두 진짜인가 */
export interface RealEvidence { merged(n: number): boolean; has(path: string): boolean; points(v: string, file: string): boolean }
export function realEvidence(v: string, real: Pick<RealEvidence, 'merged' | 'has'>, file?: string): boolean
/** main의 git 기록과 파일 목록으로 만든다 */
export function realFrom(merged: Iterable<number>, files: Iterable<string>): RealEvidence
