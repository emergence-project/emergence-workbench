import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentGuide, type AgentGuide } from './api/about'
import { useProjects } from './AgentChatParts'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { go } from './router'

type Kind = AgentGuide['kind']

/** 대화 종류마다 이름과 받는 층 (소개 › 에이전트가 받는 지침) */
const KINDS: { kind: Kind; name: () => string; desc: () => string }[] = [
  { kind: 'outside', name: () => t('앱 밖 개발 (Claude Code · Codex)', 'Developing outside (Claude Code, Codex)'),
    desc: () => t('저장소의 AGENTS.md와, 두 도구의 사용자 파일에 쓴 사용자 원칙(모든 에이전트 · 앱 개발)', 'The repository AGENTS.md, and your principles (all agents, app development) written into both tools\' user files') },
  { kind: 'app', name: () => t('앱 고치기', 'App fixes'),
    desc: () => t('앱 원칙(작업 · 개발 원칙 · 관리 방침)과 사용자 원칙(모든 에이전트 · 앱 개발)', 'App principles (working, development, how changes land) and your principles (all agents, app development)') },
  { kind: 'feedback', name: () => t('피드백 처리', 'Feedback'),
    desc: () => t('앱 고치기와 같은 층에 피드백 처리 규칙(소개 › 피드백)', 'The same layers as app fixes, plus the feedback handling rules (About › Feedback)') },
  { kind: 'central', name: () => t('중앙', 'Central'),
    desc: () => t('앱 원칙 가운데 작업 원칙과 사용자 원칙(모든 에이전트 · 연구)', 'The working principles among the app principles, and your principles (all agents, research)') },
  { kind: 'project', name: () => t('프로젝트', 'Project'),
    desc: () => t('중앙과 같은 층에 그 저장소의 AGENTS.md(저장소 규칙)', 'The same layers as central, plus that repository\'s AGENTS.md (repository rules)') },
]

/** 받는 글 하나: 펼칠 때 읽는다. 대화를 열 때 프롬프트에 넣는 글과 같은 함수의 결과 (서버 agentGuide.ts) */
export function GuideText({ kind, project }: { kind: Kind; project?: string }) {
  const q = useQuery({ queryKey: ['agent-guide', kind, project ?? ''], queryFn: () => agentGuide(kind, project), refetchOnMount: 'always' })
  if (q.error) return <p className="error-text">{t(`받는 지침을 읽지 못했습니다: ${q.error.message}`, `Could not read the guidance: ${q.error.message}`)}</p>
  if (!q.data) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  return <div className="guide-text" data-ui="받는 지침 글"><ObsidianMarkdown text={q.data.text} /></div>
}

/** 접은 줄 하나: 펼치기 전에는 읽지 않는다 */
function GuideRow({ kind, name, desc, children }: { kind: Kind; name: string; desc: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="guide-row" data-ui={`받는 지침 ${kind}`} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><span className="guide-row-name">{name}</span> <span className="muted">{desc}</span></summary>
      {open && (children ?? <GuideText kind={kind} />)}
    </details>
  )
}

function ProjectGuide() {
  const projects = useProjects()
  const [pick, setPick] = useState<string>('')
  const rid = pick || projects?.[0]?.id
  if (!projects) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  if (!rid) return <p className="muted">{t('등록한 프로젝트가 없습니다', 'No projects are registered')}</p>
  return (<>
    <label className="guide-pick">{t('프로젝트', 'Project')}{' '}
      <select className="rs-select set-pick" value={rid} onChange={(e) => setPick(e.target.value)}>
        {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
    </label>
    <GuideText kind="project" project={rid} />
  </>)
}

/**
 * 설정 › 에이전트 › 받는 지침 (12/4 D1): 대화 종류마다 에이전트가 받는 글을 펼쳐 읽는다. 읽기만.
 * 고치는 곳은 층마다 하나다: 앱 원칙은 소개 › 원칙, 사용자 원칙은 설정 › 공통 규칙, 저장소 규칙은 그 저장소의 AGENTS.md.
 * 종류별 · 프로젝트별로 층을 더하고 빼는 길은 아직 없다 (STATUS 할 일 27: 개인 저장소의 에이전트 폴더로 고친다).
 */
export function AgentGuidesPage() {
  return (<>
    <p className="set-desc guide-desc">{t('대화 종류마다 에이전트가 받는 지침입니다. 앱 안 대화는 대화를 열 때 이 글을 프롬프트에 넣습니다. 읽기만 하고, 고치는 곳은 층마다 하나입니다.', 'The guidance agents receive, by conversation kind. Conversations in the app get this text in their prompt when they open. This page is read only; each layer is edited in one place.')}</p>
    <ul className="guide-where" data-ui="받는 지침 고치는 곳">
      <li>{t('앱 원칙', 'App principles')}: <button className="a" onClick={() => go({ page: 'about', part: 'principles' })}>{t('소개 › 원칙', 'About › Principles')}</button>{' '}
        <span className="muted">{t('(앱 고치기 대화로 고침)', '(edited through an App fixes conversation)')}</span></li>
      <li>{t('사용자 원칙', 'Your principles')}: <button className="a" onClick={() => go({ page: 'settings', part: 'rules' })}>{t('설정 › 공통 규칙', 'Settings › Common rules')}</button></li>
      <li>{t('저장소 규칙', 'Repository rules')}: {t('프로젝트 정보 › 규칙 (그 저장소의 AGENTS.md)', 'Project info › Rules (that repository\'s AGENTS.md)')}</li>
    </ul>
    <div className="guide-rows">
      {KINDS.map((k) => <GuideRow key={k.kind} kind={k.kind} name={k.name()} desc={k.desc()}>{k.kind === 'project' ? <ProjectGuide /> : undefined}</GuideRow>)}
    </div>
  </>)
}

/** 프로젝트 정보 › 규칙의 접은 줄: 이 프로젝트의 대화가 받는 지침 전체 */
export function ProjectGuideRow({ rid }: { rid: string }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="guide-row" data-ui="이 프로젝트의 대화가 받는 지침" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><span className="guide-row-name">{t('이 프로젝트의 대화가 받는 지침', 'Guidance this project\'s conversations receive')}</span> <span className="muted">{t('앱 원칙 · 사용자 원칙 · 이 저장소의 규칙을 합친 글', 'App principles, your principles and this repository\'s rules combined')}</span></summary>
      {open && <GuideText kind="project" project={rid} />}
    </details>
  )
}
