import { useEffect, useState, type ReactNode } from 'react'
import { PluginSidebarRows, usePluginTurns } from './plugins'
import { editReviewCount, turnParts, turnTip } from './turnCounts'
import { type ManuscriptInfo, type NoteRow, type ProjectKind, type ResearchApi, type Topic } from './api'
import { Icon } from './icons'
import { openPart } from './Manuscript'
import { isOwnWriting } from './Materials'
import { ReviewIcon } from './noteInfoParts'
import { TopicNameInput, TopicRenameButton, useTopicTree } from './TopicTree'
import { IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { LOOSE_NOTES_LABEL, LOOSE_NOTES_UI, LOOSE_TOPIC_ID } from './noteKinds'
import { partNumber } from './partNumber'
import { TitleText } from './parts/cardParts'
import { FileTree } from './FileTree'
import { isGuideRoute } from './GuideFile'
import { isOperatingDoc } from './operatingDocs'
import { openRight, useRepoCurrent, wantRepoFile } from './noteScreen'
import { routeOfNote } from './RightSidebar'
import { useChatList, useProjectAnswerCount } from './AgentChatParts'
import { SideTabs } from './SectionToc'
import { go, type Route } from './router'
import { StatusDot } from './parts/StatusDot'
import { MoreToggle, foldCount } from './parts/WidgetGrid'
import { store } from './store'
import { byStar } from './Topics'
import { plural, t } from './i18n'
import { useAgentEdits, useMaterials, usePapers, useProjectInfo } from './projectQueries'
import { awaitsUserReview, isTaskNote } from '@rw/core'
import { OutputsRow } from './OutputsPage'
import { StarIcon } from './marks'

/**
 * 왼쪽 사이드바 = 지금 프로젝트에서 어디로 갈지 (10/5 시안 S2 "주제 › 노트 나무").
 * 프로젝트 정보 · 에이전트 · 작업 · 기록 · 주제(주제 › 노트, 지금 연 노트의 주제만 펼침, 노트마다 상태 점) · 주제 없는 노트 · 자료(원고 · 참고 자료).
 * 머리줄의 보기 단추 「목록 · 목차」와 ⋯ › 「파일」(SectionToc.tsx, 11/30)로 이 목록과 지금 연 노트의 절 목차를 바꿔 본다. 개념노트 · 문헌노트는 레일 "지식", 지도는 원고의 보기로 둔다.
 * 수는 사용자 차례만 주황 알약(작업 = 판단할 작업, 기록 = 에이전트가 물은 기록과 검토할 문서, 수정 검토 = 검토할 노트, 12/28)이다.
 */
type Group = string
const LOOSE = LOOSE_TOPIC_ID
/** 목차에 펼쳐 두는 주제 수 (12/8 사용자 「다섯」) */
const TOPIC_MAX = 5

/** 「작업」과 「기록」 가운데 지금 화면이 속한 줄 (작업 문서는 「작업」). 옛 주소 todo · log는 기록 화면을 연다 */
export function workRowOf(route: Route): 'tasks' | 'records' | null {
  if (route.page === 'tasks' || route.page === 'task') return 'tasks'
  return route.page === 'records' || route.page === 'todo' || route.page === 'log' ? 'records' : null
}

/** 「에이전트」의 하위 줄은 에이전트 화면에 있을 때만 펼친다 (명세 114): 목차의 처음 줄 수가 늘지 않는다 */
export const agentSubOf = (route: Route): 'home' | 'chats' | null => (route.page === 'agent-home' ? 'home' : route.page === 'agent-chats' ? 'chats' : null)

/** 지금 주소가 연 노트 */
export function noteOfRoute(route: Route, notes: NoteRow[]): NoteRow | null {
  if (route.page === 'part') return notes.find((n) => n.file === route.file) ?? null
  return null
}

export function ResearchNav({ rid, route, materials, askCount = 0, taskCount = 0, confirmCount = 0, manuscripts, topics, notes, kind, onChanged, onSaved }: {
  rid: string; rapi: ResearchApi; route: Route; materials: ReactNode
  /** 프로젝트 성격: 흐름 줄의 툴팁이 연구 흐름 · 업무 흐름을 가른다 */
  kind?: ProjectKind
  /** 에이전트가 물어 사용자 답을 기다리는 기록 수 (10/15, 사용자 차례 주황 알약) */
  askCount?: number; taskCount?: number
  /** 완료 조건을 통과해 승인만 남은 맡긴 일 (11/23): 판단할 작업이 없을 때만 작업 줄에 옅은 수로 */
  confirmCount?: number; manuscripts: ManuscriptInfo[]; topics: Topic[]; notes: NoteRow[]
  /** 목차에서 주제나 노트의 주제를 바꾼 뒤 */
  onChanged(): void; onSaved(message: string): void
}) {
  const current = noteOfRoute(route, notes)
  /** 연 노트의 주 주제 (없으면 주제 없는 노트. 작업 노트는 목차에 없다) */
  const here: Group | null = current ? current.topics[0] ?? (isTaskNote(current) ? null : LOOSE) : route.page === 'topic' ? route.tid : null
  const paperOpen = route.page === 'part' && manuscripts.some((m) => m.kind === 'paper' && (m.main === route.file || m.parts.some((p) => p.file === route.file)))
  const [open, setOpen] = useState<Group[]>(() => [...(here ? [here] : []), ...(paperOpen ? ['papers'] : [])])
  // 다른 노트를 열면 그 노트의 주제만 펼친다
  useEffect(() => { if (here) setOpen((prev) => [here, ...prev.filter((g) => g === 'papers' || g === 'refs')]) }, [here])
  useEffect(() => { if (paperOpen) setOpen((prev) => (prev.includes('papers') ? prev : [...prev, 'papers'])) }, [paperOpen])
  const [refsOpen, setRefsOpen] = useState<boolean>(() => store.get(`rw-side-refs-${rid}`, false))
  useEffect(() => store.set(`rw-side-refs-${rid}`, refsOpen), [rid, refsOpen])
  useEffect(() => { if (route.page === 'doc') setRefsOpen(true) }, [route.page])
  const isOpen = (g: Group) => open.includes(g)
  const toggle = (g: Group) => setOpen((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]))
  // 라이브러리 bib에 있는 논문의 PDF는 참고 자료에 두지 않으므로 세지 않는다 (Materials.tsx와 같게). 화면 캐시에서 참고 자료 목록과 함께 쓴다
  const materialList = useMaterials(rid)
  const paperList = usePapers()
  const matCount = (() => {
    const d = materialList.data
    if (!d || !paperList.isFetched) return null
    const lib = new Set(paperList.data?.library ? paperList.data.papers.map((x) => x.key) : [])
    return d.bib.filter((e) => e.file && !lib.has(e.key)).length + d.files.filter((f) => !f.bibKey && !isOwnWriting(f.name)).length
  })()

  // 수정 검토 (10/14): 이 프로젝트에서 검토할 노트의 수 (노트에 들어간 고침 · 아직 넣지 않은 제안 · 수정 요청이 함께 있어도 하나, 12/28)
  const editCount = editReviewCount(useAgentEdits(rid).data)
  // 확장이 내는 차례 (plugins/index.tsx useTurns). 흐름이 읽기 전용이 된 뒤(명세 113) 내는 확장이 없어 0이다
  const pluginTurns = usePluginTurns(rid)
  const judgeCount = pluginTurns.reduce((n, x) => n + x.count, 0)
  // 한 가지는 한 줄에서만 센다 (11/26): 판단할 작업은 작업 줄, 물은 기록과 검토할 문서는 기록 줄(12/28). 줄의 합이 탭 머리의 수와 같다
  const reviewCount = (useProjectInfo(rid).data?.reviews ?? []).filter((r) => awaitsUserReview(r.status)).length
  const turns = turnParts({ ask: askCount, task: taskCount, flow: judgeCount, edit: editCount, review: reviewCount })

  const known = new Set(topics.map((t) => t.id))
  const notesOf = (g: Group) => notes.filter((n) => (g === LOOSE ? !isTaskNote(n) && !n.topics.some((t) => known.has(t)) : n.topics[0] === g))
  // 두 번째 이후 주제에도 걸친 노트는 그 주제 아래에 흐리게 한 번 더 (주제 화면의 노트 수와 같게, 10/27 18:27 피드백)
  const alsoOf = (g: Group) => (g === LOOSE ? [] : notes.filter((n) => n.topics[0] !== g && n.topics.slice(1).includes(g)))
  const titleOf = new Map(topics.map((x) => [x.id, x.title]))
  const papers = manuscripts.filter((m) => m.kind === 'paper')
  const manuscriptSelected = paperOpen || route.page === 'notes' || route.page === 'map'

  const tree = useTopicTree(rid, onChanged, onSaved)
  /** 이름을 고치는 주제 */
  const [naming, setNaming] = useState<string | null>(null)

  const noteRow = (n: NoteRow, g: Group, also = false) => {
    const on = !also && current?.file === n.file
    const home = also ? titleOf.get(n.topics[0] ?? '') : undefined
    return (
      <button key={n.file} className={`nav tree-note${on ? ' on' : ''}${also ? ' also' : ''}`} aria-current={on ? 'page' : undefined} data-ui="나무 노트" data-ui-item={n.title}
        title={home ? t(`${n.title} — 주 주제: ${home}`, `${n.title}. Main topic: ${home}`) : n.title}
        {...tree.dragProps(n, g)}
        onClick={() => go(routeOfNote(rid, n))}><StatusDot s={n.status} /><span className="label"><TitleText text={n.title} /></span>{n.review === 'ok' && <ReviewIcon review="ok" />}</button>
    )
  }
  const branch = (g: Group, label: string, onName: () => void, star = false) => {
    const list = notesOf(g)
    const also = alsoOf(g)
    const opened = isOpen(g)
    const on = route.page === 'topic' && route.tid === g
    return (
      <div key={g} className={cx('tree-topic', tree.over === g && 'drop')} {...tree.dropProps(g)} data-ui={g === LOOSE ? '노트들' : '나무 주제'} data-ui-item={g === LOOSE ? LOOSE_NOTES_UI : label}>
        <div className={`tree-head${on ? ' on' : ''}${opened ? ' open' : ''}`}>
          <button className="tree-chev" aria-expanded={opened} aria-label={`${opened ? t('접기', 'Collapse') : t('펼치기', 'Expand')}: ${label}`} onClick={() => toggle(g)}><span aria-hidden>›</span></button>
          {naming === g ? <TopicNameInput title={label} onSave={(next) => tree.rename(g, next)} onClose={() => setNaming(null)} /> : <>
          <button className="tree-name" aria-current={on ? 'page' : undefined} title={g === LOOSE ? t('주제 없는 노트 — 모아 보는 화면으로', 'Notes without a topic: open their page') : t(`${label} — 주제 화면으로`, `${label}: open the topic screen`)} onClick={onName}>{star && <StarIcon on />}{label}</button>
          <span className="n">{list.length + also.length || ''}</span>
          {g !== LOOSE && tree.ready && <TopicRenameButton title={label} onClick={() => setNaming(g)} />}
          </>}
        </div>
        {opened && list.length + also.length > 0 && <div className="tree-notes">{list.map((n) => noteRow(n, g))}{also.map((n) => noteRow(n, g, true))}</div>}
      </div>
    )
  }
  // 프로젝트 정보의 하위 줄: 처음은 언제나 접힘 (12/8). 하위 화면(현황 · 변경사항 · 규칙)을 다른 곳에서 열면 펼쳐 그 줄이 보이게 (명세 59)
  // 지침 파일과 운영 문서의 탭도 「규칙과 운영」에 속한다 (명세 126 · 158): 글은 그 쪽에서 고르고, 왼쪽은 한 줄만 켠다
  const guideOn = route.page === 'agents' || isGuideRoute(route) || (route.page === 'part' && isOperatingDoc(route.file))
  const infoSub = route.page === 'status' || route.page === 'changes' || guideOn
  const [infoOpen, setInfoOpen] = useState(infoSub)
  useEffect(() => { if (infoSub) setInfoOpen(true) }, [infoSub])
  // 에이전트 줄: 이 프로젝트에서 답할 대화 수(레일과 같은 셈). 하위 줄의 수는 그 화면에 보이는 대화 수 (명세 114)
  const agentAnswer = useProjectAnswerCount(rid)
  const agentSub = agentSubOf(route)
  const liveChats = (useChatList(rid, true).data?.chats ?? []).filter((c) => !c.archived).length
  // 주제는 다섯까지 (별표 먼저). 연 노트의 주제가 접힌 쪽이면 그 주제도 보인다
  const [topicsOpen, setTopicsOpen] = useState(false)
  const starred = byStar(topics)
  const topicFold = foldCount(starred.length, TOPIC_MAX, topicsOpen)
  const shownTopics = starred.filter((x, i) => i < topicFold.cap || x.id === here)
  const repoOn = route.page === 'repo' || route.page === 'files'
  // 파일 나무에서 고른 줄: 저장소 쪽의 연 파일, 아니면 지금 연 노트 · 파일 탭
  const repoCurrent = useRepoCurrent()
  const currentFile = repoOn ? (repoCurrent?.rid === rid ? repoCurrent.path : null) : route.page === 'part' ? route.file : route.page === 'file' ? route.path : null
  const openFile = (path: string) => { wantRepoFile(rid, path); if (!repoOn) go({ page: 'repo', rid }) }
  const workRow = workRowOf(route)
  return (
    <div className="project-toc" data-ui="프로젝트 목차">
      <SideTabs label={t('프로젝트', 'Project')} turn={turns.total} home={{ icon: Icon.layers, tip: t('프로젝트 홈', 'Project home'), onClick: () => go({ page: 'overview', rid }) }}
        turnTip={turnTip({ ask: askCount, task: taskCount, flow: judgeCount, edit: editCount, review: reviewCount })}
        show={!!current || route.page === 'part' || route.page === 'task' || route.page === 'concept' || route.page === 'output'}
        files={<FileTree rid={rid} current={currentFile} onOpen={openFile} />}>
      <div className="project-nav">
        {/* 목차 (12/8 시안 「프로젝트 목차」 안 3): 프로젝트 정보 · 에이전트 · 작업 · 기록 | 문서(수정 검토 · 원고 · 주제) | 자료(참고 자료 · 작업물) | 확장.
            프로젝트 정보의 하위 줄은 언제나 접어 두고 그 줄을 누를 때 펼친다 (12/8 「하위탭은 언제나 접어 두자」) */}
        <div className="side-quick" data-ui="빠른 이동">
          <button className={`nav side-row${route.page === 'info' ? ' on' : ''}`} aria-current={route.page === 'info' ? 'page' : undefined} aria-expanded={infoOpen} data-ui="프로젝트 정보 블록" title={t('개요: 설명 · 시작일 · 성격과 분야 · 들어 있는 것. 현황 · 변경사항 · 규칙과 운영을 아래에 펼칩니다', 'Overview: description, start date, kind and fields, contents. Shows Status, Changes, and Rules and operations below')} onClick={() => { go({ page: 'info', rid }); setInfoOpen((v) => route.page !== 'info' || !v) }}>
            <span className="q-ico" aria-hidden>{Icon.projectInfo}</span><span className="label">{t('프로젝트 정보', 'Project info')}</span><span className="tree-chev" aria-hidden><span>›</span></span></button>
          {infoOpen && <>
          <div className="tree-notes side-sub">
            <button className={`nav tree-note${route.page === 'status' ? ' on' : ''}`} aria-current={route.page === 'status' ? 'page' : undefined} data-ui="현황 블록" title={t('내 차례 · 작업 · 주제 · 최근 기록 (에이전트가 STATUS.md로 읽는 것과 같은 내용)', 'Your turn, tasks, topics, recent journal (same as what agents read in STATUS.md)')} onClick={() => go({ page: 'status', rid })}>
              <span className="label">{t('현황', 'Status')}</span></button>
            <button className={`nav tree-note${route.page === 'changes' ? ' on' : ''}`} aria-current={route.page === 'changes' ? 'page' : undefined} data-ui="변경사항 블록" title={t('내가 마지막으로 본 뒤 바뀐 노트 · 흐름 · 작업 · 기록 · 파일, 에이전트가 본 것', 'Notes, flows, tasks, records and files changed since you last looked, and what agents have seen')} onClick={() => go({ page: 'changes', rid })}>
              <span className="label">{t('변경사항', 'Changes')}</span></button>
            <button className={`nav tree-note${guideOn ? ' on' : ''}`} aria-current={route.page === 'agents' ? 'page' : undefined} data-ui="AGENTS.md 블록" title={t('승인해야 바뀌는 글(지침 · 규칙 · 결정)과 에이전트가 바로 고치는 글(운영 문서)', 'Texts that change only with your approval (guidance, rules, decisions) and texts agents edit directly (operating documents)')} onClick={() => go({ page: 'agents', rid })}>
              <span className="label">{t('규칙과 운영', 'Rules and operations')}</span></button>
          </div>
          </>}
          {/* 이 프로젝트의 에이전트 화면 (명세 114). 오른쪽 에이전트 칸은 오른쪽 레일의 아이콘으로 여닫는다 (12/8에는 이 줄이 그 칸을 열었다) */}
          <button className={`nav side-row${agentSub === 'home' ? ' on' : ''}`} aria-current={agentSub === 'home' ? 'page' : undefined} data-ui="에이전트 블록" title={t('새 대화 · 최근 대화 · 최근 작업과 작업물', 'New conversation, recent conversations, recent tasks and outputs')} onClick={() => go({ page: 'agent-home', rid })}>
            <span className="q-ico" aria-hidden>{Icon.spark}</span><span className="label">{t('에이전트', 'Agent')}</span>
            {agentAnswer > 0 && <span className="rail-count" data-ui="답할 대화 수" title={t(`이 프로젝트에서 답할 대화 ${agentAnswer}개 (허락 · 계획을 기다리거나 에이전트가 물음)`, `${plural(agentAnswer, 'conversation')} to answer in this project (waiting for approval or a plan, or the agent asked)`)}>{agentAnswer}</span>}</button>
          {agentSub && <div className="tree-notes side-sub">
            <button className={`nav tree-note${agentSub === 'chats' ? ' on' : ''}`} aria-current={agentSub === 'chats' ? 'page' : undefined} data-ui="대화 목록 블록" title={t('이 프로젝트의 모든 대화: 보관 · 복원 · 삭제', "All of this project's conversations: archive, restore, delete")} onClick={() => go({ page: 'agent-chats', rid })}>
              <span className="label">{t('대화 목록', 'Conversations')}</span>{liveChats > 0 && <span className="n">{liveChats}</span>}</button>
          </div>}
          {/* 작업과 기록은 따로 된 줄이고 수도 따로 센다 (12/28, 명세 108의 하위 줄 둘을 바꿈) */}
          <button className={`nav side-row${workRow === 'tasks' ? ' on' : ''}`} aria-current={workRow === 'tasks' ? 'page' : undefined} data-ui="작업 블록" title={t('에이전트에게 맡긴 작업: 내 차례가 맨 위', 'Work given to agents, your turn on top')} onClick={() => go({ page: 'tasks', rid })}>
            <span className="q-ico" aria-hidden>{Icon.block}</span><span className="label">{t('작업', 'Tasks')}</span>
            {turns.tasks > 0 ? <span className="rail-count" data-ui="내 차례 작업 수" title={t(`내 차례 작업 ${turns.tasks}개${confirmCount ? ` · 확인만 ${confirmCount}개` : ''}`, `${plural(turns.tasks, 'task')} on your turn${confirmCount ? `, ${confirmCount} to confirm` : ''}`)}>{turns.tasks}</span>
              : confirmCount > 0 && <span className="rail-count pale" data-ui="확인만 수" title={t(`확인만: 완료 조건을 통과한 작업 ${confirmCount}개`, `Confirm only: ${plural(confirmCount, 'task')} passed the done condition`)}>{confirmCount}</span>}</button>
          <button className={`nav side-row${workRow === 'records' ? ' on' : ''}`} aria-current={workRow === 'records' ? 'page' : undefined} data-ui="기록 블록" title={t('노트와 프로젝트에 남긴 메모 · 할 일 · 질문', 'Memos, to-dos and questions left on notes and the project')} onClick={() => go({ page: 'records', rid })}>
            <span className="q-ico" aria-hidden>{Icon.comment}</span><span className="label">{t('기록', 'Records')}</span>
            {turns.records > 0 && <span className="rail-count" data-ui="물은 기록 수" title={t(`에이전트가 물은 기록 ${askCount}개${reviewCount ? ` · 검토할 문서 ${reviewCount}개` : ''}`, `${plural(askCount, 'agent question')}${reviewCount ? `, ${plural(reviewCount, 'document to review')}` : ''}`)}>{turns.records}</span>}</button>
        </div>

        <div className="side-label">{t('문서', 'Documents')}</div>
        <div className="side-quick" data-ui="문서 묶음">
          <button className={`nav side-row${route.page === 'edits' ? ' on' : ''}`} aria-current={route.page === 'edits' ? 'page' : undefined} data-ui="고침 검토 블록" title={t('에이전트가 노트에 낸 제안을 하나씩 승인하거나 거절', 'Approve or reject each suggestion agents made on notes')} onClick={() => go({ page: 'edits', rid })}>
            <span className="q-ico" aria-hidden>{Icon.review}</span><span className="label">{t('수정 검토', 'Edit review')}</span>{editCount ? <span className="rail-count" title={t(`검토할 노트 ${editCount}개`, `${plural(editCount, 'note')} to review`)}>{editCount}</span> : null}</button>
          <button className={`nav side-row${manuscriptSelected ? ' on' : ''}`} data-ui="원고 묶음" aria-current={manuscriptSelected ? 'page' : undefined} aria-expanded={isOpen('papers')} title={papers.length ? t('원고 화면 — 원고와 그 장', 'Manuscript screen: manuscripts and their chapters') : t('원고 화면 — 원고가 없습니다. 거기서 원고를 정합니다', 'Manuscript screen: no manuscript yet. Set one up there')}
            onClick={() => {
              // 원고 화면을 열고 원고 목록을 펼친다. 이미 원고 화면이면 목록만 여닫는다 (10/5 4단계: 첫 화면의 원고 칸을 여기로).
              // 같은 주소여도 go를 불러, PDF 탭에 가려진 원고 화면을 다시 보인다 (11/30)
              const here = route.page === 'notes'
              go({ page: 'notes', rid })
              if (papers.length && (here || !isOpen('papers'))) toggle('papers')
            }}>
            <span className="q-ico" aria-hidden>{Icon.manuscript}</span><span className="label">{t('원고', 'Manuscript')}</span>{papers.length > 1 && <span className="n">{papers.length}</span>}</button>
          {isOpen('papers') && papers.length > 0 && <div className="tree-notes side-papers">
            {papers.map((m) => {
              const mine = route.page === 'part' && (m.main === route.file || m.parts.some((p) => p.file === route.file))
              return (
                <div key={m.key}>
                  <button className={`nav tree-note${mine && route.page === 'part' && route.file === m.main && !m.parts.some((p) => p.file === m.main) ? ' on' : ''}`} title={m.main} onClick={() => go({ page: 'part', rid, file: m.main })}>
                    <span className="label">{m.name}</span></button>
                  {mine && m.parts.map((p, i) => {
                    const on = route.page === 'part' && route.file === p.file && !p.line
                    return <button key={p.id} className={`nav tree-note tree-part${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} title={p.title} onClick={() => openPart(rid, m, p)}>
                      <span className="num">{partNumber(m.parts, i)}</span><span className="label">{p.title}</span></button>
                  })}
                </div>
              )
            })}
          </div>}
        </div>
        <div className="side-sublabel with-act">{t('주제', 'Topics')}
          <IconButton sm muted data-ui="새 주제" title={t('주제 만들기', 'New topic')} aria-label={t('주제 만들기', 'New topic')} disabled={!tree.ready} onClick={() => void tree.create()}>{Icon.plus}</IconButton></div>
        <div className="side-tree" data-ui="주제 나무">
          {shownTopics.map((t) => branch(t.id, t.title, () => go({ page: 'topic', rid, tid: t.id }), t.star))}
          {/* 주제가 많으면 다섯만 보이고 나머지는 접는다 (12/8 「주제도 최대치를 두고 늘어나면 접어 두자」). 모양은 위젯의 더 보기 */}
          <MoreToggle more={topicFold.more} open={topicsOpen} cut={topicFold.more > 0} noun={t('주제', 'topic')} ui="주제 더 보기" onToggle={() => setTopicsOpen((v) => !v)} />
          {branch(LOOSE, LOOSE_NOTES_LABEL, () => go({ page: 'topic', rid, tid: LOOSE }))}
        </div>

        <div className="side-label">{t('자료', 'Materials')}</div>
        <div className="side-quick">
          <button className={`nav side-row${route.page === 'doc' ? ' on' : ''}`} data-ui="재료" aria-expanded={refsOpen} title={t('가진 논문 PDF와 파일을 바로 아래에 펼칩니다', 'Show your paper PDFs and files right below')} onClick={() => setRefsOpen((v) => !v)}>
            <span className="q-ico" aria-hidden>{Icon.clip}</span><span className="label">{t('참고 자료', 'References')}</span>{matCount ? <span className="n">{matCount}</span> : null}<span className="tree-chev" aria-hidden><span>›</span></span></button>
          {refsOpen && <div className="side-tab-body" data-ui="참고 자료 하위 목록">{materials}</div>}
          <OutputsRow rid={rid} on={route.page === 'outputs' || route.page === 'output'} />
        </div>

        {/* 켠 확장의 줄 (12/8 「확장 › 흐름」): 확장은 이 갈래 아래 줄 하나만 더한다. 켠 확장이 없으면 갈래도 없다 */}
        {pluginTurns.some((x) => x.plugin.SidebarRow) && <>
          <div className="side-label">{t('확장', 'Extensions')}</div>
          <div className="side-quick" data-ui="확장 묶음"><PluginSidebarRows rid={rid} route={route} kind={kind} turns={pluginTurns} /></div>
        </>}
      </div>
      </SideTabs>
    </div>
  )
}

