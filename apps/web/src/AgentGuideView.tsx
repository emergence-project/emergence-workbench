import { Fragment, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { agentGuide, agentGuideSkills, protectedList, type AgentGuide } from './api/about'
import { agentMcpApi } from './api'
import { useProjects } from './AgentChatParts'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { qk } from './queries'
import { go } from './router'
import { Select } from './parts/Select'

type Kind = AgentGuide['kind']

/** 펼친 줄의 한 항목: 무엇 · 고치는 곳 (없으면 보기만) */
interface Item { text: ReactNode; edit?: ReactNode }
const link = (label: string, to: Parameters<typeof go>[0]) => <button className="a" onClick={() => go(to)}>{label}</button>

const APP_RULES = (dev: boolean): Item => ({
  text: dev ? t('앱 원칙: 작업 원칙 · 개발 원칙 · 관리 방침', 'App principles: working, development, how changes land') : t('앱 원칙: 작업 원칙', 'App principles: working'),
  edit: link(t('소개 › 원칙', 'About › Principles'), { page: 'about', part: 'principles' }),
})
const USER_RULES = (dev: boolean): Item => ({
  text: dev ? t('사용자 원칙: 모든 에이전트 · 앱 개발', 'Your principles: all agents, app development') : t('사용자 원칙: 모든 에이전트 · 연구', 'Your principles: all agents, research'),
  edit: link(t('공통 규칙', 'Common rules'), { page: 'settings', part: 'agents', sub: 'rules' }),
})

/** 훅 (agentRunner.ts의 hooks와 같은 목록: aboutHook · allowedHook은 앱을 고치는 대화, anchorHook은 중앙이 아닌 대화) */
const ANCHOR = () => t('대화를 요약한 뒤: 사용자의 지시를 다시 붙임', 'After a conversation is summarized: adds your instructions back')
const APP_HOOKS = () => [
  t('파일을 읽거나 고친 뒤: 그 파일의 소개 절을 건넴', 'After reading or editing a file: hands over its About section'),
  t('보호 경로를 허락받은 뒤: 허락받았다고 알림', 'After you allow a protected path: says it was allowed'),
  ANCHOR(),
]

interface KindInfo {
  kind: Kind
  name: string
  /** 표의 칸 넷 */
  cells: { guide: string; skills: string; hooks: string; tools: string }
  guide: Item[]
  hooks: string[]
  tools: string
}

/** 대화 종류마다 받는 것 (소개 › 에이전트가 받는 지침의 「대화 종류마다 받는 도구」와 같은 내용) */
const KINDS = (): KindInfo[] => {
  const both = t('사용자 · 저장소', 'Yours, repository')
  const app = t('앱 · 사용자', 'App, yours')
  const pr = { hooks: String(APP_HOOKS().length), tools: t('읽기 · PR', 'Read, PRs') }
  const prTools = t('앱 도구: 읽기 · PR 올리기와 합치기 · 시안 묻기 · 대화 읽기', 'App tools: read, open and merge PRs, ask about mockups, read conversations')
  return [
    { kind: 'outside', name: t('앱 밖 개발', 'Developing outside'), cells: { guide: app, skills: both, hooks: t('도구 설정', 'Tool settings'), tools: t('읽기 · 연구 기록 · 피드백', 'Read, records, feedback') },
      guide: [APP_RULES(true), USER_RULES(true)], hooks: [], tools: t('앱 도구: 읽기 · 연구 기록 · 피드백 처리', 'App tools: read, research records, feedback handling') },
    { kind: 'app', name: t('앱 고치기', 'App fixes'), cells: { guide: app, skills: both, ...pr }, guide: [APP_RULES(true), USER_RULES(true)], hooks: APP_HOOKS(), tools: prTools },
    { kind: 'feedback', name: t('피드백 처리', 'Feedback'), cells: { guide: t('앱 · 사용자 · 피드백 규칙', 'App, yours, feedback rules'), skills: both, ...pr },
      guide: [APP_RULES(true), USER_RULES(true), { text: t('피드백 처리 규칙', 'Feedback handling rules'), edit: link(t('소개 › 피드백', 'About › Feedback'), { page: 'about', part: 'feedback' }) }], hooks: APP_HOOKS(), tools: prTools },
    { kind: 'central', name: t('중앙', 'Central'), cells: { guide: app, skills: t('사용자', 'Yours'), hooks: t('없음', 'None'), tools: t('읽기 · 대화 · 결정', 'Read, conversations, decisions') },
      guide: [APP_RULES(false), USER_RULES(false)], hooks: [], tools: t('앱 도구: 읽기 · 대화 열고 정리하기 · 결정 · 저장소', 'App tools: read, open and tidy conversations, decisions, repositories') },
    { kind: 'project', name: t('프로젝트', 'Project'), cells: { guide: t('앱 · 사용자 · 저장소', 'App, yours, repository'), skills: both, hooks: '1', tools: t('읽기 · 연구 기록', 'Read, records') },
      guide: [APP_RULES(false), USER_RULES(false)], hooks: [ANCHOR()], tools: t('앱 도구: 읽기 · 연구 기록 · 노트 · 흐름', 'App tools: read, records, notes, flows') },
  ]
}

/** 받는 글 하나: 펼칠 때 읽는다. 대화를 열 때 프롬프트에 넣는 글과 같은 함수의 결과 (서버 agentGuide.ts) */
export function GuideText({ kind, project }: { kind: Kind; project?: string }) {
  const q = useQuery({ queryKey: ['agent-guide', kind, project ?? ''], queryFn: () => agentGuide(kind, project), refetchOnMount: 'always' })
  if (q.error) return <p className="error-text">{t(`받는 지침을 읽지 못했습니다: ${q.error.message}`, `Could not read the guidance: ${q.error.message}`)}</p>
  if (!q.data) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  return <div className="guide-text" data-ui="받는 지침 글"><ObsidianMarkdown text={q.data.text} /></div>
}

/** 펼친 줄의 한 묶음: 이름 · 항목마다 고치는 곳 */
function Group({ name, items }: { name: string; items: Item[] }) {
  return (
    <div className="guide-group" data-ui={`받는 것 ${name}`}>
      <span className="guide-group-name">{name}</span>
      <ul>{items.map((it, i) => <li key={i}><span>{it.text}</span><span className="guide-edit">{it.edit ?? t('보기만', 'View only')}</span></li>)}</ul>
    </div>
  )
}

/** 펼친 줄: 지침 · 스킬 · 훅 · 도구와 고치는 곳. 받는 글 전체는 한 번 더 눌러 읽는다 */
function KindDetail({ info }: { info: KindInfo }) {
  const { kind } = info
  const projects = useProjects()
  const [pick, setPick] = useState('')
  const [full, setFull] = useState(false)
  const rid = kind === 'project' ? pick || projects?.[0]?.id : undefined
  const ready = kind !== 'project' || !!rid
  const skills = useQuery({ queryKey: ['agent-guide-skills', kind, rid ?? ''], queryFn: () => agentGuideSkills(kind, rid), enabled: ready, refetchOnMount: 'always' })
  const mcp = useQuery({ queryKey: qk.agentMcp, queryFn: agentMcpApi.list, enabled: kind !== 'outside' })
  if (!ready) return <p className="muted">{projects ? t('등록한 프로젝트가 없습니다', 'No projects are registered') : t('읽는 중…', 'Loading…')}</p>
  const tools = () => link(t('에이전트 도구와 연결', 'Agent tools and connections'), { page: 'settings', part: 'agents', sub: 'tools' })
  const servers = mcp.data?.servers.filter((s) => s.use === 'all' || s.use === kind).map((s) => s.name) ?? []
  const skillItems: Item[] = skills.data ? [
    ...skills.data.repo.map((s): Item => {
      const [part, anchor] = s.section?.split('/') ?? []
      return { text: s.name, edit: part ? link(t('소개의 그 절', 'Its About section'), { page: 'about', part, ...(anchor && { anchor }) }) : <code>.claude/skills/</code> }
    }),
    ...(skills.data.user.length ? [{ text: t(`사용자 스킬: ${skills.data.user.join(' · ')}`, `Your skills: ${skills.data.user.join(', ')}`), edit: <code>~/.claude/skills/</code> }] : []),
  ] : [{ text: skills.error?.message ?? t('읽는 중…', 'Loading…') }]
  return (
    <div className="guide-detail">
      {kind === 'project' && <label className="guide-pick">{t('프로젝트', 'Project')}{' '}
        <Select className="set-pick" value={rid} onChange={(e) => setPick(e.target.value)}>
          {projects?.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </Select>
      </label>}
      <Group name={t('지침', 'Guidance')} items={[...info.guide, ...(rid ? [{ text: t('저장소 규칙: AGENTS.md', 'Repository rules: AGENTS.md'), edit: link(t('프로젝트 정보 › 규칙', 'Project info › Rules'), { page: 'agents', rid }) }] : [])]} />
      <Group name={t('스킬', 'Skills')} items={skillItems.length ? skillItems : [{ text: t('없음', 'None'), edit: '' }]} />
      <Group name={t('훅', 'Hooks')} items={kind === 'outside'
        ? [{ text: t('Claude Code · Codex의 설정을 따름', 'Follows the settings of Claude Code and Codex'), edit: '' }]
        : info.hooks.length ? info.hooks.map((text) => ({ text })) : [{ text: t('없음', 'None'), edit: '' }]} />
      <Group name={t('도구', 'Tools')} items={[{ text: info.tools }, ...(servers.length ? [{ text: t(`연결한 MCP 서버: ${servers.join(' · ')}`, `Connected MCP servers: ${servers.join(', ')}`), edit: tools() }] : [])]} />
      <button className="a" aria-expanded={full} data-ui="받는 글 전체 보기" onClick={() => setFull(!full)}>{full ? t('받는 글 접기', 'Hide the full text') : t('받는 글 전체 보기', 'Show the full text')}</button>
      {full && <GuideText kind={kind} project={rid} />}
    </div>
  )
}

/**
 * 설정 › 에이전트 › 지침 · 스킬 · 훅 (12/5 할 일 34, 사용자가 고른 시안): 대화 종류마다 받는 지침 · 스킬 · 훅 · 도구를 표 하나에서 보고, 줄을 펼치면 고치는 곳으로 간다. 읽기만.
 * 종류별 · 프로젝트별로 층을 더하고 빼는 길은 아직 없다 (STATUS 할 일 27: 개인 저장소의 에이전트 폴더로 고친다).
 */
export function AgentGuidesPage() {
  const [open, setOpen] = useState<Kind | null>(null)
  return (<>
    <p className="set-desc guide-desc">{t('대화 종류마다 에이전트가 받는 지침 · 스킬 · 훅 · 도구입니다. 줄을 누르면 내용과 고치는 곳이 보입니다.', 'The guidance, skills, hooks and tools agents receive, by conversation kind. Press a row for the details and where to edit them.')}</p>
    <div className="ag-table-box" data-ui="대화 종류마다 받는 것">
      <table className="ag-table ag-guides">
        <thead><tr><th>{t('대화', 'Conversation')}</th><th>{t('지침', 'Guidance')}</th><th>{t('스킬', 'Skills')}</th><th>{t('훅', 'Hooks')}</th><th>{t('도구', 'Tools')}</th></tr></thead>
        <tbody>
          {KINDS().map((k) => <Fragment key={k.kind}>
            <tr className={open === k.kind ? 'open' : ''} data-ui={`받는 지침 ${k.kind}`} onClick={() => setOpen(open === k.kind ? null : k.kind)}>
              <td><button className="guide-row-name" aria-expanded={open === k.kind}><span className="tree-chev" aria-hidden><span>›</span></span>{k.name}</button></td>
              <td data-label={t('지침', 'Guidance')}>{k.cells.guide}</td>
              <td data-label={t('스킬', 'Skills')}>{k.cells.skills}</td>
              <td data-label={t('훅', 'Hooks')}>{k.cells.hooks}</td>
              <td data-label={t('도구', 'Tools')}>{k.cells.tools}</td>
            </tr>
            {open === k.kind && <tr className="ag-extra"><td colSpan={5}><KindDetail info={k} /></td></tr>}
          </Fragment>)}
        </tbody>
      </table>
    </div>
    <p className="set-desc">{t('앱 안의 Codex · Gemini 대화는 스킬과 훅을 받지 않습니다.', 'Codex and Gemini conversations in the app do not get skills or hooks.')}</p>
    <h3 className="set-h3">{t('보호 경로', 'Protected paths')}</h3>
    <p className="set-desc">{t('앱 고치기 대화는 이 경로를 고치기 전에 나에게 묻습니다.', 'App fixes conversations ask you before changing these paths.')}</p>
    <div data-ui="받는 지침 보호 경로"><ProtectedPaths /></div>
  </>)
}

/** 보호 경로 (12/4 D3): 앱 고치기 대화가 고치기 전에 사용자에게 묻는 경로. 판정과 같은 함수로 읽는다 (서버 protectedList.ts) */
function ProtectedPaths() {
  const q = useQuery({ queryKey: ['agent-guide-protected'], queryFn: protectedList })
  if (q.error) return <p className="error-text">{t(`보호 경로를 읽지 못했습니다: ${q.error.message}`, `Could not read the protected paths: ${q.error.message}`)}</p>
  if (!q.data) return <p className="muted">{t('읽는 중…', 'Loading…')}</p>
  if (!q.data.paths) return <p className="error-text">{t('보호 목록을 읽지 못해, 앱 고치기 대화가 모든 파일을 고치기 전에 묻습니다', 'The protected list could not be read, so App fixes conversations ask before changing any file')}</p>
  return <ul className="guide-protected">{q.data.paths.map((p) => <li key={p}><code>{p}</code></li>)}</ul>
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
