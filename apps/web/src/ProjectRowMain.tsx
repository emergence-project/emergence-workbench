// 홈 프로젝트 목록 한 줄의 가운데 칸 (HomePage.tsx ProjectRow): 머리 글자 네모 · 이름 · "성격 · 설명".
// 프로젝트 제안 카드(AgentProjectCard.tsx)가 만들 프로젝트를 홈에서 보일 모양 그대로 미리 보이려고 따로 둔다
import type { HTMLAttributes, ReactNode } from 'react'
import { initials, projectColor } from './format'
import { PROJECT_KIND_LABEL } from './projectProfile'
import type { ResearchListItem } from './api'
import { oneLineText } from './docPreviewText'
import { ProjectIntroLine } from './ProjectIntro'

export function ProjectMain({ id, title, path, kind, question, avTip, drag, badge, children }: {
  /** 머리 글자 네모의 색을 정하는 id (아직 없는 프로젝트는 제목) */
  id: string; title: string; path?: string; kind: ResearchListItem['kind']; question?: string
  avTip?: string; drag?: HTMLAttributes<HTMLSpanElement>; children?: ReactNode
  /** 머리 글자 네모 오른쪽 위의 수 (확인 필요, 12/28) */
  badge?: ReactNode
}) {
  return (
    <span className="hp-main">
      {/* 머리 글자 네모를 두 줄 높이로 키우고, 이름과 "성격 · 설명"을 그 오른쪽에 (10/7 작업 탭 시안 "홈") */}
      <span className="card-av hp-av" style={{ background: projectColor(id) }} title={avTip} {...drag}><span aria-hidden>{initials(title)}</span>{badge}</span>
      <span className="hp-name" data-ui="프로젝트 이름">
        <span className="t-name" title={path?.replace(/^\/Users\/[^/]+/, '~')}>{title}</span>
      </span>
      <span className="hp-desc" data-ui="한 줄 설명" title={question && oneLineText(question)}><b>{PROJECT_KIND_LABEL[kind]}</b>{question && <> · <ProjectIntroLine text={question} /></>}</span>
      {children}
    </span>
  )
}
