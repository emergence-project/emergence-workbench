// 폰의 답할 것 한 줄: 홈과 「내 차례」 (2027-01-02 사용자 승인 시안 phone-first-home · phone-home-turns). 첫 줄은 어느 대화 · 무엇인지, 아랫줄은 곳과 물음, 오른쪽 끝은 때.
// 답은 줄을 눌러 연 화면(대화 · 시트)에서 한다
import { plainLine, waitLine } from '../AgentChatParts'
import { relativeTime } from '../format'
import { plural, t } from '../i18n'
import { noticeKindName, placeNameOf } from '../NoticeBell'
import { kindLabel } from '../recordLabels'
import { recordKind } from '../recordsPanelHelpers'
import { recordLine } from '../workRecords'
import { PhoneLine } from './lines'
import { turnTime, type TurnItem } from './turns'

type Projects = { id: string; title: string }[] | undefined

/** 대화의 곳. 제목이 프로젝트 이름과 같으면 같은 말을 두 번 쓰지 않는다 */
export const chatPlace = (title: string, place: string): string => (title.trim() === place.trim() ? t('주 대화', 'Main conversation') : place)

/** 줄의 두 글 */
export function homeTurnText(x: TurnItem, projects: Projects): { title: string; sub: string } {
  const say = (...xs: (string | undefined | false)[]) => xs.filter(Boolean).join(' · ')
  switch (x.kind) {
    case 'notice': {
      const { wait, place, text } = x.notice, where = place && placeNameOf(place, projects)
      // 묻는 글은 머리말 없이, 계획 · 시안은 무엇인지 알게 머리말과 함께
      if (wait) return { title: wait.title, sub: say(where && chatPlace(wait.title, where), wait.waiting ? (wait.waiting.kind === 'question' ? plainLine(wait.waiting.text) : waitLine(wait.waiting)) : wait.state) }
      return { title: text, sub: say(noticeKindName(x.notice), where) }
    }
    case 'record': case 'library': return { title: plainLine(recordLine(x.rec.entry)) || t('(빈 기록)', '(empty)'), sub: say(kindLabel(recordKind(x.rec.entry)), x.project) }
    case 'task': return { title: x.task.title, sub: say(t('작업 승인', 'Task approval'), x.project) }
    case 'edits': return { title: t(`에이전트가 고친 노트 ${x.n}개`, `${plural(x.n, 'note')} edited by agents`), sub: say(t('수정 검토', 'Edit review'), x.project) }
    case 'flow': return { title: t(`결정을 기다리는 흐름 ${x.n}개`, `${plural(x.n, 'flow')} awaiting your decision`), sub: say(t('흐름', 'Flow'), x.project) }
    case 'feedback': return { title: x.item.text, sub: t('피드백', 'Feedback') }
  }
}

export function HomeTurnLine({ ui, x, projects, onOpen }: { ui: string; x: TurnItem; projects: Projects; onOpen(): void }) {
  const { title, sub } = homeTurnText(x, projects), at = turnTime(x), stopped = x.kind === 'notice' && !!x.notice.wait
  return <PhoneLine ui={ui} item={x.key} title={title} sub={sub} onClick={onOpen} time={at === undefined ? undefined : relativeTime(at)}
    dot={stopped ? { kind: 'turn', name: t('나를 기다리며 멈춤', 'Stopped, waiting for you') } : undefined} />
}
