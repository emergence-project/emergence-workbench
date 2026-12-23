import { MemoText } from './memo'
import { MathText } from './parts/cardParts'
import { Clamp } from './parts/Clamp'
import { useWidgetGrow } from './parts/WidgetGrid'
import { oneLineText } from './docPreviewText'
import { RepoPathContext } from './repoPaths'

/**
 * 프로젝트 설명(기본 소개)의 모습 (12/23 피드백 09:12).
 * 목록 · 수식 · 노트 링크를 모두 그린다(기록과 같은 MemoText). 링크를 누르면 그 노트가 작업 화면 탭으로 열린다
 */
export function ProjectIntro({ rid, text }: { rid: string; text: string }) {
  return <RepoPathContext.Provider value={{ rid }}><MemoText text={text} /></RepoPathContext.Provider>
}

/** 현황판의 설명: 여섯 줄이 넘으면 「더 보기」로 접는다. 소개 위젯은 내용만큼 늘어 아래의 성격 · 분야가 잘리지 않는다 */
export function ProjectIntroFolded({ rid, text }: { rid: string; text: string }) {
  useWidgetGrow(true)
  return <Clamp lines={6} ui="설명 더 보기"><ProjectIntro rid={rid} text={text} /></Clamp>
}

/** 홈 카드 · 홈 목록의 한 줄: 목록 표시와 링크 주소를 빼고 글과 수식만 */
export function ProjectIntroLine({ text }: { text: string }) {
  return <MathText text={oneLineText(text)} />
}
