import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentGuide, type AgentGuide } from './api/about'
import { aboutPlaceOf } from './about/places'
import { AgentGuideTab } from './AgentEnvironments'
import type { GuideTarget } from './agentGuideNames'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { go } from './router'
import { TextButton } from './parts/Button'

type Kind = AgentGuide['kind']

/** 받는 글 하나: 펼칠 때 읽는다. 대화를 열 때 프롬프트에 넣는 글과 같은 함수의 결과 (서버 agentGuide.ts) */
export function GuideText({ kind, project }: { kind: Kind; project?: string }) {
  const q = useQuery({ queryKey: ['agent-guide', kind, project ?? ''], queryFn: () => agentGuide(kind, project), refetchOnMount: 'always' })
  if (q.error) return <p className="error-text">{t(`받는 지침을 읽지 못했습니다: ${q.error.message}`, `Could not read the guidance: ${q.error.message}`)}</p>
  if (!q.data) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  return <div className="guide-text" data-ui="받는 지침 글"><ObsidianMarkdown text={q.data.text} /></div>
}

/**
 * 설정 › 에이전트 › 지침 · 스킬 · 훅 (명세 133 PR 3): 앱 문서의 「에이전트 지침」 탭에 놓을 화면(AgentGuideTab)을 여기에 먼저 둔다.
 * 탭이 생기면 이 쪽에는 그 탭으로 가는 줄 하나만 남긴다. 소개 폴더의 글(지침을 다루는 법 · 디자인 원칙)은 소개에서 연다
 */
export function AgentGuidesPage() {
  const [trail, setTrail] = useState<GuideTarget[]>([])
  const open = (to: GuideTarget) => {
    const place = to.kind === 'doc' && to.about && !/^(AGENTS\.md|\.agents\/)/.test(to.path) ? aboutPlaceOf(to.about) : undefined
    if (place) go({ page: 'about', part: place.part, anchor: place.anchor })
    else setTrail([...trail, to])
  }
  return <>
    {trail.length > 0 && <p className="ag-back"><TextButton sm data-ui="지침 뒤로" onClick={() => setTrail(trail.slice(0, -1))}>{t('‹ 뒤로', '‹ Back')}</TextButton></p>}
    <AgentGuideTab at={trail.at(-1)} onOpen={open} />
  </>
}
