import { useQuery } from '@tanstack/react-query'
import { agentGuide, type AgentGuide } from './api/about'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'

type Kind = AgentGuide['kind']

/** 받는 글 하나: 펼칠 때 읽는다. 대화를 열 때 프롬프트에 넣는 글과 같은 함수의 결과 (서버 agentGuide.ts) */
export function GuideText({ kind, project }: { kind: Kind; project?: string }) {
  const q = useQuery({ queryKey: ['agent-guide', kind, project ?? ''], queryFn: () => agentGuide(kind, project), refetchOnMount: 'always' })
  if (q.error) return <p className="error-text">{t(`받는 지침을 읽지 못했습니다: ${q.error.message}`, `Could not read the guidance: ${q.error.message}`)}</p>
  if (!q.data) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  return <div className="guide-text" data-ui="받는 지침 글"><ObsidianMarkdown text={q.data.text} /></div>
}
