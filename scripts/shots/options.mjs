import { DEFAULT_SCREENS, PHONE_SCREENS, SUBJECT_SCREENS } from './screens.mjs'

// 화면 수는 목록에서 센다 (11/30: 손으로 적은 수가 66 + 2 · 10으로 남아 실제와 달랐다)
const dark = DEFAULT_SCREENS.filter(([name]) => name.startsWith('dark-')).length
export const SHOTS_HELP = `Usage: pnpm shots [--viewport WIDTHxHEIGHT] [--theme mixed|light|dark] [--sample default|subjects] [--lang ko|en] [--scale 2|1]

Defaults: --viewport 1200x735 --theme mixed --sample default --lang ko --scale 2
  en: English screens on the English sample (.sandbox-en, fixtures/en overlay).
  mixed: default sample keeps its existing ${DEFAULT_SCREENS.length - dark} light + ${dark} dark captures, plus ${PHONE_SCREENS.length} at phone width.
  light/dark: every screen uses the selected theme.
  subjects: separate taxonomy fixture, ${SUBJECT_SCREENS.length} screens.
  scale 1: half-size pictures (agent conversations set SHOTS_SCALE=1: a picture an agent reads costs about a third of the tokens).

SHOTS_DIR, SHOTS_PORT, SHOTS_SKIP_BUILD and CHROMIUM_PATH remain execution settings.
When SHOTS_PORT is taken, a free port is used instead. For a server you start by hand: RW_PORT=$(node scripts/shots/free-port.mjs).
SHOTS_ONLY=name,name captures only those screens (a quick second look; screens that lean on state left by earlier ones need the full run).
Legacy SHOTS_VIEWPORT/SHOTS_SCHEME/SHOTS_SUBJECTS are accepted; explicit CLI options win.
`

/** Parse all capture choices before building or starting the sandbox server. */
export function parseShotOptions(args = [], env = process.env) {
  const values = {
    viewport: env.SHOTS_VIEWPORT ?? '1200x735',
    theme: env.SHOTS_SCHEME === 'dark' ? 'dark' : 'mixed',
    sample: env.SHOTS_SUBJECTS === '1' ? 'subjects' : 'default',
    lang: env.SHOTS_LANG === 'en' ? 'en' : 'ko',
    scale: env.SHOTS_SCALE === '1' ? '1' : '2',
  }
  let help = false
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--help' || arg === '-h') { help = true; continue }
    if (arg === '--') continue // pnpm may forward the argument separator.
    const match = /^--(viewport|theme|sample|lang|scale)(?:=(.*))?$/.exec(arg)
    if (!match) throw new Error(`Unknown shots option or argument: ${arg}`)
    const value = match[2] ?? args[++i]
    if (!value || value.startsWith('--')) throw new Error(`Missing value for shots option --${match[1]}`)
    values[match[1]] = value
  }
  const size = /^([1-9]\d*)x([1-9]\d*)$/.exec(values.viewport)
  if (!size || !size.slice(1).every((n) => Number.isSafeInteger(Number(n)))) throw new Error('shots --viewport must be positive integer WIDTHxHEIGHT')
  if (!['mixed', 'light', 'dark'].includes(values.theme)) throw new Error('shots --theme must be mixed, light or dark')
  if (!['default', 'subjects'].includes(values.sample)) throw new Error('shots --sample must be default or subjects')
  if (!['ko', 'en'].includes(values.lang)) throw new Error('shots --lang must be ko or en')
  if (!['1', '2'].includes(values.scale)) throw new Error('shots --scale must be 1 or 2')
  return { viewport: { width: Number(size[1]), height: Number(size[2]) }, theme: values.theme, sample: values.sample, lang: values.lang, scale: Number(values.scale), help }
}

export function screenScheme(theme, name) {
  return theme === 'mixed' ? (name.startsWith('dark-') ? 'dark' : 'light') : theme
}
