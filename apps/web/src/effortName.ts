// 노력의 짧은 이름 (대화 기본 설정의 고르기와 안내). 입력란의 메뉴는 「노력」을 붙인 이름을 쓴다 (AgentPick.tsx)
import type { ChatEffort } from './api'
import { t } from './i18n'

const NAME: Record<ChatEffort, () => string> = { low: () => t('낮음', 'Low'), medium: () => t('보통', 'Medium'), high: () => t('높음', 'High'), xhigh: () => t('더 높음', 'Extra high'), max: () => t('최대', 'Max') }
export const effortName = (e: ChatEffort) => NAME[e]()
