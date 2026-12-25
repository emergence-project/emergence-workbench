import { LIBRARY_RID } from '@rw/core'
import { APP_RID, CENTRAL_RID, DEBATE_RID } from './api'
import { initials, projectColor } from './format'
import { t } from './i18n'
import { Icon } from './icons'

/**
 * 대화가 열린 곳의 작은 표시 (12/1 피드백 「어느 프로젝트에서 연 대화인지 힌트」): 왼쪽 레일과 같은 모양 · 같은 색 계산.
 * 연구 프로젝트는 레일의 머리글자 정사각형(initials · projectColor), 지식 라이브러리는 레일의 지식 아이콘.
 * 레일에 맞는 표시가 없는 곳(중앙 · 토론 · 앱 고치기)은 그리지 않는다(새 기호를 만들지 않는다). 대화 목록 줄은 아래 ChatMark(12/2)
 */
export function placeName(rid: string, projects?: { id: string; title: string }[]): string {
  return rid === LIBRARY_RID ? t('지식 · 문헌 라이브러리', 'Knowledge · literature library') : projects?.find((p) => p.id === rid)?.title ?? rid
}

export function PlaceMark({ rid, projects, tip = true }: { rid: string; projects?: { id: string; title: string }[]; tip?: boolean }) {
  const name = placeName(rid, projects)
  const label = rid === LIBRARY_RID ? name : t(`프로젝트 · ${name}`, `Project · ${name}`)
  const common = { 'data-ui': '대화 영역 표시', role: 'img', 'aria-label': label, ...(tip && { 'data-tip': label }) }
  if (rid === LIBRARY_RID) return <span className="place-mark ico" {...common}>{Icon.library}</span>
  // 등록한 프로젝트만 (중앙 · 토론 · 앱 고치기는 목록에 없다). 목록을 받기 전에는 머리글자를 몰라 그리지 않는다
  if (!projects?.some((p) => p.id === rid)) return null
  return <span className="place-mark" style={{ background: projectColor(rid) }} {...common}>{initials(name)}</span>
}

/** 대화 목록의 대상 이름 (표지의 툴팁 · 대상 메뉴): 앱 고치기 대화는 「앱 개발」, 개념노트 기록은 「지식」 */
export function chatPlaceName(rid: string, projects?: { id: string; title: string }[]): string {
  return rid === APP_RID ? t('앱 개발', 'App fixes') : rid === LIBRARY_RID ? t('지식', 'Knowledge') : rid === CENTRAL_RID ? t('중앙', 'Central') : rid === DEBATE_RID ? t('토론', 'Debate') : projects?.find((p) => p.id === rid)?.title ?? rid
}

/**
 * 대화 줄 앞의 대상 표지 (12/2 사용자 결정 안 b, 피드백 「에이전트 › 대화 목록」 2번): 18px 둥근 네모 하나가 줄의 맨 앞 자리를 맡는다.
 * 프로젝트 = 레일과 같은 머리글자 · 색, 앱 개발 = 회색 네모 안 브랜치 아이콘, 지식 = 회색 네모 안 지식 아이콘, 중앙(과 중앙이 여는 토론) = 앱 아이콘.
 * 상태 점은 이 표지의 오른쪽 아래 모서리에 얹는다(AgentChatParts.tsx ChatLine). 이름은 툴팁과 aria-label로만 보인다.
 * title="" 은 줄 버튼의 title(대화 제목)이 표지 위에서 겹쳐 뜨지 않게 한다
 */
export function ChatMark({ rid, projects }: { rid: string; projects?: { id: string; title: string }[] }) {
  const name = chatPlaceName(rid, projects)
  const common = { 'data-ui': '대화 대상 표지', role: 'img', 'aria-label': name, 'data-tip': name, title: '' }
  if (rid === CENTRAL_RID || rid === DEBATE_RID) return <span className="place-mark app" {...common}><img src="/icon.svg" alt="" draggable={false} /></span>
  if (rid === APP_RID) return <span className="place-mark boxed" {...common}>{Icon.branch}</span>
  if (rid === LIBRARY_RID) return <span className="place-mark boxed" {...common}>{Icon.library}</span>
  return <span className="place-mark" style={{ background: projectColor(rid) }} {...common}>{initials(name)}</span>
}
