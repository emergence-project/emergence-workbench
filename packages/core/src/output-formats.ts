/**
 * 작업물의 형식 (명세 163): 여는 곳의 묶음과, 아래쪽의 「에이전트가 만드는 형식」.
 * 여는 곳: 설정 › 작업물의 「여는 곳」과 작업물 누르기가 함께 읽는다.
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

/** 에이전트가 만드는 것마다 고를 수 있는 형식. agent = 에이전트에게 맡김. 앱의 값은 화면 설정의 같은 이름의 칸, 프로젝트의 값은 research.yaml의 `output-formats:`에 kind 이름으로 있다 */
export const MADE_FORMATS = {
  makeReport: ['agent', 'md', 'tex', 'html', 'pdf'],
  makeTable: ['agent', 'csv', 'tsv'],
  makeFigure: ['agent', 'svg', 'png', 'tikz', 'pdf'],
  makeSlides: ['agent', 'html', 'tex'],
} as const
export type MadeKey = keyof typeof MADE_FORMATS
export const MADE_KEYS: readonly MadeKey[] = ['makeReport', 'makeTable', 'makeFigure', 'makeSlides']
/** research.yaml과 에이전트에게 쓰는 이름 */
export const MADE_NAMES = { makeReport: 'report', makeTable: 'table', makeFigure: 'figure', makeSlides: 'slides' } as const satisfies Record<MadeKey, string>
export type MadeName = (typeof MADE_NAMES)[MadeKey]
export type MadeFormats = { [K in MadeKey]: (typeof MADE_FORMATS)[K][number] }
/** 프로젝트가 고른 것만 (없는 칸은 앱 설정을 따름) */
export type ProjectFormats = { [K in MadeKey as (typeof MADE_NAMES)[K]]?: MadeFormats[K] }

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => list.find((x) => x === v)

/** research.yaml의 `output-formats:`에서 아는 칸과 값만 읽는다. 하나도 없으면 undefined */
export function projectFormats(raw: unknown): ProjectFormats | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const at = (name: MadeName): unknown => Reflect.get(raw, name)
  const report = oneOf(MADE_FORMATS.makeReport, at('report')), table = oneOf(MADE_FORMATS.makeTable, at('table'))
  const figure = oneOf(MADE_FORMATS.makeFigure, at('figure')), slides = oneOf(MADE_FORMATS.makeSlides, at('slides'))
  if (!report && !table && !figure && !slides) return undefined
  return { ...(report && { report }), ...(table && { table }), ...(figure && { figure }), ...(slides && { slides }) }
}

/** 도구 output_add의 설명에 넣는 말: 고른 것만 「report: tex, table: csv」. 모두 맡겼으면 빈 글 */
export function madeList(app: MadeFormats, project?: ProjectFormats): string {
  return MADE_KEYS.flatMap((k) => {
    const v = project?.[MADE_NAMES[k]] ?? app[k]
    return v === 'agent' ? [] : [`${MADE_NAMES[k]}: ${k === 'makeSlides' && v === 'tex' ? 'tex (beamer)' : v}`]
  }).join(', ')
}
