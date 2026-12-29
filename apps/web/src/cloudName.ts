// 클라우드의 이름 (명세 154): 제품 이름이라 번역하지 않는다
import type { ChatRow, CloudKind } from './api'
import { t } from './i18n'

const SHORT: Record<CloudKind, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
export const cloudShort = (k: CloudKind): string => SHORT[k]
export const cloudName = (k: CloudKind): string => t(`${SHORT[k]} 클라우드`, `${SHORT[k]} cloud`)

/** 클라우드에 있는 대화의 목록 줄 상태: 「Claude 클라우드 · 4분째」, 올리기 전이면 「Claude 클라우드 · 올릴 정리 중」, 아직 열지 않았으면 「Claude 클라우드 · Enter 기다림」, 물으면 「Claude 클라우드 · 물어볼 것 있음」, 결과가 왔으면 이름만 (PR 번호는 줄 오른쪽에 있다). 클라우드에 없으면 null */
export function cloudLine(c: Partial<Pick<ChatRow, 'cloud'>>, now = Date.now()): string | null {
  if (!c.cloud || !['tidy', 'enter', 'working', 'ready'].includes(c.cloud.state)) return null
  const name = cloudName(c.cloud.kind), min = Math.floor((now - Date.parse(c.cloud.since)) / 60_000)
  if (c.cloud.state === 'tidy') return `${name} · ${t('올릴 정리 중', 'getting ready')}`
  if (c.cloud.state === 'enter') return `${name} · ${t('Enter 기다림', 'waiting for Enter')}`
  if (c.cloud.state === 'working' && c.cloud.news?.ask) return `${name} · ${t('물어볼 것 있음', 'has a question')}`
  if (c.cloud.state === 'ready' || min < 1) return name
  return `${name} · ${min < 60 ? t(`${min}분째`, `${min} min`) : t(`${Math.floor(min / 60)}시간째`, `${Math.floor(min / 60)}h`)}`
}
