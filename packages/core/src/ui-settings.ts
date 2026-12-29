import { normalizeKnown, normalizeLayouts, patchKnown, patchLayouts, type LayoutKnown, type LayoutPatch, type ScreenLayouts } from './home-layout.js'
import { MADE_FORMATS, OPEN_PLACES, type MadeFormats } from './output-formats.js'

/**
 * 화면 설정 (설정 화면에서 바꾸는 것). 앱 설정 파일(config.yaml)의 `ui:`에 저장한다.
 * 값마다 고를 수 있는 것을 정해 두고, 모르는 값은 기본값으로 되돌린다.
 */
export const UI_OPTIONS = {
  // Screen language. system follows the browser (Korean if it prefers Korean, otherwise English)
  language: ['system', 'en', 'ko'],
  theme: ['system', 'light', 'dark'],
  fontSize: ['small', 'normal', 'large'],
  density: ['compact', 'normal', 'comfortable'],
  // 청록은 10/4에 뺐다: 해결 색(청록)과 겹친다. 저장된 teal은 흑백으로 돌아간다
  accent: ['mono', 'indigo', 'plum'],
  highlightColor: ['yellow', 'green', 'blue', 'pink'],
  // SF Mono는 macOS 앱 안에만 들어 있어 브라우저(앱 창)에서 쓸 수 없다. 지금까지도 Menlo로 보였다
  editorFont: ['menlo', 'monaco', 'noto-mono', 'courier'],
  editorSize: [11, 12, 12.5, 13, 14, 15, 16],
  editorLineHeight: [1.5, 1.65, 1.8, 2],
  // 부품 모양 (12/5): 기본값은 정리 전의 모양과 같다
  partRadius: ['sharp', 'normal', 'round'],
  partHeight: ['low', 'normal', 'high'],
  partOn: ['fill', 'line', 'accent'],
  linkWeight: ['normal', 'medium', 'bold'],
  linkUnderline: ['hover', 'always'],
  // 작업물을 누르면 열리는 곳, 형식의 묶음마다 (명세 163, output-formats.ts)
  openText: OPEN_PLACES,
  openLatex: OPEN_PLACES,
  openTable: OPEN_PLACES,
  openWeb: OPEN_PLACES,
  openImage: OPEN_PLACES,
  openPdf: OPEN_PLACES,
  openData: OPEN_PLACES,
  // 에이전트가 만드는 형식 (명세 163, output-formats.ts)
  ...MADE_FORMATS,
} as const

type Opt<K extends keyof typeof UI_OPTIONS> = (typeof UI_OPTIONS)[K][number]

export interface UiSettings extends MadeFormats {
  language: Opt<'language'>
  theme: Opt<'theme'>
  fontSize: Opt<'fontSize'>
  density: Opt<'density'>
  accent: Opt<'accent'>
  highlightColor: Opt<'highlightColor'>
  editorFont: Opt<'editorFont'>
  editorSize: Opt<'editorSize'>
  editorLineHeight: Opt<'editorLineHeight'>
  partRadius: Opt<'partRadius'>
  partHeight: Opt<'partHeight'>
  partOn: Opt<'partOn'>
  linkWeight: Opt<'linkWeight'>
  linkUnderline: Opt<'linkUnderline'>
  openText: Opt<'openText'>
  openLatex: Opt<'openLatex'>
  openTable: Opt<'openTable'>
  openWeb: Opt<'openWeb'>
  openImage: Opt<'openImage'>
  openPdf: Opt<'openPdf'>
  openData: Opt<'openData'>
  /** 첫 화면의 위젯 배치, 화면 종류마다 하나 (12/5, home-layout.ts). 없는 종류는 코드의 기본 배치 */
  layouts?: ScreenLayouts
  /** 배치를 저장할 때 알던 위젯, 화면 종류마다 (12/8, home-layout.ts knownOf). 서버가 layoutPatch에 맞춰 적는다 */
  layoutKnown?: LayoutKnown
}

export const DEFAULT_UI: UiSettings = {
  language: 'system',
  theme: 'system',
  fontSize: 'normal',
  density: 'normal',
  accent: 'mono',
  highlightColor: 'yellow',
  editorFont: 'menlo',
  editorSize: 12.5,
  editorLineHeight: 1.8,
  partRadius: 'normal',
  partHeight: 'normal',
  partOn: 'fill',
  linkWeight: 'medium',
  linkUnderline: 'hover',
  openText: 'app',
  openLatex: 'app',
  openTable: 'app',
  openWeb: 'app',
  openImage: 'app',
  openPdf: 'app',
  openData: 'app',
  makeReport: 'agent',
  makeTable: 'agent',
  makeFigure: 'agent',
  makeSlides: 'agent',
}

/**
 * 화면 설정을 바꾸는 요청: 바꿀 칸만. layoutPatch는 고친 화면 종류의 배치만 보내 서버에 저장된 다른 종류를 지우지 않는다 (12/7, home-layout.ts patchLayouts).
 * layouts는 모든 종류를 통째로 바꾼다(시험 · 설정 옮기기용)
 */
export type UiPatch = Partial<UiSettings> & { layoutPatch?: LayoutPatch }

/** 저장된 값이나 요청 값을 믿지 않고, 고를 수 있는 값만 남긴다 */
export function normalizeUi(raw: unknown, base: UiSettings = DEFAULT_UI): UiSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const out = { ...base } as Partial<Record<keyof UiSettings, unknown>>
  for (const key of Object.keys(UI_OPTIONS) as Array<keyof typeof UI_OPTIONS>) {
    const v = src[key]
    if ((UI_OPTIONS[key] as readonly unknown[]).includes(v)) out[key] = v
  }
  // 배치는 통째로 바꾼다: 보낸 layouts가 있으면 그것이 새 값(빈 객체 · null이면 모든 화면이 기본 배치). 모르는 화면 종류 · 위젯은 버린다.
  // 종류 몇만 바꾸는 요청(layoutPatch)은 지금 값(base, 위의 layouts가 있으면 그것)에 합친다
  let layouts = base.layouts
  if ('layouts' in src) layouts = normalizeLayouts(src.layouts)
  if ('layoutPatch' in src) layouts = patchLayouts(layouts, src.layoutPatch)
  if (layouts) out.layouts = layouts
  else delete out.layouts
  // 알던 위젯 (12/8): 저장된 값 · 통째로 바꾸는 요청은 읽고, 배치 변경은 그 종류의 목록을 지금 버전의 것으로 적거나 지운다
  let known = base.layoutKnown
  if ('layoutKnown' in src) known = normalizeKnown(src.layoutKnown)
  if ('layoutPatch' in src) known = patchKnown(known, src.layoutPatch)
  if (known) out.layoutKnown = known
  else delete out.layoutKnown
  return out as UiSettings
}
