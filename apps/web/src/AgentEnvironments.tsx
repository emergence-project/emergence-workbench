/**
 * 앱 문서 › 에이전트 지침 (명세 133 PR 3): 에이전트가 환경마다 실제로 받는 글을 읽는다. 읽기만 한다.
 * 보이는 글은 서버가 대화를 열 때 쓰는 함수로 만든 것이다 (서버 agentEnvironments.ts). 안내는 마크다운으로 그리지 않고 받은 글자 그대로 보인다:
 * 그리면 <command> 같은 글자가 사라진다.
 */
import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID, myGuideOf } from '@rw/core'
import { AGENT_ENVS, BRIEF_GROUPS, type AgentEnv, type AgentEnvironment, type AgentEnvironments, type EnvFile, type GuideDoc } from '@rw/core/contract/agentEnvironments'
import { mdSection } from './about/md'
import { gist, LockMark } from './appdocs/docParts'
import { agentMcpApi } from './api'
import { agentEnvironment, agentEnvironments } from './api/agentEnvironments'
import { useProjects } from './AgentChatParts'
import { bundleName, bundleSum, envName, groupName, guideSubs, hookName, shortLength, whenName, locksName, type GuideBundleId, type GuidePage, type GuideTarget } from './agentGuideNames'
import { lang, plural, t } from './i18n'
import { MyGuideBanner, MyGuideIntro, MyGuideRow, MyGuidesMenu, useMyGuides } from './MyGuides'
import { Icon } from './icons'
import { libraryDocRoute, useLibraryDocs } from './LibraryDocs'
import { TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { cx } from './parts/cx'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'
import { ProtectedPaths } from './ProtectedPaths'
import { qk } from './queries'
import { go, type Route } from './router'
import { FoldRow } from './RuleRows'

type Open = (to: GuideTarget) => void
/** 공통 규칙을 고치는 화면 */
const COMMON_RULES: Route = { page: 'settings', part: 'agents', sub: 'rules' }
/** 폴더(양식)는 폴더 이름 */
const baseName = (p: string) => p.replace(/\/$/, '').split('/').at(-1)!
/** 소개 절의 한 줄 요약. 상자에는 코드 표시 없이 글자만 */
const words = (w: { ko: string; en: string } | null) => (w ? w[lang].replaceAll('`', '') : '')

/** 첫 화면 자료: 왼쪽 목록의 하위 줄(guideSubs)도 같은 것을 쓴다 */
export const useAgentEnvironments = () => useQuery({ queryKey: qk.agentEnvironments, queryFn: agentEnvironments, refetchOnMount: 'always' })

function Loading({ error, what }: { error: Error | null; what: string }) {
  return error ? <p className="error-text">{t(`${what}: 읽지 못했습니다. ${error.message}`, `${what}: could not be read. ${error.message}`)}</p> : <p className="muted">{t('읽는 중…', 'Loading…')}</p>
}

function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <header><h1 className="h-title">{title}</h1>{children && <p className="h-sub">{children}</p>}</header>
}

function Section({ title, count, more, end, children }: { title: string; count?: number; more?: ReactNode; /** 제목 줄 끝의 ⋯ */ end?: ReactNode; children: ReactNode }) {
  return <section className="info-sec"><h2>{title}{count !== undefined && <span className="muted">{count}</span>}{more}{end}</h2>{children}</section>
}

/** 상자 하나: 제목 · 한 줄 · 파일 이름 (12/24 사용자 결정). many = 여러 장인 묶음, line = 환경의 한 줄 */
function Box({ title, sum, meta, file, many, line, locked, ui, onOpen }: { title: string; sum?: string; meta?: ReactNode; file?: string; many?: boolean; line?: boolean; locked?: boolean; ui: string; onOpen(): void }) {
  // 카드 어디를 눌러도 열린다. 키보드는 제목 단추로
  return <li><Card link line={line} data-ui={ui} onClick={onOpen}
    top={<><span className="ag-doc-ico" aria-hidden>{many ? Icon.papers : Icon.manuscript}</span><TextButton inherit className="kcard-title">{title}</TextButton>{locked && <LockMark />}{meta && <span className="ag-doc-meta">{meta}</span>}</>}
    bottom={file && <code className="ag-doc-file">{file}</code>}>{sum && <p className="ag-doc-sum">{sum}</p>}</Card></li>
}
const Boxes = ({ two, tight, children }: { two?: boolean; tight?: boolean; children: ReactNode }) => <ul className={cx('ag-docs', two && 'is-two', tight && 'is-tight')}>{children}</ul>

