import type { ReactNode } from 'react'
import { Icon } from './icons'
import { ProofMark, StatusDot } from './parts/StatusDot'
import { t } from './i18n'
import { href } from './router'
import { TAG_NOTES } from './feedbackTags'
import { Tag } from './parts/Tag'
import { SegmentedInline } from './parts/Segmented'

/**
 * 이 앱 소개의 그림과 표 (10/8 사용자 "기호와 구조는 표와 그림으로도 보이게").
 * 글로만 설명하던 구조(글의 종류, 상태, 머리줄, 지시와 피드백의 흐름, 파일 위치)를 실제 화면 부품으로 작게 그린다.
 * 기호는 화면이 쓰는 것(StatusDot, icons.tsx)을 그대로 쓰므로 화면이 바뀌면 그림도 함께 바뀐다.
 */

const c = (s: string) => <code>{s}</code>
const turn = <span className="rail-count about-turn" aria-label={t('사용자 차례', 'Your turn')}>2</span>

const turnDot = <span className="turn-dot" aria-hidden />

/** 프로젝트 › 주제 › 노트와 작업, 그리고 프로젝트 밖의 라이브러리 */
export function DocMapFigure() {
  return (
    <figure className="about-fig about-docmap" aria-label={t('글의 짜임: 프로젝트 안에 주제와 노트, 작업, 원고, 참고 자료와 작업물. 프로젝트 밖 라이브러리에 개념노트, 논문, 그림', 'How writing is organized: topics and notes, tasks, manuscripts, reference materials and outputs inside a project; concept notes, papers and figures in the library outside projects')}>
      <div className="dm-box dm-project">
        <b>{t('프로젝트', 'Project')}</b><span className="muted">{t('연구 하나 = 저장소 하나', 'one research project = one repository')}</span>
        <div className="dm-row">
          <div className="dm-box">
            <b>{t('주제', 'Topic')}</b><span className="muted">{t('노트를 묶기만 함, 한 단계', 'only groups notes, one level')}</span>
            <div className="dm-notes">
              <span className="dm-note"><StatusDot s="in-progress" /> {t('노트', 'Note')}</span>
              <span className="dm-note"><StatusDot s="solved" /> {t('노트', 'Note')}</span>
              <span className="dm-note"><StatusDot s="blocked" /> {t('노트', 'Note')}</span>
            </div>
            <span className="muted dm-foot">{t('주제를 정하지 않은 노트는 "주제 없는 노트"에', 'Notes with no topic set go in "Notes without a topic"')}</span>
          </div>
          <div className="dm-col">
            <div className="dm-box dm-small"><b>{t('작업', 'Tasks')}</b><span className="muted">{t('에이전트가 할 일. 작업 하나 = 보고서 파일 하나', 'work given to an agent, one task = one report file')}</span>
              <span className="dm-notes"><span className="dm-note">{t('목표 · 완료 조건', 'Goal · done condition')}</span><span aria-hidden>→</span><span className="dm-note">{t('주장과 근거', 'Claims and evidence')}</span><span aria-hidden>→</span><span className="dm-note">{turnDot}{t('내 판정', 'Your verdict')}</span></span></div>
            <div className="dm-box dm-small"><b>{t('원고', 'Manuscript')}</b><span className="muted">{t('결과를 모은 개인 초고 (LaTeX)', 'personal draft gathering results (LaTeX)')}</span></div>
            <div className="dm-box dm-small"><b>{t('참고 자료 · 작업물', 'Reference materials · Outputs')}</b><span className="muted">{t('가진 PDF·파일 · 에이전트가 건넨 파일', 'PDFs and files you have · files agents handed over')}</span></div>
          </div>
        </div>
      </div>
      <div className="dm-link muted" aria-hidden>{t('링크 [[ ]] · 인용 [@ ] · 그림 ![ ]( )', 'Link [[ ]] · Cite [@ ] · Figure ![ ]( )')}</div>
      <div className="dm-box dm-library">
        <b>{t('라이브러리', 'Library')}</b><span className="muted">{t('모든 프로젝트가 함께 씀', 'shared by all projects')}</span>
        <div className="dm-row dm-three">
          <div className="dm-box dm-small"><b>{t('지식', 'Knowledge')}</b><span className="muted">{t('개념노트', 'concept notes')}</span></div>
          <div className="dm-box dm-small"><b>{t('논문', 'Papers')}</b><span className="muted">{t('bib · PDF · 코멘트', 'bib · PDF · comments')}</span></div>
          <div className="dm-box dm-small"><b>{t('그림', 'Figures')}</b><span className="muted">{t('tikz · svg · 사진', 'tikz · svg · photos')}</span></div>
        </div>
      </div>
    </figure>
  )
}

/** 화면의 짜임 (11/23 "화면 짜임에 그림을", 11/29 지금 틀로: 홈은 상단바, 사이드바 머리줄, 오른쪽 레일):
 *  상단바 아래 왼쪽 레일 · 왼쪽 사이드바 · 주 패널 · 옆 패널 · 오른쪽 사이드바 · 오른쪽 레일 */
