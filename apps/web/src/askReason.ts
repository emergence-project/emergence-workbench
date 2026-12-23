/**
 * 명령 허락 카드의 이유 줄 (12/23 피드백 「무엇을 하는지 알기 어렵다」): 앱이 왜 묻는지 한 문장으로 말한다.
 * 카드에 저장된 칸(하는 일 · 까닭 · 명령 요약)만 읽는다. 판정은 서버(agentPolicy.ts)가 이미 했다
 */
import { unreadAsk, unreadLabel, unreadWhy } from '@rw/core'
import type { Ask } from './AgentAskFrame'
import { t } from './i18n'

/** 읽지 못한 까닭. 요약이 잘린 명령은 남은 글만으로 까닭을 지어내지 않는다 */
function unreadReason(cmd: string): string {
  const why = cmd.endsWith('…') ? undefined : unreadWhy(cmd, { known: () => true }) ?? unreadWhy(cmd)
  if (!why) return t('앱이 명령을 끝까지 읽지 못해, 무엇을 하는지 확인하지 못했습니다', 'The app could not read the whole command, so it could not check what it does')
  const [ko, en] = why.why === 'prog' ? [`모르는 프로그램 ${why.name}`, `unknown program ${why.name}`] : unreadLabel(why)
  return t(`앱이 읽지 못한 곳이 있어, 무엇을 하는지 다 확인하지 못했습니다 (${ko})`, `The app could not read one part, so it could not fully check what it does (${en})`)
}

/**
 * 명령을 접은 카드에 보일 대상 줄 (12/23): 앱이 읽은 되돌릴 수 없는 일의 대상(it.heavy)이고 에이전트의 글이 아니다.
 * 지우기만이면 「삭제 · notes/a.md」, 다른 일이 섞이면 「대상」에 문장의 글 그대로
 */
export function askTarget(it: Ask): { name: string; text: string; mono: true } | undefined {
  if (!it.heavy) return undefined
  const one = / 삭제$/.test(it.heavy.ko) && !/ (삭제|실행|호출), /.test(it.heavy.ko)
  return one
    ? { name: t('삭제', 'Delete'), text: it.heavy.ko.replace(/ 삭제$/, ''), mono: true }
    : { name: t('대상', 'Target'), text: t(it.heavy.ko, it.heavy.en), mono: true }
}

/** 삭제 카드는 묻는 말과 칠 문장이 이미 까닭을 말하므로 없다 */
export function askReason(it: Ask): string | undefined {
  if (it.tool !== 'Bash' || it.does === 'delete') return undefined
  if (unreadAsk(it)) return unreadReason(it.summary)
  switch (it.critical) {
    case 'merge': return t('PR을 합치거나 main에 바로 올리는 명령입니다', 'It merges a pull request or pushes straight to main')
    case 'restart': return t('앱이나 서비스를 다시 시작하는 명령입니다', 'It restarts the app or a service')
    case 'outside': return t('이 컴퓨터 밖으로 내보내거나 밖과 통신할 수 있는 명령입니다', 'It may send something outside this computer or connect to the outside')
    case 'git': return t('git이 실행하는 훅이나 설정을 고치는 명령입니다', 'It changes hooks or settings that git runs')
    case 'money': return t('계정이나 비밀값을 다루는 명령입니다', 'It handles an account or a secret')
    case 'none': return t('작업 폴더 밖의 파일을 다루는 명령입니다', 'It works with files outside the work folder')
    default: return undefined
  }
}