const whoOf = (d: GuideDoc) => (d.envs.length === AGENT_ENVS.length ? t('모든 환경이 받음', 'Received everywhere') : d.envs.map(envName).join(' · '))

function DocBox({ doc, onOpen, who, locked }: { doc: GuideDoc; onOpen: Open; who?: boolean; locked?: boolean }) {
  const title = doc.title[lang], file = baseName(doc.path)
  return <Box ui="지침 글" title={title} locked={locked} sum={gist(words(doc.summary))} meta={who && whoOf(doc)} file={file === title || file === 'SKILL.md' ? undefined : file} onOpen={() => onOpen({ kind: 'doc', path: doc.path })} />
}

/** 사용자의 글 한 줄: 바로 고치는 화면을 연다 */
const LineBox = ({ ui, title, meta, to }: { ui: string; title: string; meta?: string; to: Route }) => <Box line ui={ui} title={title} meta={meta} onOpen={() => go(to)} />

/** 프로젝트 규칙: 누르면 그 자리에서 프로젝트마다 한 줄, 그 줄은 프로젝트 정보의 규칙을 연다 */
function ProjectRules({ projects }: { projects: Named[] }) {
  const [shown, setShown] = useState(false)
  return <li><Card link line data-ui="프로젝트 규칙 묶음" onClick={() => setShown(!shown)}
    top={<><span className="ag-doc-ico" aria-hidden>{Icon.papers}</span><TextButton inherit className="kcard-title" aria-expanded={shown}>{t('프로젝트 규칙', 'Project rules')}</TextButton>
      <span className="ag-doc-meta">{t(`그 프로젝트의 대화가 받음 · 프로젝트 ${projects.length}`, `Received by conversations of that project · ${plural(projects.length, 'project')}`)}</span></>} />
    {shown && <ul className="ag-docs is-tight ag-in">{projects.map((p) => <LineBox key={p.id} ui="프로젝트 규칙" title={p.title} to={{ page: 'agents', rid: p.id }} />)}</ul>}
  </li>
}

type Named = { id: string; title: string }
/** 사용자가 바로 고치는 글: 공통 규칙 · 프로젝트 규칙과 라이브러리의 운영 문서 */
export interface MyGuides { projects: Named[]; library: { file: string; title?: string }[] }

function MySections({ projects, library }: MyGuides) {
  return <>
    <Section title={t('내 규칙', 'My rules')} count={projects.length ? 2 : 1}>
      <p className="ag-note">{t('중앙과 프로젝트 · 라이브러리 대화가 받는 내 글입니다. 바로 고치고, 다음 대화부터 적용됩니다.', 'Your own texts, received by Central, project and library conversations. Edit them directly; they apply from the next conversation.')}</p>
      <Boxes tight>
        <LineBox ui="공통 규칙" title={t('공통 규칙', 'Common rules')} meta={t('중앙 · 프로젝트 · 라이브러리가 받음', 'Received by Central, projects and the library')} to={COMMON_RULES} />
        {projects.length > 0 && <ProjectRules projects={projects} />}
      </Boxes>
    </Section>
    {library.length > 0 && <Section title={t('라이브러리', 'Library')} count={library.length}>
      <p className="ag-note">{t('공유 라이브러리의 운영 문서입니다. 잠긴 글이 아니어서 바로 고칩니다. 저장하면 라이브러리의 파일이 바뀝니다.', 'Operating documents of the shared library. They are not locked, so you edit them directly. Saving changes the file in the library.')}</p>
      <Boxes tight>{library.map((d) => <LineBox key={d.file} ui="라이브러리 문서" title={d.file} meta={d.title} to={libraryDocRoute(d.file)} />)}</Boxes>
    </Section>}
  </>
}