export function ScreenLayoutFigure() {
  const area = (name: string, sub: string, head: ReactNode) => (
    <div className="sl-area"><div className="sl-head">{head}</div><b>{name}</b><span className="muted">{sub}</span></div>
  )
  const tab = <span className="sl-tabs">{t('탭', 'Tabs')}</span>
  return (
    <figure className="about-fig about-layout" aria-label={t('화면의 짜임: 위에 상단바, 그 아래 왼쪽부터 왼쪽 레일, 왼쪽 사이드바, 주 패널, 옆 패널, 오른쪽 사이드바, 오른쪽 레일', 'Screen layout: the top bar above; below it from the left the left rail, left sidebar, main pane, side pane, right sidebar and right rail')}>
      <div className="sl-win">
        <div className="sl-top">
          <span className="sl-ico">{Icon.home}{Icon.panelLeft}{Icon.back}{Icon.forward}</span>
          <span className="sl-where"><b>{t('상단바', 'Top bar')}</b> <span className="muted">{t('프로젝트 › 주제', 'Project › Topic')}</span></span>
          <span className="sl-ico">{Icon.search}{Icon.bell}{Icon.feedback}<span className="sl-vr" />{Icon.panelRight}</span>
        </div>
        <div className="sl-body">
          <div className="sl-rail" title={t('왼쪽 레일', 'Left rail')}>
            <i>{Icon.sparkList}</i><span className="sl-hr" /><span className="sl-pj">AB</span><span className="sl-pj">CD</span><span className="sl-more">+n</span>
            <span className="sl-hr" /><i>{Icon.library}</i><i>{Icon.papers}</i><i>{Icon.figures}</i><i>{Icon.network}</i>
          </div>
          {area(t('왼쪽 사이드바', 'Left sidebar'), t('프로젝트 정보 · 에이전트 · 기록 · 문서(수정 검토 · 원고 · 주제 › 노트) · 자료', 'Project info · Agent · Records · Documents (Edit review · Manuscript · Topic › Note) · Materials'),
            <><i>{Icon.layers}</i><span className="sl-gap" /><i>{Icon.list}</i><i>{Icon.repo}</i><i>{Icon.menu}</i></>)}
          {area(t('주 패널', 'Main pane'), t('고른 화면. 위에 탭 바', 'The chosen screen, with a tab bar on top'), tab)}
          {area(t('옆 패널', 'Side pane'), t('함께 볼 PDF · 논문. 탭 바 오른쪽 끝의 두 패널 버튼으로 켬', 'PDF or paper to read alongside. Turned on with the Two panes button at the right end of the tab bar'), <>{tab}<span className="sl-gap" /><i>{Icon.split}</i></>)}
          {area(t('오른쪽 사이드바', 'Right sidebar'), t('오른쪽 레일에서 고른 패널 하나: 이 프로젝트의 에이전트 대화, 지금 연 노트의 정보 · 기록', 'The one panel picked on the right rail: this project\'s agent conversations, or info or records of the open note'),
            <><span className="sl-head-name">{t('정보', 'Info')}</span><span className="sl-gap" /><i>{Icon.history}</i><i>{Icon.pencil}</i></>)}
          <div className="sl-rail sl-rail-r" title={t('오른쪽 레일', 'Right rail')}>
            <i>{Icon.spark}</i><span className="sl-hr" /><i>{Icon.info}</i><i>{Icon.comment}</i>
          </div>
        </div>
      </div>
      <figcaption className="muted">{t('왼쪽 레일은 에이전트 · 프로젝트 머리글자 · 라이브러리(지식 · 논문 · 그림) · 네트워킹으로 가는 버튼이고(아래쪽에 피드백 · 소개 · 계정 · 설정), 홈은 상단바 왼쪽 끝에 있습니다. 오른쪽 레일은 오른쪽 사이드바의 패널(에이전트 대화 · 정보 · 기록)을 고릅니다. 두 사이드바는 맨 위가 머리줄이고 상단바 양 끝 버튼(⌘\\ · ⌥⌘\\)으로 여닫으며, 옆 패널은 두 패널을 켰을 때만 보입니다', 'The left rail has buttons for Agents, project initials, the libraries (Knowledge · Papers · Figures) and Networking (Feedback, About, Account and Settings sit at its bottom); Home is at the left end of the top bar. The right rail picks the right sidebar\'s panel (agent conversation · info · records). Both sidebars start with a header row and open and close with the buttons at both ends of the top bar (⌘\\ · ⌥⌘\\); the side pane shows only with Two panes on')}</figcaption>
    </figure>
  )
}

/** 글의 종류 표 */
export const DOC_KINDS: { name: string; what: string; format: string; where: ReactNode }[] = [
  { name: t('원고', 'Manuscript'), what: t('결과를 모으는 개인 초고. 공동 집필·투고는 Overleaf', 'Personal draft gathering results. Co-writing and submission in Overleaf'), format: 'LaTeX', where: <>{c('research.yaml')}{t('의 ', ' ')}{c('sources.manuscript')}</> },
  { name: t('노트', 'Note'), what: t('주제 안에서 완결된 최소 단위: 증명·유도·계산·열린 질문', 'Smallest self-contained unit in a topic: proof, derivation, calculation, open question'), format: 'Markdown + KaTeX', where: <>{c(t('workbench/topics/<주제>/', 'workbench/topics/<topic>/'))} · {c('notes/')} · {c('calc/')}</> },
  { name: t('개념노트', 'Concept note'), what: t('여러 연구가 다시 쓰는 정의·성질. 개념 하나에 노트 하나', 'Definitions and properties reused across projects. One note per concept'), format: 'Markdown + KaTeX', where: <>shared-library {c('concepts/')}</> },
  { name: t('문헌노트', 'Literature note'), what: t('논문 한 편의 정리', 'Summary of one paper'), format: 'LaTeX', where: <>shared-library {c('papers/')}</> },
  { name: t('흐름 (확장)', 'Flow (extension)'), what: t('예 · 아니오 질문 하나와 그 아래 주장, 주장마다 근거인 시도', 'One yes-or-no question, the claims under it, and the attempts that ground each claim'), format: 'YAML + Markdown', where: c(t('workbench/problems/<흐름>/', 'workbench/problems/<flow>/')) },
  { name: t('작업', 'Task'), what: t('에이전트에게 맡기는 일 하나(완료 조건이 있음). 그 파일이 보고서이고 사용자가 판정', 'One piece of work given to an agent (with a done condition). The file is the report, and you give the verdict'), format: t('Markdown + YAML 머리말', 'Markdown + YAML front matter'), where: c('workbench/tasks/') },
]

