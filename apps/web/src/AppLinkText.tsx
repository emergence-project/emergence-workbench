import { idKey, paperLinkId } from '@rw/core'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext, useMemo, type MouseEvent, type ReactNode } from 'react'
import { api, type Chat } from './api'
import { useChatPrs } from './chatPrs'
import { agentChatsApi } from './api/agentChats'
import { appLinkIndex, appLinks, repoOfPr, type AppLinkIndex, type AppLinkPart } from './appLinks'
import { feedbackSummary } from './feedbackFormat'
import { fileChipClass, FileMark } from './fileIcons'
import { LinkMark, linkChipClass, type LinkMarkKind } from './linkMark'
import { Icon } from './icons'
import { t } from './i18n'
import { filePicture, outputPicture, useOpenFromChat } from './chatOpen'
import { useOutputs } from './outputsView'
import { usePapers } from './projectQueries'
import { qk } from './queries'
import { AppFileText, isAppFiles, PlainPaths } from './appFiles'
import { CodeText, FileLabel, looksLikeRepoPath, RepoPathContext } from './repoPaths'
import { href, parseRoute, type Route } from './router'
import { useSame } from './rowChat'
import { TextButton } from './parts/Button'

/**
 * 에이전트 대화 글 속 대화 id · 피드백 키 · PR 번호를 앱 안 링크로 (11/19 "링크를 주고, 앱 안에서 바로 볼 수 있어야").
 * 대화 화면만 감싼다: 다른 메모 글은 그대로 (아는 대화 목록을 읽을 까닭이 없다).
 */
type Links = { ix: AppLinkIndex; tips: Map<string, string> }
const AppLinkContext = createContext<Links | null>(null)

const prKey = (n: number) => `pr:${n}`

/** feedback: 피드백 키와 PR의 제목도 찾을지 (중앙 · 앱 고치기 대화) */
export function AppLinkProvider({ feedback, chat, children }: { feedback: boolean; chat?: Pick<Chat, 'id' | 'pr' | 'items'>; children: ReactNode }) {
  const prs = useChatPrs(chat, feedback)
  const chats = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() }).data?.chats
  const entries = useQuery({ queryKey: qk.feedbackAll, queryFn: () => api.feedbackAll(), enabled: feedback }).data?.entries
  // 목록은 대화 하나가 바뀔 때마다 새로 온다: 링크에 쓰는 것(id · 제목 · 키)이 그대로면 앞의 표를 둔다. 표가 새것이면 대화의 모든 글이 링크를 다시 찾는다
  const known = useSame(useMemo(() => ({
    chats: (chats ?? []).map((c) => [c.id, c.title] as const),
    feedback: (entries ?? []).map((e) => [e.key, feedbackSummary(e.status?.clean ?? e.text)] as const),
    repo: repoOfPr((chats ?? []).find((c) => c.pr)?.pr?.url),
    prs: (prs ?? []).flatMap((p) => (p.title ? [[prKey(p.number), p.title] as const] : [])),
  }), [chats, entries, prs]))
  const value = useMemo<Links>(() => ({
    ix: appLinkIndex({ chats: known.chats.map(([id]) => id), feedback: known.feedback.map(([key]) => key), repo: known.repo }),
    tips: new Map([...known.chats, ...known.feedback, ...known.prs]),
  }), [known])
  return <AppLinkContext.Provider value={value}>{children}</AppLinkContext.Provider>
}

function Link({ p, tips, children }: { p: Exclude<AppLinkPart, { kind: 'text' }>; tips: Map<string, string>; children: ReactNode }) {
  if (p.kind === 'pr') return <ExternalLink data-ui="PR 링크" to={p.url} title={`PR #${p.n}${tips.get(prKey(p.n)) ? ` · ${tips.get(prKey(p.n))}` : ''} (GitHub)`}>{children}</ExternalLink>
  const [to, tip] = p.kind === 'agent'
    ? [href({ page: 'agent', id: p.id }), `${t('대화', 'Conversation')} ${p.id}${tips.get(p.id) ? ` · ${tips.get(p.id)}` : ''}`]
    : [href({ page: 'feedback', key: p.key }), `${t('피드백', 'Feedback')} ${p.key}${tips.get(p.key) ? ` · ${tips.get(p.key)}` : ''}`]
  return <TextButton className={`app-link ${linkChipClass(p.kind)}`} data-ui={p.kind === 'agent' ? '대화 링크' : '피드백 링크'} href={to} title={tip}><LinkMark kind={p.kind} />{children}</TextButton>
}

