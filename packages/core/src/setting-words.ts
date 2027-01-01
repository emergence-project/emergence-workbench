/**
 * 설정에서 고르는 값의 이름. 설정 화면과 설정 제안 카드(setting-list.ts)가 같은 말을 쓴다.
 * 화면은 t(w.ko, w.en)으로 보인다
 */
import type { AgentTrust, FeedbackMerge, FeedbackPick, InstructionMode, KindEffort } from './agent-settings.js'
import type { ChatEnv } from './agent-kinds.js'
import type { MadeKey } from './output-formats.js'
import type { UiSettings } from './ui-settings.js'

export interface SettingWords { ko: string; en: string }
const w = (ko: string, en = ko): SettingWords => ({ ko, en })

export const ON_WORDS = w('켜짐', 'On'), OFF_WORDS = w('꺼짐', 'Off'), AUTO_WORDS = w('자동', 'Automatic')
export const wordOf = (table: Readonly<Record<string, SettingWords>> | undefined, v: string | number): SettingWords => table?.[String(v)] ?? w(String(v))

/** 화면 · 부품 모양 · 편집기. 언어의 이름은 그 언어로 적는다 */
export const UI_WORDS: { readonly [K in keyof UiSettings]?: Readonly<Record<string, SettingWords>> } = {
  language: { system: w('시스템 따름', 'System'), en: w('English'), ko: w('한국어') },
  theme: { system: w('시스템 따름', 'System'), light: w('라이트', 'Light'), dark: w('다크', 'Dark') },
  fontSize: { small: w('작게', 'Small'), normal: w('보통', 'Normal'), large: w('크게', 'Large') },
  density: { compact: w('촘촘하게', 'Compact'), normal: w('보통', 'Normal'), comfortable: w('넉넉하게', 'Comfortable') },
  accent: { mono: w('흑백', 'Mono'), indigo: w('남색', 'Indigo'), plum: w('자주', 'Plum') },
  highlightColor: { yellow: w('노랑', 'Yellow'), green: w('초록', 'Green'), blue: w('파랑', 'Blue'), pink: w('분홍', 'Pink') },
  editorFont: { menlo: w('Menlo'), monaco: w('Monaco'), 'noto-mono': w('Noto Sans Mono'), courier: w('Courier') },
  editorLineHeight: { 1.5: w('좁게', 'Tight'), 1.65: w('조금 좁게', 'Snug'), 1.8: w('보통', 'Normal'), 2: w('넓게', 'Loose') },
  partRadius: { sharp: w('각지게', 'Sharp'), normal: w('보통', 'Normal'), round: w('둥글게', 'Round') },
  partHeight: { low: w('낮게', 'Low'), normal: w('보통', 'Normal'), high: w('높게', 'Tall') },
  partOn: { fill: w('바탕', 'Fill'), line: w('테두리', 'Outline'), accent: w('강조 색', 'Accent') },
  linkWeight: { normal: w('보통', 'Regular'), medium: w('중간', 'Medium'), bold: w('굵게', 'Bold') },
  linkUnderline: { hover: w('가리킬 때', 'On hover'), always: w('늘', 'Always') },
}
/** 에이전트가 만드는 형식 */
export const madeWords = (k: MadeKey, v: string): SettingWords => (v === 'auto' ? AUTO_WORDS : w(k === 'makeSlides' && v === 'tex' ? 'tex (beamer)' : v))

export const PICK_WORDS: Readonly<Record<FeedbackPick, SettingWords>> = { off: w('끔', 'Off'), manual: w('누를 때', 'When I press'), instant: AUTO_WORDS }
export const MERGE_WORDS: Readonly<Record<FeedbackMerge, SettingWords>> = { green: w('CI 초록이면', 'When CI is green'), approved: w('승인한 뒤', 'After I approve'), never: w('늘 내가', 'Always me') }
export const MODE_WORDS: Readonly<Record<InstructionMode, SettingWords>> = { manual: w('직접 부탁', 'When asked'), instant: w('바로', 'Right away'), daily: w('하루 한 번', 'Once a day') }
export const EFFORT_WORDS: Readonly<Record<KindEffort, SettingWords>> = { low: w('낮음', 'Low'), medium: w('보통', 'Medium'), high: w('높음', 'High'), xhigh: w('더 높음', 'Extra high'), max: w('최대', 'Max') }
export const TRUST_WORDS: Readonly<Record<AgentTrust, SettingWords>> = { read: w('읽기만', 'Read only'), ask: w('묻기', 'Ask'), plan: w('계획 먼저', 'Plan first'), edit: w('편집 자동', 'Auto edit'), auto: w('자동', 'Auto') }
export const ENV_WORDS: Readonly<Record<ChatEnv, SettingWords>> = { central: w('중앙', 'Central'), project: w('프로젝트와 라이브러리', 'Projects and library'), app: w('앱 개발', 'App development') }