export function DocKindsTable() {
  return (
    <table className="about-sym-table about-kinds">
      <thead><tr><th>{t('이름', 'Name')}</th><th>{t('무엇', 'What')}</th><th>{t('형식', 'Format')}</th><th>{t('파일', 'File')}</th></tr></thead>
      <tbody>{DOC_KINDS.map((k) => <tr key={k.name}><td><b>{k.name}</b></td><td>{k.what}</td><td className="muted">{k.format}</td><td className="muted">{k.where}</td></tr>)}</tbody>
    </table>
  )
}

/** 상태: 대상마다 같은 색 점을 쓴다. 사용자 차례는 주황, 에이전트 차례는 회색 */
export function StatesTable() {
  const IP = t('진행', 'In progress'), BL = t('멈춤', 'Blocked'), DR = t('폐기', 'Dropped'), SO = t('해결', 'Solved')
  const d = (s: 'in-progress' | 'blocked' | 'stopped' | 'solved', name: string) => <span className="about-state"><StatusDot s={s} name={name} /> {name}</span>
  return (
    <table className="about-sym-table about-states">
      <thead><tr><th>{t('대상', 'Item')}</th><th>{t('상태 (색 점과 이름)', 'Status (colored dot and name)')}</th><th>{t('사용자가 고르는 곳', 'Where you set it')}</th></tr></thead>
      <tbody>
        <tr><td><b>{t('노트', 'Notes')}</b></td><td>{d('in-progress', IP)} {d('blocked', BL)} {d('stopped', DR)} {d('solved', SO)}</td><td className="muted">{t('노트 머리줄 왼쪽의 상태. 멈춤·폐기는 다시 열 조건을 적음', 'Status at the left of the note header row. Blocked and Dropped get a reopen condition')}</td></tr>
        <tr><td><b>{t('작업', 'Tasks')}</b></td><td>{d('in-progress', IP)} {d('blocked', t('판정 대기', 'Awaiting verdict'))} {d('blocked', BL)} {d('stopped', DR)} {d('solved', SO)}</td><td className="muted">{t('작업을 연 화면(의견 보내기 · 승인 · ⋯). 목록에서는 보기만', 'The open task (Send comment · Approve · ⋯). The list only shows it')}</td></tr>
        <tr><td><b>{t('프로젝트', 'Projects')}</b></td><td>{d('in-progress', IP)} {d('blocked', BL)} {d('solved', t('완료', 'Done'))}</td><td className="muted">{t('프로젝트 수정 창', 'Edit project dialog')}</td></tr>
        <tr><td><b>{t('진술', 'Statements')}</b></td><td><span className="about-state"><ProofMark p="solved" /> {t('증명 작업의 상태', 'status of the proof work')}</span> <span className="about-state"><ProofMark p="none" /> {t('증명 작업 없음', 'no proof work')}</span> <span className="about-state"><ProofMark p="given" /> {t('공리·정의', 'axiom or definition')}</span></td><td className="muted">{t('증명하는 노트의 상태를 따라감', 'Follows the status of the note that proves it')}</td></tr>
        <tr><td><b>{t('개념노트', 'Concept notes')}</b></td><td><span className="about-state"><i className="mark-ico" aria-hidden>{Icon.check}</i> {t('확인함', 'Reviewed')}</span> <span className="about-state"><i className="mark-ico" aria-hidden>{Icon.unchecked}</i> {t('확인 전', 'Not reviewed')}</span> <span className="about-state muted">{t('미완성 · 잠김', 'Incomplete · Locked')}</span></td><td className="muted">{t('개념노트 머리줄의 확인 (미완성은 앱이 붙임)', 'Review in the concept note header row (Incomplete is set by the app)')}</td></tr>
        <tr><td><b>{t('소개 절', 'About sections')}</b></td><td><span className="about-state"><i className="mark-ico" aria-hidden>{Icon.check}</i> {t('확인함', 'Reviewed')}</span> <span className="about-state"><span className="rail-count pale about-turn" aria-hidden>2</span> {t('확인 전', 'Not reviewed')}</span> <span className="about-state muted">{t('반영 대기', 'Waiting to apply')}</span></td><td className="muted">{t('소개 오른쪽 「이력」 줄의 ✓(맞아요). 확인 전은 확인한 뒤 그 절을 고친 업데이트가 있으면 자동으로 붙고, 누르면 그 줄이 열림', '✓ (That is right) on a row of "History" on the right of About. Not reviewed appears on its own when an update changed the section after you reviewed it; click it to open that row')}</td></tr>
        <tr><td><b>{t('피드백', 'Feedback')}</b></td><td><span className="about-state">{turn} {t('확인 필요', 'Needs review')}</span> <span className="about-state muted">{t('대기 · 수정(반영 · 거절 · 확인 필요) · 질문(답변) · 제안(동의 · 나중에 · 거절)', 'Waiting · Fix (Applied · Declined · Needs review) · Question (Answered) · Suggestion (Agreed · Later · Declined)')}</span> <span className="about-state">{t('진행 · 질문 · 논의 · 재처리 · 승인', 'Proceed · Ask · Discuss · Redo · Approve')} / {t('진행 · 질문 · 논의 · 중단', 'Proceed · Ask · Discuss · Stop')}</span></td><td className="muted">{t('피드백 화면 항목 아래 입력란의 버튼', 'Buttons under an item on the Feedback screen')}</td></tr>
      </tbody>
    </table>
  )
}