/** 앱 밖(웹 · GitHub PR)으로 가는 글 속 링크: 파랑 밑줄 + 끝에 ↗ 기호 (12/22 사용자 결정 시안 가′, 디자인 문서 「앱 안과 밖을 기호로 가른다」) */
export function ExternalLink({ to, title, children, ...rest }: { to: string; title?: string; children: ReactNode; 'data-ui'?: string }) {
  return <TextButton className="memo-link ext-link" href={to} target="_blank" rel="noreferrer noopener" title={title ?? to} {...rest}>{children}<span className="ico ext-mark" aria-hidden>{Icon.external}</span></TextButton>
}

/**
 * 글 속 웹 주소. 대화에서는 arXiv · DOI 논문 주소를 앱의 논문 화면으로 연다 (12/23 피드백 00:59): 라이브러리에 있으면 그 논문, 없으면 넣기 전 읽기.
 * 외부로 가는 버튼은 그 화면 머리줄에 있다. 논문이 아닌 주소와 대화 밖의 글은 새 창
 */
export function WebLink({ to, name, children }: { to: string; name: string; children: ReactNode }) {
  const inChat = useContext(AppLinkContext) !== null
  const paper = inChat ? paperLinkId(to) : null
  return paper ? <PaperLink id={paper} name={name}>{children}</PaperLink> : <ExternalLink to={to}>{children}</ExternalLink>
}

