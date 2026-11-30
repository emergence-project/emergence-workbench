// 콘솔 계정(API 사용량 청구)이 한도 · 크레딧에 닿았을 때의 안내 (11/30 API 키 1단계, 시안 「정한 방향」: 「실제로 한도에 닿으면 그 대화를 멈추고 알림」).
// API는 워크스페이스 · 조직의 지출 한도에 닿으면 「You have reached your specified API usage limits」(400),
// 크레딧이 다 되면 「Your credit balance is too low to access the Anthropic API」(400)를 돌려주고, Claude Code는 그 글을 차례의 오류로 넘긴다.
// 구독 한도(「usage limit reached」 · 「hit your limit」)는 다른 말이라 여기서 잡지 않는다: 그쪽은 다시 차는 시각이 오류 글에 이미 있다.
import { t } from './i18n.js'

const API_LIMIT = /specified API usage limits?|credit balance is too low|exceeded your (?:monthly )?spend(?:ing)? limit/i

/** 콘솔 한도 · 크레딧 오류면 사용자에게 보일 안내 (원래 오류의 첫 줄을 괄호로 덧붙임). 아니면 undefined */
export function apiLimitNotice(error: string): string | undefined {
  if (!API_LIMIT.test(error)) return undefined
  const credit = /credit balance/i.test(error)
  const head = credit
    ? t('콘솔 크레딧이 다 되어 이 대화를 멈췄습니다. 콘솔(platform.claude.com)의 Billing에서 크레딧을 채운 뒤 이어서 지시하거나, 이 대화의 계정을 다른 계정으로 바꿔 이어 가세요.', 'Stopped: the Console credit balance ran out. Add credits under Billing on the Console (platform.claude.com) and send a message to continue, or switch this conversation to another account.')
    : t('콘솔 지출 한도에 닿아 이 대화를 멈췄습니다. 콘솔(platform.claude.com)에서 한도를 늘리거나 다음 달까지 기다린 뒤 이어서 지시하거나, 이 대화의 계정을 다른 계정으로 바꿔 이어 가세요.', 'Stopped: the Console spend limit was reached. Raise the limit on the Console (platform.claude.com) or wait until next month, then send a message to continue, or switch this conversation to another account.')
  const first = error.trim().split('\n')[0]!.slice(0, 200)
  return `${head}\n(${first})`
}