/** 누구 차례인가: 주황은 사용자, 회색은 에이전트 */
export function TurnFigure() {
  return (
    <div className="about-turns" role="img" aria-label={t('주황은 사용자 차례, 회색은 에이전트 차례', 'Orange is your turn, gray is the agent\'s turn')}>
      <div><span className="rail-count about-turn">3</span><span className="turn-dot" /><b>{t('사용자 차례', 'Your turn')}</b><span className="muted">{t('레일 배지, 확인 필요, 판정 대기, 점검. 주황 알약 수나 주황 점 하나의 모양', 'Rail badge, Needs review, Awaiting verdict, Check. An orange pill with a count or a single orange dot')}</span></div>
      <div><Tag className="about-wait">{t('에이전트 대기', 'Waiting on agent')}</Tag><b>{t('에이전트 차례', 'Agent\'s turn')}</b><span className="muted">{t('질문의 답, 피드백 처리를 기다림. 무채색 글자', 'Waiting for an answer to a question or for feedback handling. Neutral text')}</span></div>
    </div>
  )
}

/** 노트 머리줄: 왼쪽 무엇 · 가운데 보기 · 오른쪽 행동 (읽기와 고치기) */
export function NoteToolbarFigure() {
  return (
    <figure className="about-fig about-tb" aria-label={t('노트 머리줄: 왼쪽 상태, 가운데 보기, 오른쪽 저장 상태와 행동', 'Note header row: status on the left, view in the middle, save status and actions on the right')}>
      <div className="tb-zones muted"><span>{t('왼쪽 · 무엇', 'Left · what')}</span><span>{t('가운데 · 보기', 'Middle · view')}</span><span>{t('오른쪽 · 행동', 'Right · actions')}</span></div>
      <div className="tb-bar">
        <span className="tb-l"><StatusDot s="in-progress" label /></span>
        <span className="tb-m" />
        <span className="tb-r"><span className="muted">{t('저장됨 · 3분 전', 'Saved · 3 min ago')}</span><i title={t('수정', 'Edit')}>{Icon.pencil}</i><i title={t('컴파일', 'Compile')}>{Icon.play}</i><i title={t('더 보기', 'More')}>{Icon.more}</i></span>
      </div>
      <figcaption className="muted">{t('읽을 때. ▶는 PDF를 오른쪽 패널에, ⋯은 PDF 보기 · 서식 · 내보내기 · 삭제', 'While reading. ▶ opens the PDF in the right pane, ⋯ has View PDF · Template · Export · Delete')}</figcaption>
      <div className="tb-bar">
        <span className="tb-l"><span className="tb-input">{t('제목 입력란', 'Title input')}</span><StatusDot s="in-progress" /></span>
        <span className="tb-m"><SegmentedInline small><button tabIndex={-1}>{t('원문', 'Source')}</button><button tabIndex={-1}>{t('원문 | 미리보기', 'Source | Preview')}</button><button tabIndex={-1} className="on">{t('바로 보기', 'Live preview')}</button></SegmentedInline></span>
        <span className="tb-r"><span className="muted">{t('저장됨', 'Saved')}</span><i title={t('보기로', 'View')}>{Icon.eye}</i><i title={t('컴파일', 'Compile')}>{Icon.play}</i><i title={t('더 보기', 'More')}>{Icon.more}</i></span>
      </div>
      <figcaption className="muted">{t('연필을 누른 뒤. 연필 자리에 눈이 오고 다른 버튼은 그대로입니다. 고친 것은 자동으로 저장되고 눈(Esc)으로 마칩니다', 'After pressing the pencil. The eye takes the pencil\'s place and the other buttons stay. Edits save on their own; finish with the eye (Esc)')}</figcaption>
    </figure>
  )
}

/** 화살표로 잇는 흐름 그림 */
function Flow({ steps, label }: { steps: { title: ReactNode; sub: ReactNode; turn?: boolean }[]; label: string }) {
  return (
    <ol className="about-flow" aria-label={label}>
      {steps.map((s, i) => <li key={i} className={s.turn ? 'turn' : ''}><b>{s.title}</b><span>{s.sub}</span></li>)}
    </ol>
  )
}

/** 작업: 맡기기 → 완료 조건 → 진행 → 판단 */
export function TaskFlowFigure() {
  return (
    <figure className="about-fig">
      <Flow label={t('작업이 끝나기까지', 'How a task runs')} steps={[
        { title: <>＋ {t('맡기기', 'Delegate')}</>, sub: t('작업 내용 · 완료 조건 · 참고 자료 · 하지 않을 것. 파일 하나가 생김', "Task description · done condition · reference materials · won't do. One file is created") },
        { title: <><StatusDot s="blocked" name={t('완료 조건 승인 대기', 'Awaiting done-condition approval')} /> {t('완료 조건', 'Done condition')}</>, sub: t('비워 두면 바로 시작하고, 에이전트가 제안하면 내가 승인', 'If left empty, the work starts right away. If the agent proposes one, you approve it'), turn: true },
        { title: <><StatusDot s="in-progress" /> {t('진행', 'In progress')}</>, sub: t('컴퓨터의 Claude Code · Codex가 앱 밖에서 일하고 같은 파일에 결과를 채움', 'Claude Code or Codex on the computer works outside the app and fills the result into the same file') },
        { title: <><StatusDot s="blocked" name={t('판정 대기', 'Awaiting verdict')} /> {t('판정 대기', 'Awaiting verdict')}</>, sub: t('결론 · 확인 요청 · 미확인 · 남은 일 제안', 'Conclusion · review requests · not checked · proposed remaining work'), turn: true },
      ]} />
      <div className="about-verdicts">
        <span>{Icon.approve}<b>{t('승인', 'Approve')}</b><span className="muted">→ <StatusDot s="solved" label /></span></span>
        <span>{Icon.comment}<b>{t('의견 보내기', 'Send comment')}</b><span className="muted">{t('고칠 것 한 줄', 'one line on what to fix')} → <StatusDot s="in-progress" label /></span></span>
        <span>{Icon.more}<b>{t('멈춤으로 두기 · 폐기', 'Leave as blocked · Drop')}</b><span className="muted">→ <StatusDot s="blocked" label /> · <StatusDot s="stopped" label /></span></span>
      </div>
      <figcaption className="muted">{t('주황 단계가 사용자 차례입니다. 승인은 사용자만 하고, 판단에 쓴 시간은 일지에 남습니다. 규칙:', 'Orange steps are your turn. Only you approve, and the time spent deciding is kept in the journal. Rules:')} {c('docs/agent-delegated-work.md')}</figcaption>
    </figure>
  )
}

