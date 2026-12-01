import { LIBRARY_RID } from '@rw/core'
import { initials, projectColor } from './format'
import { t } from './i18n'
import { Icon } from './icons'

/**
 * 대화가 열린 곳의 작은 표시 (12/1 피드백 「어느 프로젝트에서 연 대화인지 힌트」): 왼쪽 레일과 같은 모양 · 같은 색 계산.
 * 연구 프로젝트는 레일의 머리글자 정사각형(initials · projectColor), 지식 라이브러리는 레일의 지식 아이콘.
 * 레일에 맞는 표시가 없는 곳(중앙 · 토론 · 앱 고치기)은 그리지 않는다(새 기호를 만들지 않는다).
 */
export function placeName(rid: string, projects?: { id: string; title: string }[]): string {
  return rid === LIBRARY_RID ? t('지식 라이브러리', 'Knowledge library') : projects?.find((p) => p.id === rid)?.title ?? rid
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