/** 첫 화면: AGENTS.md · 양식 · 환경 · 내 규칙 · 라이브러리 · 지침 · 지침을 다루는 법. 관리자 앱이 아니면 앱 개발의 글(AGENTS.md · 양식 · 지침 · 다루는 법)이 없다 */
export function AgentGuideHome({ data, admin = true, mine, onOpen }: { data: AgentEnvironments; admin?: boolean; mine?: MyGuides; onOpen: Open }) {
  const { docs } = data
  const bundle = (id: GuideBundleId) => docs[id].length > 0 && <Box key={id} many ui={`지침 묶음 ${id}`} title={bundleName(id)} sum={bundleSum(id)} meta={t(`글 ${docs[id].length}`, `${docs[id].length} texts`)} onOpen={() => onOpen({ kind: 'bundle', id })} />
  const subs = guideSubs(data, admin), top = subs.filter((s) => s.to.kind !== 'env')
  const guides = [bundle('rules'), bundle('skills'), docs.design && <DocBox key="design" doc={docs.design} onOpen={onOpen} />, bundle('manage')].filter(Boolean)
  return <div className="ag-guide" data-ui="에이전트 지침">
    <Head title={t('에이전트 지침', 'Agent guides')}>{t('에이전트는 일하는 환경에 따라 다른 글을 받습니다. 환경을 누르면 실제로 받는 글이 보입니다.', 'Agents receive different texts depending on where they work. Press an environment to read what it really receives.')}</Head>
    {top.length > 0 && <Boxes>{top.map((s) => (s.to.kind === 'bundle' ? bundle(s.to.id) : s.to.kind === 'doc' && <Box key={s.key} ui="지침 글" title={s.name} sum={t('앱을 개발하는 에이전트가 맨 먼저 받습니다. 중앙은 「작업 원칙」 절만 받고, 프로젝트 대화는 받지 않습니다.', 'Agents that develop the app receive it first. Central receives only its “Working principles” section, and project conversations do not receive it.')} onOpen={() => onOpen(s.to)} />))}</Boxes>}
    <Section title={t('환경', 'Environments')} count={subs.length - top.length}>
      <Boxes tight>{subs.flatMap(({ key, name, to }) => {
        const e = to.kind === 'env' && data.envs.find((x) => x.id === to.id)
        return e ? [<Box key={key} many line ui={`환경 ${e.id}`} title={name} onOpen={() => onOpen(to)}
          meta={<>{t(`글 파일 ${e.files}`, `${e.files} text files`)}{e.chars !== null && ` · ${t(`늘 받는 길이 ${shortLength(e.chars)}`, `always ${shortLength(e.chars)}`)}`}</>} />] : []
      })}</Boxes>
    </Section>
    {mine && <MySections {...mine} />}
    {admin && guides.length > 0 && <Section title={t('지침', 'Guides')} count={guides.length}><Boxes two>{guides}</Boxes></Section>}
    {admin && <Section title={t('지침을 다루는 법', 'Handling the guides')} count={docs.about.length + 1}><Boxes two>
      {docs.about.map((d) => <DocBox key={d.path} doc={d} onOpen={onOpen} />)}
      <Box ui="잠긴 글 목록" title={locksName()} sum={t('에이전트가 내 승인을 받아야 고치는 폴더와 파일입니다.', 'Folders and files agents may change only with your approval.')} onOpen={() => onOpen({ kind: 'locks' })} />
    </Boxes></Section>}
  </div>
}