/** 피드백이 반영되는 길 */
export function FeedbackFlowFigure() {
  return (
    <figure className="about-fig">
      <Flow label={t('피드백이 반영되는 길', 'How feedback gets in')} steps={[
        { title: <>{Icon.feedback} {t('남기기', 'Leave')}</>, sub: t('피드백 모드에서 부위를 누름. 화면 그림이 함께 남고 30초 뒤 GitHub에', 'Click a part in feedback mode. A screen picture is saved with it and goes to GitHub after 30 seconds') },
        { title: t('처리', 'Handle'), sub: <>{t('Claude가 고치고', 'Claude fixes it and writes in')} {c('feedback/status.yaml')}{t('에 목표 · 이유 · 변경을 적음', ' the goal · reason · changes')}</> },
        { title: t('반영', 'Ship'), sub: t('검사(CI)를 통과하면 합침. 앱이 새 버전을 받아 쉬는 동안 다시 시작함', 'Merged once checks (CI) pass. The app pulls the new version and restarts while idle') },
        { title: <>{turn} {t('확인', 'Review')}</>, sub: t('결과는 승인 · 재처리, 물음은 진행 · 중단', 'Approve or redo results; proceed or stop on questions'), turn: true },
        { title: t('소개로', 'Move into About'), sub: t('오래 지킬 결정은 이 소개의 설명이 됨', 'Decisions to keep become descriptions on this page') },
      ]} />
    </figure>
  )
}

/** 홈의 상태 기호와 달력 기호 */
export function HomeMarksTable() {
  return (
    <table className="about-sym-table">
      <thead><tr><th>{t('기호', 'Symbol')}</th><th>{t('이름', 'Name')}</th><th>{t('뜻', 'Meaning')}</th><th>{t('사용처', 'Where')}</th></tr></thead>
      <tbody>
        <tr><td className="about-sym"><span className="rail-count">2</span></td><td>{t('확인 필요', 'Needs review')}</td><td>{t('확인이 필요한 노트나 판정할 작업이 있음 (레일의 수와 같음)', 'There are notes to review or tasks awaiting your verdict (same as the rail count)')}</td><td className="muted">{t('프로젝트 줄 · 카드', 'Project rows · cards')}</td></tr>
        <tr><td className="about-sym"><Tag caution>{t('받지 못함', 'Not pulled')}</Tag></td><td>{t('받지 못함', 'Not pulled')}</td><td>{t('GitHub의 새 커밋을 앱이 자동으로 받지 못함. 까닭은 툴팁, 누르면 설정 › 동기화', 'The app cannot pull new commits from GitHub on its own. The tooltip gives the reason; click to open Settings › Sync')}</td><td className="muted">{t('프로젝트 줄 · 카드', 'Project rows · cards')}</td></tr>
        <tr><td className="about-sym">{Icon.check}</td><td>{t('끝낸 할 일', 'Finished to-do')}</td><td>{t('그날 끝낸 할 일', 'A to-do finished that day')}</td><td className="muted">{t('한 일 달력', 'Work calendar')}</td></tr>
        <tr><td className="about-sym">{Icon.pencil}</td><td>{t('노트 고침', 'Note edited')}</td><td>{t('그날 고친 노트', 'A note edited that day')}</td><td className="muted">{t('한 일 달력', 'Work calendar')}</td></tr>
        <tr><td className="about-sym">{Icon.swap}</td><td>{t('상태 바꿈', 'Status changed')}</td><td>{t('노트 상태가 바뀐 기록', 'A record that a note\'s status changed')}</td><td className="muted">{t('한 일 달력 · 기록 달력', 'Work calendar · Records calendar')}</td></tr>
        <tr><td className="about-sym">{Icon.memo}</td><td>{t('메모', 'Memo')}</td><td>{t('그날 적은 메모', 'A memo written that day')}</td><td className="muted">{t('한 일 달력 · 기록 달력', 'Work calendar · Records calendar')}</td></tr>
        <tr><td className="about-sym about-due">{Icon.flag}</td><td>{t('마감', 'Deadline')}</td><td>{t('할 일의 마감 (앞으로의 날, 주황)', 'A to-do\'s deadline (future days, orange)')}</td><td className="muted">{t('한 일 달력 · 기록 달력', 'Work calendar · Records calendar')}</td></tr>
      </tbody>
    </table>
  )
}

/** 노트에 쓰는 표기 */
export function NoteSyntaxTable() {
  const rows: [string, string][] = [
    [t('## 제목', '## Title'), t('절. 왼쪽 사이드바 절 목차에 보임', 'A section. Shows in the section outline in the left sidebar')],
    ['$…$, $$…$$', t('수식 (KaTeX). 기호는 workbench/macros.tex', 'Math (KaTeX). Symbols in workbench/macros.tex')],
    ['\\label{…} · \\ref{…} · \\eqref{…}', t('번호와 참조. 읽기 화면과 PDF에 같은 번호', 'Numbering and references. Same numbers in the reading view and the PDF')],
    [t('![캡션 \\label{…}](파일)', '![caption \\label{…}](file)'), t('그림 문단. 노트 폴더에 없는 이름이면 그림 라이브러리의 그림', 'A figure paragraph. A name not in the note folder means a figure from the figure library')],
    [t('> [!theorem] 제목', '> [!theorem] title'), t('블록. theorem · lemma · proposition · corollary · definition. PDF에서는 그 이름의 환경', 'A block: theorem, lemma, proposition, corollary or definition. In the PDF, the environment of that name')],
    [t('[[개념]]', '[[concept]]'), t('개념노트 링크', 'Concept note link')],
    [t('[@키]', '[@key]'), t('인용 (references.bib). PDF에서는 \\cite', 'Citation (references.bib). \\cite in the PDF')],
    ['^[…]', t('각주', 'Footnote')],
    ['<!-- … -->', t('보이지 않는 메모', 'Hidden memo')],
  ]
  return (
    <table className="about-sym-table about-syntax">
      <thead><tr><th>{t('적는 것', 'You write')}</th><th>{t('보이는 것', 'You see')}</th></tr></thead>
      <tbody>{rows.map(([a, b]) => <tr key={a}><td><code>{a}</code></td><td>{b}</td></tr>)}</tbody>
    </table>
  )
}

