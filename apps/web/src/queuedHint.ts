import type { QueueWhy } from '@rw/core/contract/agentChats'
import { t } from './i18n'

/** 줄 선 까닭: 무엇을 기다리는지 (12/26 시안). 작업 현황의 「지금」은 서버 appMemory.ts queueLine이 같은 말로 적는다. 까닭을 모르면(옛 서버) 자리만 말한다 */
export function queuedWhy(why: QueueWhy | undefined): string {
  switch (why) {
    case 'memory': return t('메모리에 여유가 생기면 시작합니다', 'Starts when enough memory is free')
    case 'cpu': return t('막 시작한 대화의 몫까지 CPU에 여유가 생기면 시작합니다', 'Starts when the CPU has room, new conversations included')
    case 'limit': return t('동시 실행 수가 차서, 하나가 끝나면 시작합니다', 'The number you set is reached: starts when one finishes')
    case 'cap': return t('이 컴퓨터의 상한이 차서, 하나가 끝나면 시작합니다', 'This computer\'s maximum is reached: starts when one finishes')
    default: return t('자리가 나면 시작합니다', 'Starts when there is room')
  }
}
/** 줄 선 대화의 입력란 안내 */
export const queuedHint = (why: QueueWhy | undefined): string => `${queuedWhy(why)}${t(' · 이어서 쓰기', ' · keep writing')}`
