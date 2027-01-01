/**
 * 설정 제안 카드 (명세 139): 중앙의 setting_propose는 카드만 연다. 여기서는 설정을 쓰지 않는다.
 * - 제안과 목록 읽기는 중앙 대화만 한다 (centralOnly).
 * - 바꿀 수 있는 설정과 값은 목록(core setting-list.ts)에 있는 것뿐이다.
 * - 카드 하나는 설정 하나다. 같은 설정의 새 제안만 답하지 않은 옛 카드를 대신한다.
 * - 저장은 사용자가 누른 뒤 화면이 설정 화면과 같은 요청으로 하고 답을 알린다. 답은 다음 말 앞에 한 번 붙여 전한다 (agentInfoCard.ts send).
 */
import crypto from 'node:crypto'
import { APP_SETTINGS, extensionSettings, isScreenOnly, settingOf, type AppSetting, type SettingNow, type SettingSource, type SettingSources, type SettingWords } from '@rw/core'
import type { ChatItem } from '@rw/core/contract/agentChats'
import type { SettingAnswerBody, SettingAskBody, SettingAsked, SettingCard, SettingRows } from '@rw/core/contract/agentSettingCard'
import { now, type Stored } from './agentChatsBase.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** 설정 화면이 읽는 응답을 읽는다 (routes/agentSettingCard.ts) */
export type ReadSource = (source: SettingSource) => Promise<Partial<SettingSources>>

type Headers = Record<string, string | string[] | undefined>
/**
 * 중앙 대화의 도구가 보낸 요청인가 (2027-01-01 사용자 「중앙 대화만 할 수 있어야해」).
 * 값은 앱이 켜질 때마다 새로 만들어 메모리에만 두고, 앱이 중앙에게 여는 도구의 요청에만 붙인다 (routes/agentChats.ts mcpFor). 에이전트에게 보이거나 파일에 적지 않는다.
 * 중앙을 새로 시작해도 새 중앙의 도구에 같은 값이 붙는다
 */
const CENTRAL_HEADER = 'x-rw-central', MARK = crypto.randomBytes(24).toString('hex'), RELAYED = 'relayed'
export const centralMark = (): Record<string, string> => ({ [CENTRAL_HEADER]: MARK })
/** 서버를 쓰는 컴퓨터가 centralOnly로 확인하고 서버로 넘길 때 붙인다 (routes/chatPlace.ts). 맞는 기기 열쇠와 함께일 때만 듣는다 */
export const centralRelayed = (): Record<string, string> => ({ [CENTRAL_HEADER]: RELAYED })
/** device = 다른 컴퓨터의 앱이 맞는 기기 열쇠를 붙여 넘긴 요청인가 */
export function centralOnly(headers: Headers, device?: (headers: Headers) => boolean): void {
  const h = headers[CENTRAL_HEADER], got = Buffer.from(typeof h === 'string' ? h : ''), want = Buffer.from(MARK)
  // 글자 수가 아니라 바이트 수를 견준다: 다르면 timingSafeEqual이 던져 403이 500이 된다
  if (got.length === want.length && crypto.timingSafeEqual(got, want)) return
  if (h === RELAYED && headers['x-rw-agent'] === undefined && device?.(headers)) return
  throw new WorkbenchError(403, t('설정 변경은 중앙 대화만 제안합니다', 'Only the central conversation proposes settings changes'))
}

const say = (w: SettingWords) => t(w.ko, w.en)
const isCard = (it: ChatItem): it is SettingCard => it.kind === 'setting'
export const settingCards = (c: Pick<Stored, 'items' | 'packed'>): SettingCard[] => c.packed ? [] : c.items.filter(isCard)
export const openSettingCards = (items: readonly ChatItem[]): SettingCard[] => items.filter(isCard).filter((x) => !x.answer)

async function readNow(s: AppSetting, read: ReadSource): Promise<SettingNow | undefined> {
  if (isScreenOnly(s)) return undefined
  const all = await read(s.source), got = s.read(all)
  if (got) return got
  // 응답은 읽었는데 그 줄이 없다: 없는 확장
  if (all[s.source]) throw missing(s.key)
  throw new WorkbenchError(503, t(`설정을 읽지 못했습니다: ${s.name.ko}`, `Could not read the setting: ${s.name.en}`))
}
const missing = (key: string) => new WorkbenchError(404, t(`목록에 없는 설정: ${key}`, `No setting with key ${key}. settings_read lists the keys`))