/** 묶음 상자를 연 화면: 글마다 상자. 갈래가 있는 글(양식)은 갈래마다 나누고, 글마다 잠그는 묶음이라 자물쇠를 상자에 보인다 */
export function GuideBundlePage({ id, data, onOpen, locked }: { id: GuideBundleId; data: AgentEnvironments; onOpen: Open; locked?(path: string): boolean }) {
  const runs: GuideDoc[][] = []
  for (const d of data.docs[id]) { const last = runs.at(-1); if (last && last[0]?.group?.ko === d.group?.ko) last.push(d); else runs.push([d]) }
  return <div className="ag-guide" data-ui="지침 묶음"><Head title={bundleName(id)}>{bundleSum(id)}</Head>{runs.map((docs) => {
    const group = docs[0]?.group, boxes = <Boxes>{docs.map((d) => <DocBox key={d.path} doc={d} who={id === 'rules'} locked={id === 'forms' && locked?.(d.path)} onOpen={onOpen} />)}</Boxes>
    return group ? <Section key={docs[0]!.path} title={group[lang]} count={docs.length}>{boxes}</Section> : <section key={docs[0]!.path} className="info-sec">{boxes}</section>
  })}</div>
}

/** 소개 절에 적은 결정과 이유 (그 지침 글의 끝에 잇는다, appdocs/DocView.tsx) */
export function GuideDecisions({ about }: { about: string }) {
  const { decisions } = mdSection(about)[lang]
  if (!decisions?.length) return null
  return <Section title={t('결정', 'Decisions')} count={decisions.length}><ul className="about-list" data-ui="지침의 결정">{decisions.map((d, n) => <li key={n}>{d.text}</li>)}</ul></Section>
}

export function LockedListPage() {
  return <div className="ag-guide"><Head title={locksName()}>{t('여기에 든 폴더와 글이 「잠긴 글」입니다. 에이전트는 승인을 받고 고칩니다.', 'The folders and texts listed here are locked. Agents change them only with your approval.')}</Head><ProtectedPaths page /></div>
}

/** 이름과 값 한 줄 */
const Fact = ({ name, children }: { name: string; children: ReactNode }) => <li className="info-row"><span className="info-row-title">{name}</span><span className="muted ag-fact">{children}</span></li>

const LAYER: Record<EnvFile['layer'], () => string> = {
  forms: () => t('답과 물음은 늘 받음', 'Answers and questions, always'),
  app: () => t('늘 받음', 'Always'), admin: () => t('관리자 앱만 받음', 'Admin app only'), user: () => t('공통 규칙 · 늘 받음', 'Common rules, always'),
  repo: () => t('이 저장소의 규칙 · 늘 받음', 'This repository, always'), skill: () => t('필요할 때 읽음', 'Read when needed'),
}

/** 받는 글 파일 한 줄. 앱이 넣는 글은 대화가 받은 글을 그 자리에 펼치고, 에이전트가 직접 읽는 글은 그 글을 연다 */
function FileRow({ f, project, part, readOnly, onOpen }: { f: EnvFile; project?: string; /** 그 글의 「작업 원칙」 절만 받는다 (중앙의 AGENTS.md, agentGuide.ts workingPrinciples) */ part?: boolean; /** 앱에 든 글을 고칠 길이 없는 앱 (관리자 앱이 아님) */ readOnly?: boolean; onOpen(): void }) {
  const [shown, setShown] = useState(false)
  const file = baseName(f.path), fold = f.text !== null
  // 사용자의 글은 줄에서 바로 고치러 간다
  const edit: Route | undefined = f.layer === 'user' ? COMMON_RULES : f.layer !== 'repo' || !project ? undefined : project === LIBRARY_RID ? libraryDocRoute(f.path) : { page: 'agents', rid: project }
  return <li><Card link line data-ui="받는 글 파일" onClick={() => (fold ? setShown(!shown) : onOpen())}
    top={<><span className="ag-doc-ico" aria-hidden>{Icon.manuscript}</span><TextButton inherit className="kcard-title" aria-expanded={fold ? shown : undefined}>{f.title}</TextButton>
      <span className="ag-doc-meta">{f.changed && <Tag>{t('새 버전에서 바뀜', 'Changed in the new version')}</Tag>}{file !== f.title && file !== 'SKILL.md' && <code className="ag-doc-file" title={f.path}>{file}</code>}{part ? t('「작업 원칙」 절만 받음', 'Only its “Working principles”') : f.layer === 'forms' && !fold ? LAYER.skill() : LAYER[f.layer]()}{readOnly && !edit && ` · ${t('앱의 글, 읽기만', 'App text, read only')}`}
        {edit && <TextButton sm data-ui="내 글 수정" onClick={(e) => { e.stopPropagation(); go(edit) }}>{t('수정', 'Edit')}</TextButton>}</span></>} />
    {shown && <div className="ag-original" data-ui="받는 글 원문"><pre>{f.text}</pre></div>}
  </li>
}

