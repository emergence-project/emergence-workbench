// 콘솔 계정(API 사용량 청구)이 한도 · 크레딧에 닿았을 때의 안내 (11/30 API 키 1단계, 시안 「정한 방향」: 「실제로 한도에 닿으면 그 대화를 멈추고 알림」).
// Anthropic 문서(Rate limits 「Reaching your spend cap」 · 「Setting your own spend limit」)의 오류 넷을 알아본다. Claude Code는 그 글을 차례의 오류로 넘긴다:
// - 조직에 건 월 한도: 400 「You have reached your specified API usage limits」
// - 워크스페이스에 건 월 한도: 400 「You have reached your specified workspace API usage limits」
// - 등급 상한(Start $500 등): 429 rate_limit_error, error_code `enforced_spend_limit_reached`, 다음 달 1일 00:00 UTC까지 멈춤
// - 크레딧 소진: 400 「Your credit balance is too low to access the Anthropic API」
// 구독 한도(「usage limit reached」 · 「hit your limit」)는 다른 말이라 여기서 잡지 않는다: 그쪽은 다시 차는 시각이 오류 글에 이미 있다.
// 안내는 설정 언어(그 대화를 보낸 화면의 언어)를 따른다 (11/30 사용자 「설정 언어 따라 뜨게」): 한국어면 영어 원문을 붙이지 않고, 영어면 원문 첫 줄을 괄호로 붙인다.
import { t } from './i18n.js'

type Kind = 'org' | 'workspace' | 'tier' | 'credit'

/** 오류 글이 어느 콘솔 한도인가 (아니면 undefined) */
export function apiLimitKind(error: string): Kind | undefined {
  if (/credit balance is too low/i.test(error)) return 'credit'
  if (/enforced_spend_limit_reached/i.test(error)) return 'tier'
  if (/specified workspace API usage limits?/i.test(error)) return 'workspace'
  if (/specified API usage limits?|exceeded your (?:monthly )?spend(?:ing)? limit/i.test(error)) return 'org'
  return undefined
}

const SWITCH = () => t(' 이 대화의 계정을 다른 계정으로 바꿔 이어 갈 수도 있습니다.', ' You can also switch this conversation to another account.')

/** 콘솔 한도 · 크레딧 오류면 사용자에게 보일 안내. 아니면 undefined */
export function apiLimitNotice(error: string): string | undefined {
  const kind = apiLimitKind(error)
  if (!kind) return undefined
  const head = {
    credit: () => t('콘솔 크레딧이 다 되어 이 대화를 멈췄습니다. 콘솔(platform.claude.com)의 「지출 및 사용량 › 결제」에서 크레딧을 채운 뒤 이어서 지시하세요.', 'Stopped: the Console credit balance ran out. Add credits under Spend & usage › Billing on the Console (platform.claude.com), then send a message to continue.'),
    org: () => t('콘솔의 조직 월 지출 한도에 닿아 이 대화를 멈췄습니다. 콘솔(platform.claude.com)의 「지출 및 사용량 › 지출 한도」에서 한도를 올리거나, 다음 달 1일 0시(UTC)까지 기다린 뒤 이어서 지시하세요.', 'Stopped: the Console organization monthly spend limit was reached. Raise it under Spend & usage › Spend limits on the Console (platform.claude.com), or wait until next month (the 1st, 00:00 UTC), then send a message to continue.'),
    workspace: () => t('콘솔의 워크스페이스 월 지출 한도에 닿아 이 대화를 멈췄습니다. 콘솔(platform.claude.com)의 「지출 및 사용량 › 지출 한도」 아래 「워크스페이스 한도」에서 한도를 올리거나, 다음 달 1일 0시(UTC)까지 기다린 뒤 이어서 지시하세요.', 'Stopped: the Console workspace monthly spend limit was reached. Raise it under Workspace limits in Spend & usage › Spend limits on the Console (platform.claude.com), or wait until next month (the 1st, 00:00 UTC), then send a message to continue.'),
    tier: () => t('콘솔 등급의 월 지출 상한에 닿아 이 대화를 멈췄습니다. 다음 달 1일 0시(UTC)까지 API가 멈춥니다. 더 빨리 쓰려면 콘솔(platform.claude.com)에서 더 높은 상한을 요청하세요.', 'Stopped: the Console usage tier monthly spend cap was reached. The API is paused until next month (the 1st, 00:00 UTC). To continue sooner, request a higher cap on the Console (platform.claude.com).'),
  }[kind]() + SWITCH()
  const first = error.trim().split('\n')[0]!.slice(0, 200)
  return t(head, `${head}\n(${first})`)
}
