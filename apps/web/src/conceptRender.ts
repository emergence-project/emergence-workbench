// 개념노트 · 노트 본문을 그릴 때의 매크로 · 그림 (ConceptNotes.tsx에서 나눔: 노트 부품들이 개념노트 화면을 거꾸로 부르지 않게)
import { useMemo } from 'react'
import { conceptsApi } from './api'
import { useConceptMacros } from './conceptMacros'
import { useFigureUrl } from './figureEmbed'
import type { RenderOptions } from './ObsidianMarkdown'
import { href } from './router'

/** rid: 그 프로젝트의 노트를 그릴 때 (![[그림]]을 그 프로젝트 전용 그림에서 먼저 찾는다) */
export function useConceptRender(rid?: string): RenderOptions {
  const macros = useConceptMacros()
  const figure = useFigureUrl(rid)
  return useMemo(() => ({ macros, assetUrl: conceptsApi.assetUrl, ...(figure && { figure }), ...(rid && { claimHref: (r) => href({ page: 'task', rid, task: r.task, claim: r.claim }) }) }), [macros, figure, rid])
}