/** 앱을 개발하는 환경의 여러 장짜리 글: 규칙과 스킬은 묶음 한 줄로 두고, 누르면 그 자리에서 글마다 한 줄 */
const bundleOf = (f: EnvFile): 'rules' | 'skills' | undefined => (f.layer === 'skill' ? 'skills' : (f.layer === 'app' || f.layer === 'admin') && /(^|\/)rules\//.test(f.path) ? 'rules' : undefined)

function FileBundle({ id, files, children }: { id: 'rules' | 'skills'; files: EnvFile[]; children: (f: EnvFile) => ReactNode }) {
  const [shown, setShown] = useState(false)
  if (!files.length) return null
  return <li><Card link line data-ui={`받는 글 묶음 ${id}`} onClick={() => setShown(!shown)}
    top={<><span className="ag-doc-ico" aria-hidden>{Icon.papers}</span><TextButton inherit className="kcard-title" aria-expanded={shown}>{bundleName(id)}</TextButton>
      <span className="ag-doc-meta">{files.some((f) => f.changed) && <Tag>{t('새 버전에서 바뀜', 'Changed in the new version')}</Tag>}{id === 'skills' ? t('필요할 때 읽음', 'Read when needed') : t('늘 받음', 'Always')} · {t(`글 ${files.length}`, `${files.length} texts`)}</span></>} />
    {shown && <ul className="ag-docs is-tight ag-in">{files.map(children)}</ul>}
  </li>
}

/** 앱이 넣는 글: 묶음의 제목만 보이고, 누르면 영어 원문을 줄마다. 「원문 전체」는 지침까지 받는 차례 그대로 */
function AppTexts({ e }: { e: AgentEnvironment }) {
  const [whole, setWhole] = useState(false)
  const groups = BRIEF_GROUPS.map((g) => ({ g, lines: e.lines.filter((l) => l.group === g) })).filter((x) => x.lines.length)
  if (!e.lines.length) return <Section title={t('앱이 넣는 글', 'Texts the app adds')}><p className="muted">{t('없습니다. 에이전트가 저장소의 글 파일을 직접 읽습니다.', 'None. The agent reads the text files of the repository itself.')}</p></Section>
  return <Section title={t('앱이 넣는 글', 'Texts the app adds')} count={e.lines.length} more={<TextButton sm muted className="info-more" data-ui="원문 전체" onClick={() => setWhole(!whole)}>{whole ? t('나눠 보기', 'By group') : t('원문 전체', 'Full original')}</TextButton>}>
    <p className="ag-note">{whole ? t('글 파일까지, 에이전트가 받는 차례 그대로입니다.', 'With the text files, in the order the agent receives them.') : t('앱의 코드에 있어 읽기만 합니다. 묶음을 누르면 영어 원문이 보입니다.', 'These are in the app code, so they are read only. Press a group for the original.')}</p>
    {whole ? e.texts.map((x) => <div key={x.at} className="ag-original" data-ui="받는 원문 전체">{e.texts.length > 1 && <p className="muted">{x.at === 'system' ? t('시스템 프롬프트에 붙는 글', 'Added to the system prompt') : t('첫 말 앞에 붙는 글', 'Added before the first message')}</p>}<pre>{x.text}</pre></div>)
      : <ul className="info-list ag-plain">{groups.map(({ g, lines }) => <FoldRow key={g} ui="앱이 넣는 글 묶음" title={groupName(g)} meta={String(lines.length)}>
        <div className="ag-lines" lang="en">{lines.map((l, n) => <p key={n}>{l.text}</p>)}</div>
      </FoldRow>)}</ul>}
  </Section>
}

const WHO: Record<AgentEnv, () => string> = {
  central: () => t('중앙 대화가 시작할 때 늘 받는 글입니다.', 'What the central conversation always receives when it starts.'),
  project: () => t('프로젝트 대화가 시작할 때 늘 받는 글입니다.', 'What a project conversation always receives when it starts.'),
  library: () => t('라이브러리 대화가 시작할 때 늘 받는 글입니다.', 'What a library conversation always receives when it starts.'),
  app: () => t('앱 고치기 · 피드백 대화가 시작할 때 늘 받는 글입니다.', 'What an app fixes or feedback conversation always receives when it starts.'),
  outside: () => t('Claude 앱 · 터미널의 에이전트가 저장소에서 읽는 글입니다.', 'What an agent in the Claude app or a terminal reads from the repository.'),
}
const TOOLS: Record<AgentEnv, () => string> = {
  central: () => t('읽기 · 대화 열고 정리하기 · 결정 · 저장소', 'read, open and tidy conversations, decisions, repositories'),
  project: () => t('읽기 · 연구 기록 · 흐름', 'read, research records, flows'),
  library: () => t('읽기 · 연구 기록 · 흐름', 'read, research records, flows'),
  app: () => t('읽기 · PR 올리기와 합치기 · 시안 묻기 · 대화 읽기', 'read, open and merge PRs, ask about mockups, read conversations'),
  outside: () => t('읽기 · 연구 기록 · 피드백 처리', 'read, research records, feedback handling'),
}
const GUARD: Record<AgentEnv, () => string> = {
  central: () => t('앱의 허락 판정 · CI', 'The app’s permission check, CI'),
  project: () => t('앱의 허락 판정 · CI', 'The app’s permission check, CI'),
  library: () => t('앱의 허락 판정 · CI', 'The app’s permission check, CI'),
  app: () => t('앱의 허락 판정 · CI', 'The app’s permission check, CI'),
  outside: () => t('Claude Code의 묻기 규칙 · CI. Codex는 CI뿐', 'Claude Code ask rules, CI. Codex: CI only'),
}
const PRS: Record<AgentEnv, () => string> = {
  central: () => t('하지 않음', 'Does not'), project: () => t('앱 문서의 글은 고치지 않음', 'Does not change app documents'), library: () => t('앱 문서의 글은 고치지 않음', 'Does not change app documents'),
  app: () => t('앱 도구', 'App tools'), outside: () => t('gh와 스킬 rw-pr', 'gh and the skill rw-pr'),
}
/** Codex는 작업 폴더의 AGENTS.md와 .agents/skills를 스스로 읽는다: 앱은 그 글을 두 번 주지 않는다 (서버 agentGuide.ts guideParts) */
const CODEX: Record<Exclude<AgentEnv, 'outside'>, () => string> = {
  central: () => t('같은 지침을 첫 말 앞에 한 번 받고, 스킬과 훅은 받지 않음', 'Receives the same guidance once before the first message, without skills or hooks'),
  project: () => t('저장소의 AGENTS.md와 스킬은 자동으로 읽고, 나머지 지침은 첫 말 앞에 한 번 받음. 훅은 받지 않음', 'Reads the repository’s AGENTS.md and skills itself, and receives the rest once before the first message, without hooks'),
  library: () => t('저장소의 AGENTS.md와 스킬은 자동으로 읽고, 나머지 지침은 첫 말 앞에 한 번 받음. 훅은 받지 않음', 'Reads the repository’s AGENTS.md and skills itself, and receives the rest once before the first message, without hooks'),
  app: () => t('AGENTS.md · 규칙 · 스킬은 작업 폴더에서 자동으로 읽고, 앱이 넣는 글만 첫 말 앞에 한 번 받음. 훅은 받지 않음', 'Reads AGENTS.md, the rules and the skills from its work folder itself, and receives only the texts the app adds, once before the first message, without hooks'),
}

/** 환경 하나: 글 파일 · 앱이 넣는 글 · 함께 받는 것 · 이 환경에서 다른 것 */
export function AgentEnvironmentPage({ id, admin, onOpen, onSaved }: { id: AgentEnv; admin: boolean; onOpen: Open; onSaved(m: string): void }) {
  const [pick, setPick] = useState<string>()
  const q = useQuery({ queryKey: [...qk.agentEnvironments, 'env', id, pick ?? ''], queryFn: () => agentEnvironment(id, pick), refetchOnMount: 'always' })
  const e = q.data
  return <div className="ag-guide" data-ui="에이전트 환경">
    <Head title={envName(id)}>{WHO[id]()}{e && e.situations.length > 0 && ` ${t('상황에 따라 더 붙는 글:', 'Added in some situations:')} ${e.situations.map(whenName).join(' · ')}`}</Head>
    {id === 'project' && <ProjectPick value={e?.project?.id ?? pick} onPick={setPick} />}
    {e ? <EnvBody e={e} admin={admin} onOpen={onOpen} onSaved={onSaved} /> : <Loading error={q.error} what={envName(id)} />}
  </div>
}

function ProjectPick({ value, onPick }: { value?: string; onPick(id: string): void }) {
  const projects = useProjects()
  const list = projects ?? []
  if (list.length < 2) return null
  return <label className="ag-pick">{t('대화를 연 곳', 'Opened in')} <Select className="set-pick" value={value ?? ''} onChange={(x) => onPick(x.target.value)}>{list.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select></label>
}

function EnvBody({ e, admin, onOpen, onSaved }: { e: AgentEnvironment; admin: boolean; onOpen: Open; onSaved(m: string): void }) {
  const kind = e.id, inApp = kind !== 'outside'
  const mcp = useQuery({ queryKey: qk.agentMcp, queryFn: agentMcpApi.list, enabled: inApp })
  const servers = inApp ? mcp.data?.servers.filter((s) => s.envs?.includes(kind === 'library' ? 'project' : kind)).map((s) => s.name) ?? [] : []
  // 스킬은 한 번만 보인다: 앱을 개발하는 두 환경은 글 파일의 자리에 있다
  const dev = e.id === 'app' || e.id === 'outside'
  const names = (xs: { name: string }[]) => xs.map((s) => s.name).join(' · ')
  const none = t('없음', 'None')
  const folded = (f: EnvFile) => dev && bundleOf(f) !== undefined
  // 앱을 쓰는 대화의 글은 내 글로 바꿀 수 있다 (명세 157)
  const guides = useMyGuides(!dev).data?.guides ?? []
  const mineOf = (f: EnvFile) => (dev || (f.layer !== 'app' && f.layer !== 'forms') ? undefined : guides.find((g) => g.id === myGuideOf(f.path, kind === 'library')))
  const here = e.files.flatMap((f) => mineOf(f) ?? [])
  const row = (f: EnvFile) => { const g = mineOf(f); return g ? <MyGuideRow key={g.id} g={g} onSaved={onSaved} /> : <FileRow key={f.path} f={f} project={e.project?.id} readOnly={!admin} part={kind === 'central' && f.path === 'AGENTS.md'} onOpen={() => onOpen({ kind: 'doc', path: f.path })} /> }
  return <>
    <Section title={t('글 파일', 'Text files')} count={e.files.length} more={e.chars !== null && e.tokens !== null && <span className="muted info-more" data-ui="늘 받는 길이">{t(`늘 받는 길이 ${e.chars.toLocaleString()}자 · 약 ${e.tokens.toLocaleString()}토큰`, `Always ${e.chars.toLocaleString()} characters, about ${e.tokens.toLocaleString()} tokens`)}</span>} end={<MyGuidesMenu guides={guides} onSaved={onSaved} />}>
      <MyGuideIntro guides={here} />
      <MyGuideBanner guides={here} onSaved={onSaved} />
      <Boxes tight>
        {e.files.filter((f) => !folded(f)).map(row)}
        {dev && (['rules', 'skills'] as const).map((id) => <FileBundle key={id} id={id} files={e.files.filter((f) => bundleOf(f) === id)}>{row}</FileBundle>)}
      </Boxes>
    </Section>
    <AppTexts key={`${e.id} ${e.project?.id ?? ''}`} e={e} />
    <Section title={t('함께 받는 것', 'What comes with them')}><ul className="info-list ag-plain">
      {!dev && e.skills.repo.length > 0 && <Fact name={t('저장소의 스킬', 'Repository skills')}>{names(e.skills.repo)}</Fact>}
      <Fact name={t('사용자의 스킬', 'Your skills')}>{inApp ? names(e.skills.user) || none : t('그 도구의 설정을 따름', 'Follows the settings of that tool')}</Fact>
      <Fact name={t('훅', 'Hooks')}>{e.hooks ? e.hooks.map(hookName).join(' · ') || none : t('그 도구의 설정을 따름', 'Follows the settings of that tool')}</Fact>
      <FoldRow ui="앱 도구" title={t('앱 도구', 'App tools')} meta={`${TOOLS[e.id]()} · ${e.tools.length}`}><p className="ag-tools">{e.tools.map((x) => <code key={x}>{x}</code>)}</p></FoldRow>
      {servers.length > 0 && <Fact name={t('연결한 MCP 서버', 'Connected MCP servers')}>{servers.join(' · ')}</Fact>}
    </ul></Section>
    <Section title={t('이 환경에서 다른 것', 'What differs here')}><ul className="info-list ag-plain">
      <Fact name={t('잠긴 글을 지키는 곳', 'Where locked texts are guarded')}>{GUARD[e.id]()}</Fact>
      <Fact name={t('명령의 격리', 'Command sandbox')}>{e.boxed === null ? t('그 도구의 설정을 따름', 'Follows the settings of that tool') : e.boxed ? t('이 컴퓨터에서 켜짐', 'On, on this computer') : t('이 컴퓨터에서 꺼짐', 'Off, on this computer')}</Fact>
      <Fact name={t('PR 올리기', 'Opening PRs')}>{PRS[e.id]()}</Fact>
      <Fact name={t('지침의 판', 'Version of the guidance')}>{inApp ? t('설치된 앱에 든 글(AGENTS.md · .agents/). main과 다르면 그 줄에 「새 버전에서 바뀜」', 'The texts in the installed app (AGENTS.md, .agents/). A line that differs from main says so') : t('그 작업 폴더의 글', 'The texts of that work folder')}</Fact>
      {e.id !== 'outside' && <Fact name="Codex">{CODEX[e.id]()}</Fact>}
      {inApp && <Fact name="Gemini">{t('같은 지침을 첫 말 앞에 한 번 받고, 스킬과 훅은 받지 않음', 'Receives the same guidance once before the first message, without skills or hooks')}</Fact>}
    </ul></Section>
  </>
}

/** 탭 하나: at이 없으면 첫 화면. 주소에서 at을, onOpen에서 주소를 만드는 것은 appdocs/DocsPage.tsx */
export function AgentGuideTab({ at, admin, onOpen, onSaved, locked }: { at?: GuidePage; admin: boolean; onOpen: Open; onSaved(m: string): void; locked?(path: string): boolean }) {
  const q = useAgentEnvironments(), projects = useProjects() ?? [], library = useLibraryDocs().data?.docs ?? []
  if (at?.kind === 'env') return <AgentEnvironmentPage key={at.id} id={at.id} admin={admin} onOpen={onOpen} onSaved={onSaved} />
  if (at?.kind === 'locks') return <LockedListPage />
  if (!q.data) return <Loading error={q.error} what={t('에이전트 지침', 'Agent guidance')} />
  return at ? <GuideBundlePage id={at.id} data={q.data} onOpen={onOpen} locked={locked} /> : <AgentGuideHome data={q.data} admin={admin} mine={{ projects, library }} onOpen={onOpen} />
}