/** 파일이 있는 곳: 연구 저장소 · 라이브러리 · 앱 */
export function FileTreeFigure() {
  const r = (path: string, what: string) => <li key={path}><code>{path}</code><span className="muted">{what}</span></li>
  return (
    <div className="about-trees">
      <div className="about-tree"><b>{t('각 연구 저장소', 'Each research repository')}</b>
        <ul>
          {r('workbench/research.yaml', t('프로젝트 정보 · 주제 · sources(정본 위치) · concepts', 'Project info · topics · sources (where the sources of truth are) · concepts'))}
          {r(t('workbench/topics/<주제>/<노트>/', 'workbench/topics/<topic>/<note>/'), t('노트: note.md + note.yaml (LaTeX는 main.tex). 주제 정보는 topic.yaml', 'Note: note.md + note.yaml (LaTeX: main.tex). Topic info in topic.yaml'))}
          {r(t('workbench/notes/<이름>/', 'workbench/notes/<name>/'), t('주제가 없는 노트', 'Notes without a topic'))}
          {r(t('workbench/calc/<이름>/', 'workbench/calc/<name>/'), t('노트(옛 배치), 코드와 함께', 'Notes (old layout), together with code'))}
          {r(t('workbench/tasks/<날짜>-<이름>.md', 'workbench/tasks/<date>-<name>.md'), t('작업 = 보고서', 'Task = report'))}
          {r(t('workbench/log/<날짜>.md', 'workbench/log/<date>.md'), t('할 일 · 끝낸 일 · 상태 변화', 'To-dos · finished work · status changes'))}
          {r(t('workbench/comments/<대상>.md', 'workbench/comments/<target>.md'), t('메모 · 질문 · 코멘트 · 하이라이트', 'Memos · questions · comments · highlights'))}
          {r('workbench/figures/', t('이 프로젝트 그림 + figures.yaml', 'This project\'s figures + figures.yaml'))}
          {r('workbench/materials/', t('참고 자료 (git에 넣지 않음)', 'Reference materials (not in git)'))}
          {r('workbench/macros.tex', t('프로젝트 기호', 'Project symbols'))}
          {r('workbench/STATUS.md', t('에이전트용 요약, 앱이 씀 (git 제외, 정본 아님)', 'Summary for agents, written by the app (not in git, not a source of truth)'))}
        </ul>
      </div>
      <div className="about-tree"><b>shared-library</b>
        <ul>
          {r('concepts/<id>.md', t('개념노트', 'Concept notes'))}
          {r('concepts/macros.tex', t('개념노트 기호 (설정 › 문서 › 명령어)', 'Concept note symbols (Settings › Documents › Macros)'))}
          {r('papers/', t('문헌노트', 'Literature notes'))}
          {r('references.bib · papers.yaml', t('인용 하나 · 논문 분류와 관련 프로젝트', 'One citation file · paper subjects and related projects'))}
          {r(t('.workbench/comments/', '.workbench/comments/'), t('개념노트 · 논문 기록 (concept-<id>.md · paper-<키>.md)', 'Concept-note and paper records (concept-<id>.md · paper-<key>.md)'))}
          {r('figures/', t('함께 쓰는 그림 + figures.yaml', 'Shared figures + figures.yaml'))}
          {r('subjects.yaml', t('분류 나무', 'Subject tree'))}
          {r('preamble/', t('LaTeX 서식', 'LaTeX templates'))}
        </ul>
      </div>
      <div className="about-tree"><b>{t('앱과 설정', 'App and settings')}</b>
        <ul>
          {r('research-workspace/feedback/', t('날짜.md(원문) · status.yaml(처리) · reviews.yaml(승인 · 반려 · 진행 · 중단) · pictures/', '<date>.md (original) · status.yaml (handling) · reviews.yaml (approve, request changes) · pictures/'))}
          {r('~/.config/research-workspace/config.yaml', t('등록한 프로젝트 · 화면 설정 · LaTeX 서식 · 사람들 · 논문 PDF 폴더', 'Registered projects · display settings · LaTeX templates · people · paper PDF folders'))}
          {r('~/.config/research-workspace/google.yaml', t('구글 연결', 'Google connection'))}
        </ul>
      </div>
    </div>
  )
}