/** settings_read가 함께 보이는 제안할 수 있는 설정 */
export async function settingRows(read: ReadSource): Promise<SettingRows> {
  const ext = await read('plugins')
  return {
    settings: await Promise.all([...APP_SETTINGS, ...(ext.plugins ? extensionSettings(ext.plugins) : [])].map(async (s) => {
      const got = await readNow(s, async (source) => source === 'plugins' ? ext : read(source))
      return {
        key: s.key, name: say(got?.name ?? s.name), place: say(s.place), effect: say(got?.effect ?? s.effect),
        ...(got && { now: got.value, choices: got.choices.map((x) => ({ value: x.value, label: say(x.label), ...(x.note && { note: say(x.note) }), warns: x.warns.map(say), ...(x.screen && { screen: true as const }) })) }),
      }
    })),
  }
}

/** 제안을 카드로 만든다. 고를 수 없는 값과 지금과 같은 값은 거절한다: 누른 뒤에야 저장이 거절되는 카드를 열지 않는다 */
export async function draftSettingCard(b: SettingAskBody, read: ReadSource): Promise<SettingCard> {
  const s = settingOf(b.setting)
  if (!s) throw missing(b.setting)
  const got = await readNow(s, read)
  const card: SettingCard = { kind: 'setting', at: now(), id: crypto.randomBytes(6).toString('hex'), setting: s.key, name: got?.name ?? s.name, warns: [], why: b.why }
  if (!got) {
    if (b.value !== undefined) throw new WorkbenchError(400, t('이 설정은 카드로 바꾸지 않습니다. 값 없이 부르면 설정 화면을 여는 카드가 열립니다', 'This setting is not changed on a card. Leave out value: the card then opens the settings screen'))
    return { ...card, screen: true }
  }
  const next = got.choices.find((x) => x.value === b.value)
  if (!next) throw new WorkbenchError(400, t('고를 수 없는 값입니다', `Not a value of this setting. Values: ${got.choices.map((x) => `${x.value} (${x.label.en})`).join(', ')}`))
  if (next.value === got.value) throw new WorkbenchError(400, t('이미 그 값입니다', 'Nothing to change: this is already the current value'))
  const cur = got.choices.find((x) => x.value === got.value)
  return {
    ...card, now: { value: got.value, label: cur?.label ?? { ko: got.value, en: got.value } }, next: { value: next.value, label: next.label },
    warns: next.warns, ...(next.screen && { screen: true }),
  }
}

/** 카드를 대화에 넣는다. 같은 제안이 이미 기다리면 그 카드 */
export function openSettingCard(c: Stored, card: SettingCard): SettingAsked & { opened: boolean } {
  const open = settingCards(c).filter((x) => !x.answer && x.setting === card.setting)
  const key = (x: SettingCard) => JSON.stringify([x.now, x.next, x.warns, x.screen, x.why])
  const dup = open.find((x) => key(x) === key(card)), name = say(card.name)
  if (dup) return { card: dup.id, name, screen: !!dup.screen, replaced: false, opened: false }
  for (const x of open) { x.answer = 'withdrawn'; x.answeredAt = now() }
  c.items.push(card)
  return { card: card.id, name, screen: !!card.screen, replaced: open.length > 0, opened: true }
}

/**
 * 사용자의 답을 적는다 (화면의 길만, routes/agentSettingCard.ts). changed는 화면이 이미 저장한 것이라 지금 값을 다시 읽어 확인한다:
 * 저장되지 않은 것을 에이전트에게 바뀌었다고 전하지 않는다
 */
export async function answerSettingCard(c: Stored, b: SettingAnswerBody, read: ReadSource): Promise<void> {
  const it = settingCards(c).find((x) => x.id === b.card)
  const open = () => { if (!it || it.answer || c.machine) throw new WorkbenchError(409, t('이미 답했거나 없는 설정 카드입니다', 'This settings card was already answered or does not exist')); return it }
  const card = open()
  if (b.answer === 'changed') {
    const s = settingOf(card.setting), got = s && await readNow(s, read)
    if (!card.next || got?.value !== card.next.value) throw new WorkbenchError(409, t('설정이 아직 제안한 값이 아닙니다', 'The setting does not have the proposed value yet'))
    open() // 읽는 사이 다른 창에서 답했을 수 있다
    if (b.before) card.now = b.before
  }
  card.answer = b.answer === 'drop' ? 'dropped' : b.answer
  card.answeredAt = now()
}

/** 에이전트에게 전하는 답 */
export function settingNote(it: SettingCard): string {
  const head = `Settings card ${it.id} (${it.setting}${it.next ? `: ${it.next.value}` : ''})`
  if (it.answer === 'dropped') return `${head}: the user refused it. The setting is unchanged. Do not propose it again unless the user asks.`
  if (it.answer === 'opened') return `${head}: the user opened the settings screen. Read settings_read for the value now; do not assume it changed.`
  return `${head}: the user approved it and the setting is changed.`
}
