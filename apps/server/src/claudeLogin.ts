// Claude 로그인이 만료됐을 때의 안내 (12/20 피드백 「실패 표시」): Claude Code의 영어 오류만 보이면 어느 계정을 어디서 다시 로그인할지 알 수 없다.
// - Claude Code는 그 글을 차례의 답 글 · 실패 결과로 넘기고, 곧이어 코드 1로 끝난다(SDK는 같은 글을 다시 던진다). 실행기(agentRunner.ts)와 claude -p(ask.ts)가 여기서 알아본다.
// - 앱은 로그인을 대신 시작하지 않고, 로그인 정보도 읽지 않는다. 앱으로 더한 계정이면 만료를 적어 두어 계정 표의 그 줄에 「로그인」이 다시 보이게 한다 (claudeAccounts.ts).
// - 안내는 설정 언어를 따른다: 영어면 원문 첫 줄을 괄호로 붙인다 (agentApiLimit.ts와 같음)
import { t } from './i18n.js'

/** 계정 폴더로 그 계정을 찾는 곳 (claudeAccounts.ts가 건다). dir 없음 = 이 컴퓨터 */
export interface LoginBook {
  /** 그 폴더의 로그인이 만료됨을 적고 계정 이름을 준다. 기기 기본 로그인이면 undefined */
  expired(dir: string | undefined): string | undefined
  /** 그 폴더로 Claude가 답했다: 만료 표시를 지운다 */
  works(dir: string | undefined): void
}
let book: LoginBook | undefined
export function setLoginBook(b: LoginBook | undefined): void { book = b }

/** 오류 글이 Claude 로그인 만료 · 풀림인가. 401이 아닌 API 오류(권한 없음 등)와 조직이 막은 것은 다시 로그인해도 풀리지 않아 뺀다 */
export function isLoginExpired(error: string): boolean {
  if (/API Error: (?!401)\d{3}/i.test(error) || /disabled Claude subscription access/i.test(error)) return false
  return /failed to authenticate|please run \/login|login reached its time limit|login expired|not logged in(?: ·|\. run claude)|sign in again to continue|OAuth (?:token|session)(?: has)? (?:expired|(?:been )?revoked)/i.test(error)
}

/** 로그인 만료 오류면 사용자에게 보일 안내 (무엇이 · 어느 계정 · 무엇을 할지). 아니면 undefined. chat = 계정을 바꿀 수 있는 대화 */
export function loginNotice(error: string, dir: string | undefined, chat = false): string | undefined {
  if (!isLoginExpired(error)) return undefined
  const name = book?.expired(dir)
  const head = name === undefined
    ? t('기기 기본 로그인의 Claude 로그인이 만료되어 Claude가 답하지 못했습니다. Claude가 도는 컴퓨터의 터미널에서 claude auth login으로 다시 로그인한 뒤 다시 보내세요. 설정 › 에이전트 › 에이전트 계정과 기기관리의 「기기 기본 로그인」 줄에서도 할 수 있습니다.',
      'Claude could not answer: the Claude sign-in of the default sign-in on the device expired. Run claude auth login in a terminal on the computer Claude runs on, then send again. You can also start from the "Default sign-in on the device" row in Settings › Agents › Agent accounts and devices.')
    : t(`「${name}」 계정의 Claude 로그인이 만료되어 Claude가 답하지 못했습니다. 설정 › 에이전트 › 에이전트 계정과 기기관리의 「${name}」 줄에서 「로그인」을 눌러 다시 로그인한 뒤 다시 보내세요.`,
      `Claude could not answer: the Claude sign-in of the account "${name}" expired. Press Sign in in the "${name}" row in Settings › Agents › Agent accounts and devices, then send again.`)
  const full = head + (chat ? t(' 이 대화의 계정을 다른 계정으로 바꿔 이어 갈 수도 있습니다.', ' You can also switch this conversation to another account.') : '')
  return t(full, `${full}\n(${error.trim().split('\n')[0]!.slice(0, 200)})`)
}

/** 위 안내로 바꾼 글인가 (대화의 오류 줄에는 원문이 아니라 안내가 남는다) */
export const isLoginNotice = (error: string): boolean => /Claude 로그인이 만료되어 Claude가 답하지 못했습니다|^Claude could not answer: the Claude sign-in of /.test(error)

/** 그 폴더로 Claude가 답했다 */
export const loginWorks = (dir: string | undefined): void => book?.works(dir)