/** 피드백 대화의 태그 (10/14 13:32 제안): 피드백 화면의 태그 설명 줄과 같은 목록(feedbackTags.ts) */
export function FeedbackTagsTable() {
  return (
    <table className="about-sym-table about-tags">
      <thead><tr><th>{t('태그', 'Tag')}</th><th>{t('누가', 'Who')}</th><th>{t('뜻', 'Meaning')}</th></tr></thead>
      <tbody>
        {Object.entries(TAG_NOTES).map(([k, v]) => (
          <tr key={k}><td><Tag>{v.name}</Tag></td><td className="muted">{v.who === 'agent' ? t('관리자', 'Maintainer') : t('사용자', 'You')}</td><td>{v.note}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

/** 피드백 유형과 답 (10/21 "답이 명확하고 제한되게"): 답의 첫 줄은 이 표의 말 하나 */
export function FeedbackAnswersTable() {
  const rows: [kind: string, first: string, state: string, means: string, next: string][] = [
    [t('수정', 'Fix'), t('수정 완료 (#PR)', 'Fixed (#PR)'), t('반영 확인', 'Check result'), t('고쳤습니다. 이미 그렇게 되어 있던 것도 그림을 붙여 이 말로 답합니다', 'It is fixed. Something that already worked this way is answered the same way, with a picture'), t('진행 · 질문 · 논의 · 재처리 · 승인', 'Proceed · Ask · Discuss · Redo · Approve')],
    [t('수정', 'Fix'), t('확인 필요', 'Needs your call'), t('진행 승인', 'Approve to build'), t('수정 전에 묻습니다(내용이 사라지거나, 과거 결정과 부딪히거나, 둘 이상으로 읽힐 때)', 'Asks before fixing (content would be lost, it clashes with a past decision, or it reads two ways)'), t('진행 · 질문 · 논의 · 중단', 'Proceed · Ask · Discuss · Stop')],
    [t('질문', 'Question'), t('답변: 있음 / 없음 / 일부', 'Answer: yes / no / partly'), t('답 확인', 'Check answer'), t('코드를 고치지 않고 답만 합니다. 버그를 찾으면 "수정으로 바꿀까요?"를 묻습니다', 'Answers without changing code. A bug found on the way is asked about: "turn this into a fix?"'), t('진행 · 질문 · 논의 · 재처리 · 승인', 'Proceed · Ask · Discuss · Redo · Approve')],
    [t('제안', 'Suggestion'), t('의견에 동의 (작음 · 중간 · 큼)', 'Agreed (small · medium · large)'), t('진행 승인', 'Approve to build'), t('하자는 뜻입니다. 진행을 누르기 전에는 만들지 않습니다', 'Worth doing. Nothing is built until you press Proceed'), t('진행 · 질문 · 논의 · 중단', 'Proceed · Ask · Discuss · Stop')],
    [t('제안', 'Suggestion'), t('나중에', 'Later'), t('답 확인', 'Check answer'), t('좋지만 지금은 아닙니다. 언제 다시 볼지 적습니다', 'Good, but not now; says when to look again'), t('진행 · 질문 · 논의 · 재처리 · 승인', 'Proceed · Ask · Discuss · Redo · Approve')],
    [t('모두', 'Any'), t('거절', 'Declined'), t('답 확인', 'Check answer'), t('하지 않습니다. 이유를 적습니다', 'Will not do it; gives the reason'), t('진행 · 질문 · 논의 · 재처리 · 승인', 'Proceed · Ask · Discuss · Redo · Approve')],
  ]
  return (
    <table className="about-sym-table">
      <thead><tr><th>{t('유형', 'Kind')}</th><th>{t('답의 첫 줄', 'First line')}</th><th>{t('화면 상태', 'State')}</th><th>{t('뜻', 'Meaning')}</th><th>{t('내 버튼', 'Your buttons')}</th></tr></thead>
      <tbody>{rows.map(([kind, first, state, means, next]) => <tr key={`${kind}/${state}`}><td>{kind}</td><td><b>{first}</b></td><td className="muted">{state}</td><td>{means}</td><td className="muted">{next}</td></tr>)}</tbody>
    </table>
  )
}

const toPart = (id: string) => href({ page: 'about', part: id })

/** 창의 다섯 영역 (소개 › 앱의 구성 › 전체 그림). 영역을 누르면 그 설명 쪽으로 간다 */
export function ScreenAreasFigure() {
  return (
    <div className="about-map" data-ui="화면 구조" role="img" aria-label={t('화면 구조: 위에 상단바, 왼쪽에 레일과 왼쪽 사이드바, 가운데 주 패널 · 옆 패널, 오른쪽에 오른쪽 사이드바와 오른쪽 레일', 'Screen layout: top bar on top, rail and left sidebar on the left, the main pane and side pane in the middle, right sidebar and right rail on the right')}>
      <a className="m-title" data-ui="상단바" href={toPart('project')}><b>{t('상단바', 'Top bar')}</b><span>{t('홈 · 왼쪽 사이드바 여닫기 · 뒤로 · 앞으로 · 위치', 'Home · Toggle left sidebar · Back · Forward · Location')}</span><span className="m-title-actions">{t('검색 · 알림 종 · 피드백 · 오른쪽 사이드바 여닫기', 'Search · Bell · Feedback · Toggle right sidebar')}</span></a>
      <div className="m-rail" data-ui="레일">
        <b>{t('레일', 'Rail')}</b>
        <a href={toPart('agents')}>{t('에이전트', 'Agents')}</a>
        <a href={toPart('home')}>{t('저장소', 'Repositories')}</a>
        <a href={toPart('project')}>{t('프로젝트들', 'Projects')}</a>
        <a href={toPart('knowledge')}>{t('지식', 'Knowledge')}</a>
        <a href={toPart('reading')}>{t('논문', 'Papers')}</a>
        <a href={toPart('reading')}>{t('그림', 'Figures')}</a>
        <a href={toPart('network')}>{t('네트워킹', 'Networking')}</a>
        <span className="sp" />
        <a href={toPart('feedback')}>{t('피드백', 'Feedback')}</a>
        <a href={toPart('intro')}>{t('소개', 'About')}</a>
        <a href={toPart('settings')}>{t('계정', 'Account')}</a>
        <a href={toPart('settings')}>{t('설정', 'Settings')}</a>
      </div>
      <div className="m-side" data-ui="왼쪽 사이드바">
        <b>{t('왼쪽 사이드바', 'Left sidebar')}</b>
        <a href={toPart('project')}>{t('머리줄', 'Header row')}<small>{t('프로젝트 아이콘 · 이동 목록 | 파일 | 목차', 'Project icon · Navigation | Files | Contents')}</small></a>
        <a href={toPart('project')}>{t('프로젝트 정보', 'Project info')}<small>{t('현황 · 변경사항 · 규칙', 'Status · Changes · Rules')}</small></a>
        <a href={toPart('project')}>{t('작업', 'Tasks')}<small>{t('에이전트에게 맡긴 작업', 'Work given to agents')}</small></a>
        <a href={toPart('project')}>{t('기록', 'Records')}<small>{t('메모 · 할 일 · 질문', 'Memos · to-dos · questions')}</small></a>
        <a href={toPart('notes')}>{t('문서', 'Documents')}<small>{t('수정 검토 · 원고 · 주제 › 노트', 'Edit review · Manuscript · Topic › note')}</small></a>
        <a href={toPart('reading')}>{t('자료', 'Materials')}<small>{t('참고 자료 · 작업물', 'Reference materials · Outputs')}</small></a>
        <a href={href({ page: 'about', part: 'project', anchor: 'flow' })}>{t('확장', 'Extensions')}<small>{t('켠 것만. 예: 흐름', 'Only those turned on, such as Flow')}</small></a>
      </div>
      <a className="m-main" data-ui="주 패널" href={toPart('project')}><b>{t('주 패널 (왼쪽)', 'Main pane (left)')}</b><span>{t('고른 노트·화면. 위에 탭 바, 그 오른쪽 끝에 두 패널 단추', 'The chosen note or screen. Tab bar on top, with the Two panes button at its right end')}</span></a>
      <a className="m-other" data-ui="옆 패널" href={toPart('reading')}><b>{t('옆 패널 (오른쪽)', 'Side pane (right)')}</b><span>{t('노트의 PDF, 함께 볼 논문·진술', 'The note\'s PDF, papers and statements to view alongside')}</span></a>
      <a className="m-ctx" data-ui="오른쪽 사이드바" href={toPart('notes')}><b>{t('오른쪽 사이드바', 'Right sidebar')}</b><span>{t('오른쪽 레일이 고른 패널 하나: 에이전트 대화 · 정보 · 기록', 'The one panel the right rail picks: agent conversation · info · records')}</span></a>
      <div className="m-rail" data-ui="오른쪽 레일">
        <b>{t('오른쪽 레일', 'Right rail')}</b>
        <a href={toPart('agents')}>{t('대화', 'Conversation')}</a>
        <a href={toPart('notes')}>{t('정보', 'Info')}</a>
        <a href={toPart('project')}>{t('기록', 'Records')}</a>
      </div>
    </div>
  )
}

/** 저장소 · 서버 · 계정 (11/28 사용자 "저장소 관련 소개를 한곳에"): 내 컴퓨터들 ↔ GitHub 저장소들 (피드백 중계 서버는 12/12에 지움) */
export function RepoMapFigure() {
  const box = (name: string, sub: string) => <div className="dm-box dm-small"><b>{name}</b><span className="muted">{sub}</span></div>
  return (
    <figure className="about-fig about-docmap" aria-label={t('저장소 · 서버의 짜임: 내 컴퓨터들이 GitHub의 저장소들과 받고 올린다', 'How repositories and servers fit: your computers pull from and push to repositories on GitHub')}>
      <div className="dm-box dm-project">
        <b>{t('내 컴퓨터들', 'Your computers')}</b><span className="muted">{t('컴퓨터마다 앱 서버 하나, 계산과 로그인 열쇠는 여기에', 'one app server each; work and sign-in keys stay here')}</span>
        <div className="dm-row dm-three">
          {box(t('컴퓨터', 'Computer'), t('앱 서버 127.0.0.1:5174 · 창', 'app server 127.0.0.1:5174 · window'))}
          {box(t('집 서버 (선택)', 'Home server (optional)'), t('늘 켜 둔 한 대 · Tailscale로만', 'one always-on computer · Tailscale only'))}
          {box(t('폰', 'Phone'), t('브라우저로 집 서버나 컴퓨터를 엶', 'opens the home server or a computer in the browser'))}
        </div>
      </div>
      <div className="dm-link muted" aria-hidden>{t('받기 · 올리기 (git)', 'pull · push (git)')}</div>
      <div className="dm-box dm-library">
        <b>GitHub</b><span className="muted">{t('정본. 공개는 앱 저장소뿐', 'the source of truth; only the app repository is public')}</span>
        <div className="dm-row dm-four">
          {box(t('앱 저장소', 'App'), t('공개 · 코드와 소개', 'public · code and About'))}
          {box(t('개인 저장소', 'Personal'), t('비공개 · 피드백 · 설정 사본', 'private · feedback · settings copies'))}
          {box(t('연구 저장소', 'Research'), t('프로젝트마다 · workbench/', 'one per project · workbench/'))}
          {box(t('라이브러리', 'Library'), t('개념노트 · 논문 · 그림', 'concept notes · papers · figures'))}
        </div>
        <span className="muted dm-foot">{t('설치판은 로그인한 계정에 -home · 프로젝트 · -library · -papers 저장소를 만듦', 'the installed app creates -home, per-project, -library and -papers repositories in your account')}</span>
      </div>
    </figure>
  )
}

/** 부품 견본: 공용 컴포넌트의 실제 모양 */
export { PartsFigure } from './partsFigure'

/** 실험 표: 소개 › 실험과 판정 (research/experiments.md의 figure). 표는 규칙 목록을 읽는 ResearchTables.tsx에 있다 */
export { ExperimentsTable, RulesTable } from './ResearchTables'

/** 이름 사전 표: 소개 › 참조 › 이름 사전 (reference/names.md의 figure). 정본은 docs/names.yaml */
export { NamesTable } from './NamesTable'
