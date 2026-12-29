/**
 * 작업물의 형식 묶음 (명세 163). 설정 › 작업물의 「여는 곳」과 작업물 누르기가 함께 읽는다.
 * 묶음마다 앱에서 열지(app) 이 컴퓨터의 다른 앱으로 열지(system) 고른다. 값은 화면 설정(ui-settings.ts)의 같은 이름의 칸에 있다.
 */
export const OPEN_GROUPS = {
  openText: ['md', 'txt'],
  openLatex: ['tex', 'tikz'],
  openTable: ['csv', 'tsv'],
  openWeb: ['html', 'htm'],
  openImage: ['svg', 'png', 'jpg', 'jpeg', 'gif', 'webp'],
  openPdf: ['pdf'],
  openData: ['json', 'jsonl', 'bib'],
} as const
export type OpenGroup = keyof typeof OPEN_GROUPS
export const OPEN_GROUP_KEYS: readonly OpenGroup[] = ['openText', 'openLatex', 'openTable', 'openWeb', 'openImage', 'openPdf', 'openData']

/** 앱에서만 여는 형식: 코드는 다른 앱으로 열면 실행될 수 있다 (app-openable.ts도 거절한다) */
export const APP_ONLY_FORMATS = ['py', 'js', 'ts', 'log'] as const

export const OPEN_PLACES = ['app', 'system'] as const

/** 확장자(점 없이, 소문자)의 묶음. 고르지 않는 형식(코드 · 앱이 그리지 못하는 것)이면 undefined */
export const openGroupOf = (ext: string): OpenGroup | undefined => OPEN_GROUP_KEYS.find((k) => OPEN_GROUPS[k].some((e) => e === ext))

/** 다른 컴퓨터와 맞추는 화면 설정에서 여는 곳을 뺀다: 어느 앱이 있는지는 컴퓨터마다 다르다 */
export function withoutOpenPlaces(ui: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ui).filter(([k]) => !(k in OPEN_GROUPS)))
}