function PaperLink({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  const key = idKey(id)
  const mine = usePapers().data?.papers.find((p) => [p.eprint, p.doi].some((x) => x && idKey(x) === key))
  const route: Route = mine ? { page: 'shelf', open: mine.key } : { page: 'shelf', read: id }
  // 주소를 그대로 적은 링크는 외부로 가는 것처럼 보이지 않게 번호로
  const bare = /^https?:\/\//.test(name), number = /^10\./.test(id) ? `doi:${id}` : `arXiv:${id}`
  return <TextButton className={`app-link ${linkChipClass('paper')}`} data-ui="앱 안 링크" href={href(route)} data-tip={appRouteTip(route, mine?.title ?? (bare ? number : name))}><LinkMark kind="paper" />{bare ? number : children}</TextButton>
}

/** 대화 id는 그 대화의 지금 제목으로 보인다 (11/20 12:45 "대화 번호 말고 대화 제목으로"). 모르는(지운) 대화면 id 그대로 */
const shownAs = (p: Exclude<AppLinkPart, { kind: 'text' }>, tips: Map<string, string>) => (p.kind === 'agent' ? tips.get(p.id) : undefined)

/** 보통 글: 감싼 곳 밖이면 그대로 */
export function AppLinkText({ text }: { text: string }) {
  const ctx = useContext(AppLinkContext)
  if (!ctx) return <>{text}</>
  return <PlainPaths text={text} rest={(s) => appLinks(s, ctx.ix).map((p, i) => (p.kind === 'text' ? p.text : <Link key={i} p={p} tips={ctx.tips}>{shownAs(p, ctx.tips) ?? p.text}</Link>))} />
}

/**
 * `코드` 글 전체가 대화 id · 피드백 키면 그 링크, 아니면 보통 코드 (저장소 경로 링크 포함).
 * 링크가 되면 코드 글씨(바탕 · 고정폭)를 벗고 기호 + 밑줄 글로 (12/2 피드백 19:13 "`…`이 코드와 헷갈려")
 */
export function AppLinkCode({ text }: { text: string }) {
  const ctx = useContext(AppLinkContext)
  const parts = ctx ? appLinks(text, ctx.ix) : []
  const only = parts.length === 1 ? parts[0]! : null
  const files = useContext(RepoPathContext)
  if (!ctx || !only || only.kind === 'text') return files && isAppFiles(files.rid) ? <AppFileText rid={files.rid} text={text} none={<code className="memo-code">{text}</code>} /> : <CodeText text={text} />
  return <Link p={only} tips={ctx.tips}>{shownAs(only, ctx.tips) ?? text}</Link>
}

/** 앱 안 링크 툴팁에 쓰는 화면 이름 (상단바 위치 표시의 이름과 같게. 그 표는 화면 목록을 불러 와 여기서 쓰지 않는다) */
export const ROUTE_NAME:Partial<Record<Route['page'], string>> = {
  overview: t('첫 화면', 'Start'), records: t('기록', 'Records'), todo: t('기록', 'Records'), log: t('기록', 'Records'), task: t('지시', 'Instruction'),
  file: t('파일', 'File'), doc: t('자료', 'Materials'), part: t('원고', 'Manuscript'), notes: t('원고', 'Manuscript'), topic: t('주제', 'Topic'),
  concept: t('개념노트', 'Concept note'), paper: t('문헌노트', 'Literature note'), problems: t('흐름', 'Flow'), 'agent-home': t('에이전트', 'Agent'), 'agent-chats': t('대화 목록', 'Conversations'), verification: t('기계 검증', 'Machine verification'), edits: t('수정 검토', 'Edit review'),
  outputs: t('작업물', 'Outputs'), output: t('작업물', 'Outputs'), statement: t('진술', 'Statement'), info: t('프로젝트 정보', 'Project info'), agent: t('에이전트 대화', 'Agent conversation'), feedback: t('피드백', 'Feedback'),
  about: t('소개', 'About'), settings: t('설정', 'Settings'), review: t('수정 검토', 'Edit review'), library: t('지식', 'Knowledge'),
  shelf: t('논문', 'Papers'),
}

/** 앱 안 링크의 툴팁: 「프로젝트 › 화면 › 이름 · 앱 안에서 열기」 (12/2 피드백 15:38 답 본문) */
export function appRouteTip(route: Route, name: string, project?: string): string {
  const page = route.page === 'home' && route.register ? t('프로젝트 등록', 'Register project') : ROUTE_NAME[route.page]
  const where = [project, page, name !== page && name].filter(Boolean).join(' › ')
  return `${where} · ${t('앱 안에서 열기', 'Opens in the app')}`
}

/** 앱 안 링크의 기호 · 색 가족: 갈 화면의 것 (작업 화면 탭의 기호와 같게), 표에 없는 화면은 → 무채색 */
const ROUTE_MARK: Partial<Record<Route['page'], LinkMarkKind>> = {
  agent: 'agent', feedback: 'feedback',
  file: 'file', doc: 'file', part: 'manuscript', notes: 'manuscript', statement: 'manuscript', concept: 'concept', library: 'concept', paper: 'paper', shelf: 'paper',
  task: 'task', records: 'records', todo: 'records', log: 'records', problems: 'flow',
}
export const routeMark = (route: Route): LinkMarkKind => ROUTE_MARK[route.page] ?? 'screen'

/**
 * 글 속 [이름](주소) 링크 (12/2 피드백 15:38 답 본문): #/… 는 새 창이 아니라 앱 안에서 그 화면으로(툴팁에 갈 곳),
 * 웹 주소는 새 창, 저장소 경로는 기록 화면처럼 파일을 여는 링크. 그 밖의 주소는 이름만
 */
export function MdLink({ to, name, children }: { to: string; name: string; children: ReactNode }) {
  const files = useContext(RepoPathContext)
  const open = useOpenFromChat(), at = open && to.startsWith('#/') ? parseRoute(to) : undefined
  const outputs = useOutputs(at?.page === 'output' ? at.rid : '', at?.page === 'output').data?.outputs
  const projects = useQuery({ queryKey: qk.researches, queryFn: () => api.researches(), enabled: to.startsWith('#/') }).data?.researches
  if (to.startsWith('#/')) {
    const route = parseRoute(to)
    const rid = 'rid' in route ? route.rid : undefined
    const project = rid ? projects?.find((p) => p.id === rid)?.title : undefined
    // 갈 곳의 색 가족 칩 (12/12 22:52 대화 링크 칩 → 12/22 시안 가′ 모든 앱 안 링크)
    const mark = routeMark(route)
    // 대화 속 작업물 · 파일 링크는 화면을 옮기지 않고 대화를 옆에 둔 채 연다 (명세 124). 새 창으로 여는 누름(⌘ · 가운데 단추)은 그대로
    const row = at?.page === 'output' ? outputs?.find((o) => o.id === at.id) : undefined
    const pic = at?.page === 'file' ? filePicture(at.rid, at.path) : at?.page === 'output' && row ? outputPicture(at.rid, row) : undefined
    // 저장소 파일은 종류 기호와 파일 이름의 흰 칩, 전체 경로는 툴팁에 (12/23 시안 note-links-8)
    const file = route.page === 'file' ? route.path : undefined
    return <TextButton className={`app-link ${file ? fileChipClass(file) : linkChipClass(mark)}`} data-ui="앱 안 링크" href={href(route)} data-tip={appRouteTip(route, file ?? name, project)} data-pic={pic?.path} data-pic-rid={pic?.rid}
      onClick={open && pic ? (e: MouseEvent<HTMLElement>) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(pic, e.currentTarget) } : undefined}>{file ? <><FileMark path={file} /><FileLabel text={name}>{children}</FileLabel></> : <><LinkMark kind={mark} />{children}</>}</TextButton>
  }
  // 링크 이름 속의 경로는 다시 링크가 되지 않는다
  if (/^https?:\/\//.test(to)) return <WebLink to={to} name={name}><RepoPathContext.Provider value={null}>{children}</RepoPathContext.Provider></WebLink>
  if (files && isAppFiles(files.rid)) return <AppFileText rid={files.rid} text={to} label={name} none={children} />
  return looksLikeRepoPath(to) ? <CodeText text={to.replace(/^\.\//, '')} label={children} name={name} /> : <>{children}</>
}
