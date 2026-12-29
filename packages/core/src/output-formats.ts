/**
 * 에이전트가 만드는 형식 (명세 163). 설정 › 작업물과 프로젝트 수정 창이 고르고, 도구 output_add의 설명(서버 madeNote.ts)이 읽는다.
 */
/** 에이전트가 만드는 것마다 고를 수 있는 형식. auto = 자동 (에이전트가 madeNote.ts의 기준으로 고름). 앱의 값은 화면 설정의 같은 이름의 칸, 프로젝트의 값은 research.yaml의 `output-formats:`에 kind 이름으로 있다 */
export const MADE_FORMATS = {
  makeReport: ['auto', 'md', 'tex', 'html', 'pdf'],
  makeTable: ['auto', 'csv', 'tsv'],
  makeFigure: ['auto', 'svg', 'png', 'tikz', 'pdf'],
  makeSlides: ['auto', 'html', 'tex'],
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

/** 도구 output_add의 설명에 넣는 말: 「report: auto, table: csv, …」 */
export function madeList(app: MadeFormats, project?: ProjectFormats): string {
  return MADE_KEYS.map((k) => {
    const v = project?.[MADE_NAMES[k]] ?? app[k]
    return `${MADE_NAMES[k]}: ${k === 'makeSlides' && v === 'tex' ? 'tex (beamer)' : v}`
  }).join(', ')
}
