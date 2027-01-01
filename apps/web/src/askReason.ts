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

/** 삭제 카드는 묻는 말과 칠 문장이 이미 까닭을 말하므로 없다 */
export function askReason(it: Ask): string | undefined {
  if (it.tool === 'pr_comment') return t('사용자의 GitHub 계정 이름으로 올라가고, 공개 저장소면 누구나 읽습니다', 'It is posted under your GitHub account, and anyone can read it when the repository is public')
  if (it.tool !== 'Bash' || it.does === 'delete') return undefined
  if (unreadAsk(it)) return unreadReason(it.summary)
  // 까닭 칸(critical)은 누가 답하는지를 가르는 거친 값이다: 서버(agentOutside.ts)는 따옴표 안 · 브랜치 이름 · PR 제목의 낱말로도 이 값을 정한다.
  // 그래서 「…하는 명령입니다」라고 단정하지 않고, 그런 글이 명령에 있어 묻는다고만 말한다 (git push -u origin fix/login-form 은 계정 일이 아니다).
  // 밖과 통신(outside) · 작업 폴더 밖(none)은 명령을 풀어 본 결과이고 문장도 단정이 아니라 그대로다
  switch (it.critical) {
    case 'merge': return t('PR 합치기나 main에 바로 올리기로 보이는 글이 명령에 있어 사용자에게 묻습니다', 'The command has text that looks like merging a pull request or pushing straight to main, so the app asks you')
    case 'restart': return t('앱이나 서비스 다시 시작과 관련된 낱말이 명령에 있어 사용자에게 묻습니다', 'The command has a word about restarting the app or a service, so the app asks you')
    case 'delete': return t('삭제나 덮어쓰기와 관련된 글이 명령에 있어 사용자에게 묻습니다', 'The command has text about deleting or overwriting, so the app asks you')
    case 'outside': return t('이 컴퓨터 밖으로 내보내거나 밖과 통신할 수 있는 명령입니다', 'It may send something outside this computer or connect to the outside')
    case 'git': return t('git이 실행하는 훅이나 설정의 경로가 명령에 있어 사용자에게 묻습니다', 'The command has a path of hooks or settings that git runs, so the app asks you')
    case 'notes': return t('연구 노트나 개념 노트를 바꾸는 도구의 이름이 명령에 있어 사용자에게 묻습니다', 'The command has the name of a tool that changes research or concept notes, so the app asks you')
    case 'money': return t('계정이나 비밀값과 관련된 낱말이나 경로가 명령에 있어 사용자에게 묻습니다', 'The command has a word or path about an account or a secret, so the app asks you')
    case 'none': return t('작업 폴더 밖의 파일을 다루는 명령입니다', 'It works with files outside the work folder')
    default: return undefined
  }
}
