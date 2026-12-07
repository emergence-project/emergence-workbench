import { createContext, type ReactNode } from 'react'
import { COLOR_ROWS, SYMBOL_GROUPS } from './aboutContent'
import type { AboutCheckState } from './aboutChecks'
import type { AboutCheck } from './api'
import { FileTreeFigure } from './aboutFigures'
import { lang, t } from './i18n'
import { Icon } from './icons'
import { AgentLogo } from './agentLogos'
import { ProofMark, StatusDot } from './parts/StatusDot'
import * as portingGuides from './about/reference/porting-guides'
import { Tag } from './parts/Tag'

/** 한눈에 맨 위의 목적 (12/7 사용자 결정: 개발 원칙의 문장 그대로) */
export const INTRO_SUB = t('연구자와 AI 에이전트가 같은 저장소에서 함께 연구하며, 사람이 검증한 지식과 근거만 쌓아 새로운 발견으로 이어 가는 작업대입니다.', 'A workbench where a researcher and AI agents do research together in the same repository, building up only the knowledge and grounds a person has verified, toward new discoveries.')
/** 한눈에의 대상 (12/7 사용자 결정) */
export const INTRO_WHO = t('연구자 한 명이 여러 에이전트를 씁니다. 연구자들 간의 프로젝트별 공유는 장기 계획입니다.', 'One researcher works with several agents. Sharing a project between researchers is a long-term plan.')

/** 한눈에 머리의 정의 세 가지 (2026-11-27 사용자 정의) */
export function IntroPillars() {
  return (
    <ul className="about-pillars">
      {lang === 'ko' ? (<>
        <li><b>함께</b> — 사람과 에이전트가 같은 정보를 보고 서로의 일을 이어받습니다. 남기는 것은 각 연구 저장소에 파일로 두어, 누가 이어 가도 같은 자료에서 시작합니다.</li>
        <li><b>어디서나</b> — 기기가 여러 대여도 어느 기기에서든 접속해 같은 작업을 이어 합니다. 맥 · 윈도우에 설치하고, 폰에서는 같은 앱을 웹 화면으로 엽니다.</li>
        <li><b>한곳에서</b> — 연구 프로젝트, 노트, 공부, 지시, 기록, 네트워크까지 연구에 필요한 전체를 하나의 시스템에서 관리합니다.</li>
      </>) : (<>
        <li><b>Together</b> — people and agents see the same information and pick up each other's work. What is left behind is saved as files in each research repository, so whoever continues starts from the same material.</li>
        <li><b>Anywhere</b> — with several devices, the user connects from any of them and continues the same work. It is installed on Mac or Windows, and on a phone the user opens the same app as a web page.</li>
        <li><b>In one place</b> — research projects, notes, study, instructions, records and networking: everything research needs is managed in one system.</li>
      </>)}
    </ul>
  )
}

/** 첫 쪽: 정의, 소개를 읽는 법, 핵심 이해 */
export function Intro() {
  return (
    <>
      <Section name={t('Emergence Workbench 개요', 'Emergence Workbench overview')} ui="정의">
        <p className="about-lead">{INTRO_SUB}</p>
        <p className="about-who" data-ui="대상">{INTRO_WHO}</p>
        <IntroPillars />
      </Section>

      <Section name={t('이 소개를 읽는 법', 'How to read this page')} ui="읽는 법">
        <h3 className="about-sub first">{t('이 소개는 무엇인가', 'What this page is')}</h3>
        {lang === 'ko' ? (
          <ul className="about-pillars">
            <li><b>정본</b> — 앱의 목적 · 의도 · 화면만 보고 알 수 없는 동작 · 지킬 것 · 결정과 까닭의 정본. 화면 배치와 구현은 코드가 정본이고, 다른 문서는 이 소개의 자세한 설명</li>
            <li><b>짜임</b> — 한눈에 › 앱 구성 › 기능 › 원칙 › 절차 › 참조 › 앞으로 (V2, 12/7). 앱 구성은 구성요소마다 무엇이고 왜 있는지, 기능은 구성요소 차례로 무엇을 왜 만들었는지를 적음. 화면 배치는 적지 않음(참조 › 소개 기준)</li>
            <li><b>피드백</b> — 승인한 피드백은 여기 설명으로 옮기고 피드백 목록에서 지움</li>
          </ul>
        ) : (
          <ul className="about-pillars">
            <li><b>Source of truth</b> — for the app's purpose, intent, behavior the user cannot see on screen, what to keep, and decisions with their reasons. Screen layout and implementation belong to the code; other documents are detailed notes on this page</li>
            <li><b>Layout</b> — At a glance › App structure › Features › Principles › Procedures › Reference › Ahead (V2, 12/7). App structure says what each component is and why it exists; features, in component order, say what was built and why. Screen layout is not described (Reference › How this About is written)</li>
            <li><b>Feedback</b> — approved feedback moves into these descriptions and is deleted from the feedback list</li>
          </ul>
        )}
        <h3 className="about-sub">{t('독자마다 읽는 법', 'How each reader reads it')}</h3>
        <p className="about-note">{t('사용자 · 앱 안 에이전트 · 앱 밖 에이전트가 같은 글을 읽습니다. 그래서 누구나 쉽게 읽히게 씁니다.', 'Users, agents inside the app and agents outside it read the same text, so it is written to be easy for anyone.')}</p>
        <ReadersTable />
      </Section>
    </>
  )
}

/** 1.2 독자마다 읽는 법 (11/27 사용자 「독자를 구분해서, 표로」) */
function ReadersTable() {
  const ko = lang === 'ko'
  const rows: [string, ReactNode, ReactNode, ReactNode][] = ko ? [
    ['사용자', <>레일 맨 아래 「소개」 화면</>, <>화면 그대로. 오른쪽 레일의 정보 단추가 본문 옆에 정보 패널을 엶: 지금 절의 기본정보(종류 · 상태 · 파일 · 고친 때)와 구현, 패널 머리줄의 시계 · 연필을 켜면 이력 · 수정. 절 제목 옆 <b>확인 전</b>은 아직 ✓하지 않은 업데이트가 있다는 뜻(왼쪽 목록에는 줄 끝 옅은 주황 점과 머리줄의 합), <b>반영 대기</b>는 고쳐 보낸 글이 아직 반영되지 않았다는 뜻</>, <>「이력」에서 바뀐 절을 보고 ✓로 확인. 틀린 곳은 「수정」에서 그 자리(문단 · 표 칸 · 그림 속 상자)를 눌러 고친 글을 보냄</>],
    ['앱 안 에이전트', <>「앱 고치기」 대화: 안내문이 <code>pnpm agent:about &lt;고칠 파일&gt;</code>부터 읽게 함. 프로젝트 대화는 MCP <code>about</code></>, <>파일을 읽거나 고치면 앱이 그 파일을 구현으로 적은 절의 요약 · 지킬 것을 한 번씩 덧붙임</>, <>앱을 고친 PR에서 그 절도 고침</>],
    ['앱 밖 에이전트', <>터미널의 Claude Code · Codex 등: 앱 MCP의 <code>about</code> 도구, 또는 앱 저장소에서 <code>pnpm agent:about</code>. AGENTS.md의 「개발 원칙」과 「더 읽을 것」이 가리킴</>, <>파일 · 도구 · 절 이름으로 찾은 절의 전문(요약 · 지금 동작 · 지킬 것 · 결정 · 구현 파일)</>, <>앱을 고친 PR에서 그 절도 고침</>],
  ] : [
    ['Users', <>The About screen at the bottom of the rail</>, <>The screen as it is. The Info button on the right rail opens the Info panel beside the text: the section's basic info (kind · status · file · last changed) and implementation; turning on the clock or pencil in its header row shows History or Edit. <b>Not reviewed</b> beside a section title means an update the user has not marked with ✓ (the list on the left shows a light orange dot at the end of the row and the total in the header row); <b>Waiting to apply</b> means the text the user sent has not been applied yet</>, <>In "History", see changed sections and mark them reviewed with ✓. For anything wrong, click that place in "Edit" (a paragraph, a table cell or a box in a figure) and send the edited text</>],
    ['Agents inside the app', <>"Fix the app" conversations: the brief has the agent start with <code>pnpm agent:about &lt;file to change&gt;</code>. Project conversations: the MCP <code>about</code> tool</>, <>When the agent reads or edits a file, the app adds the summary and keep list of the section that lists that file as its implementation, once each</>, <>Change that section in the PR that changes the app</>],
    ['Agents outside the app', <>Claude Code, Codex and others in a terminal: the app MCP's <code>about</code> tool, or <code>pnpm agent:about</code> in the app repository. "Development principles" and "Read more" in AGENTS.md point here</>, <>The full text of the sections found by file, tool or section name (summary · how it works · keep · decisions · files)</>, <>Change that section in the PR that changes the app</>],
  ]
  return (
    <table className="about-sym-table about-read-table">
      <thead><tr><th>{t('독자', 'Reader')}</th><th>{t('어디서 읽나', 'Where')}</th><th>{t('무엇을 받나', 'What they get')}</th><th>{t('고칠 때', 'When changing')}</th></tr></thead>
      <tbody>{rows.map(([who, where, what, fix]) => <tr key={who}><td><b>{who}</b></td><td>{where}</td><td>{what}</td><td>{fix}</td></tr>)}</tbody>
    </table>
  )
}

/**
 * 기호와 의미 쪽의 표 (10/15 피드백 "기호와 의미 절"): 절 id마다 하나. 색 표(10/4, COLOR_ROWS)와 기호 표(10/4 17:57, SYMBOL_GROUPS)는 about/symbolTables.tsx
 */
export function SymbolTable({ id }: { id: string }) {
  if (id === 'colors') return (
    <table className="about-sym-table about-color-table">
      <thead><tr><th>{t('색', 'Color')}</th><th>{t('이름', 'Name')}</th><th>{t('뜻', 'Meaning')}</th><th>{t('사용처', 'Where')}</th></tr></thead>
      <tbody>
        {COLOR_ROWS.map((r) => (
          <tr key={r.name}>
            <td className="about-sym">{r.status ? (r.status === 'none' ? <ProofMark p="none" /> : <StatusDot s={r.status} />) : <span className="about-swatch" style={{ background: `var(${r.token})` }} />}<span className="about-color-name">{r.color}</span></td>
            <td>{r.name}</td><td>{r.meaning}</td><td className="muted">{r.where}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
  const groups = SYMBOL_GROUPS({ icons: Icon, logo: <span className="name-tag"><AgentLogo agent="claude-code" /></span> })
  const rows = id === 'actions' ? groups[0]!.rows : id === 'marks' ? groups[1]!.rows : id === 'screens' ? screenIcons() : null
  if (!rows) return null
  return (
    <table className="about-sym-table">
      <thead><tr><th>{t('기호', 'Symbol')}</th><th>{t('이름', 'Name')}</th><th>{t('뜻', 'Meaning')}</th><th>{t('사용처', 'Where')}</th></tr></thead>
      <tbody>
        {rows.map((r) => <tr key={r.name}><td className="about-sym">{r.mark}</td><td>{r.name}</td><td>{r.meaning}</td><td className="muted">{r.where}</td></tr>)}
      </tbody>
    </table>
  )
}

/** 화면으로 가는 아이콘: 레일 · 왼쪽 사이드바 · 상단바 (icons.tsx를 그대로) */
const screenIcons = () => [
  { mark: Icon.home, name: t('홈', 'Home'), meaning: t('모든 프로젝트와 한 일 달력', 'All projects and the work calendar'), where: t('상단바 왼쪽 끝', 'Left end of the top bar') },
  { mark: Icon.sparkList, name: t('에이전트', 'Agents'), meaning: t('모든 에이전트 대화', 'All agent conversations'), where: t('레일 맨 위', 'Top of the rail') },
  { mark: Icon.library, name: t('지식', 'Knowledge'), meaning: t('개념노트 라이브러리', 'Concept note library'), where: t('레일', 'Rail') },
  { mark: Icon.papers, name: t('논문', 'Papers'), meaning: t('논문과 책, PDF', 'Papers, books and PDFs'), where: t('레일', 'Rail') },
  { mark: Icon.figures, name: t('그림', 'Figures'), meaning: t('노트에서 함께 쓰는 그림', 'Figures shared across notes'), where: t('레일', 'Rail') },
  { mark: Icon.network, name: t('네트워킹', 'Networking'), meaning: t('저자와 공동 연구자들', 'Authors and collaborators'), where: t('레일', 'Rail') },
  { mark: Icon.feedback, name: t('피드백', 'Feedback'), meaning: t('모든 피드백', 'All feedback'), where: t('레일 아래', 'Bottom of the rail') },
  { mark: Icon.info, name: t('소개', 'About'), meaning: t('이 앱 소개', 'This About page'), where: t('레일 아래', 'Bottom of the rail') },
  { mark: Icon.projectInfo, name: t('프로젝트 정보', 'Project info'), meaning: t('그 프로젝트의 설명 · 시작일 · 현황 · 변경사항 · 규칙', 'That project\'s description, start date, status, changes and rules'), where: t('왼쪽 사이드바 맨 위', 'Top of the left sidebar') },
  { mark: Icon.repo, name: t('저장소', 'Repository'), meaning: t('프로젝트마다 GitHub와 같은지 보고 동기화하기', 'See whether each project matches GitHub, and sync it'), where: t('레일', 'Rail') },
  { mark: Icon.settings, name: t('설정', 'Settings'), meaning: t('앱 설정과 업데이트', 'App settings and updates'), where: t('레일 맨 아래', 'Bottom of the rail') },
  { mark: Icon.comment, name: t('기록', 'Records'), meaning: t('프로젝트의 메모 · 할 일 · 질문 · 지시', 'The project\'s memos, to-dos, questions and instructions'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: Icon.review, name: t('수정 검토', 'Edit review'), meaning: t('에이전트가 고친 노트를 변경사항마다 검토', 'Review each change agents made to notes'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: Icon.branch, name: t('흐름', 'Flow'), meaning: t('메시지를 쓰고 시작한 질문과 그 아래에서 해 본 방법(시도)의 나무', 'Questions started with a message, and the tree of methods (attempts) tried under them'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: Icon.manuscript, name: t('원고', 'Manuscript'), meaning: t('원고 화면과 원고 목록', 'Manuscript screen and list'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: Icon.clip, name: t('참고 자료', 'References'), meaning: t('프로젝트에 둔 자료 파일', 'Material files in the project'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: Icon.outputs, name: t('작업물', 'Outputs'), meaning: t('에이전트가 건넨 파일', 'Files that agents handed over'), where: t('왼쪽 사이드바', 'Left sidebar') },
  { mark: <>{Icon.back}{Icon.forward}</>, name: t('뒤로 · 앞으로', 'Back · Forward'), meaning: t('지나온 화면 사이를 오감', 'Move between screens the user visited'), where: t('상단바 왼쪽', 'Left of the top bar') },
  { mark: Icon.split, name: t('두 패널', 'Two panes'), meaning: t('주 패널 옆에 옆 패널을 열고 닫음', 'Open or close the side pane next to the main pane'), where: t('탭 바 오른쪽 끝 (프로젝트)', 'Right end of the tab bar (projects)') },
]

export function Reference() {
  return (
    <>
      <Section name={t('단축키와 조작', 'Shortcuts and actions')} ui="단축키와 조작">
        <dl className="props">
          <dt><kbd>/</kbd></dt><dd>{t('앱 전체 검색 — 글을 쓰는 중이 아닐 때 (상단바 돋보기와 같음)', 'Search the whole app, when the user is not typing (same as the magnifier in the top bar)')}</dd>
          <dt><kbd>⌘</kbd> <kbd>↵</kbd></dt><dd>{t('LaTeX 편집기(원고·LaTeX 노트)에서 컴파일. 수정 창 · 맡기기 창 · 기록 입력란에서는 저장', 'Compile in the LaTeX editor (manuscripts, LaTeX notes). Save in edit dialogs, the Delegate dialog and the records input')}</dd>
          <dt><kbd>⌘</kbd> <kbd>S</kbd></dt><dd>{t('편집기에서 저장 (노트는 고치면 잠시 뒤 자동으로 저장됩니다)', 'Save in the editor (notes save on their own shortly after the user edits)')}</dd>
          <dt><kbd>⌘</kbd> <kbd>\</kbd></dt><dd>{t('왼쪽 사이드바 켜고 끄기', 'Toggle the left sidebar')}</dd>
          <dt><kbd>⌥</kbd> <kbd>⌘</kbd> <kbd>\</kbd></dt><dd>{t('오른쪽 사이드바 켜고 끄기', 'Toggle the right sidebar')}</dd>
          <dt><kbd>M</kbd></dt><dd>{t('빠른 메모 — 글을 쓰는 중이 아닐 때', 'Quick memo, when the user is not typing')}</dd>
          <dt><kbd>Esc</kbd></dt><dd>{t('창 닫기, 수정 취소', 'Close a dialog, cancel editing')}</dd>
          <dt><kbd>⌘</kbd> <kbd>K</kbd>, <kbd>/</kbd></dt><dd>{lang === 'ko' ? <>개념노트 편집기의 명령 메뉴 (<kbd>/</kbd>는 줄 맨 앞이나 띄어쓰기 뒤에서). <kbd>[[</kbd>로 개념, <kbd>[@</kbd>로 출처 찾기</> : <>Command menu in the concept note editor (<kbd>/</kbd> at the start of a line or after a space). <kbd>[[</kbd> finds concepts, <kbd>[@</kbd> finds sources</>}</dd>
          <dt>{t('PDF 누르기', 'Click in a PDF')}</dt><dd>{t('원고·LaTeX 노트의 그 줄로 이동 (원고는 다른 장이면 그 장을 엽니다)', 'Go to that line of the manuscript or LaTeX note (for a manuscript, opens the chapter if it is a different one)')}</dd>
          <dt>{t('커서 옮기기', 'Move the cursor')}</dt><dd>{t('PDF에서 그 부분을 노랗게 표시', 'Marks that part of the PDF in yellow')}</dd>
          <dt>{t('피드백 모드', 'Feedback mode')}</dt><dd>{t('상단바 피드백(핀 + 글줄) 버튼. 화면 부위를 눌러 남기면 부위 이름과 화면 그림이 함께 쌓입니다', 'The Feedback button in the top bar (pin with text lines). Click a part of the screen to leave a comment; the part name and a picture of the screen are saved with it')}</dd>
        </dl>
      </Section>
      <Section name={t('파일 위치', 'Where files are')} ui="파일이 있는 곳">
        <FileTreeFigure />
        <p className="about-note">{lang === 'ko' ? <>원고는 <code>research.yaml</code>의 <code>sources.manuscript</code>에 적은 자리에 그대로 있고, 앱 컴파일 결과는 <code>workbench/.build/</code>에만 둡니다. 옮기지 않은 Study 노트는 iCloud Obsidian의 Study vault에서 읽기만 합니다.</> : <>Manuscripts stay where <code>sources.manuscript</code> in <code>research.yaml</code> says, and the app's compile output goes only in <code>workbench/.build/</code>. Study notes not moved yet are read only from the Study vault in iCloud Obsidian.</>}</p>
      </Section>
      {/* 이식 안내서 목록 (11/19): 글은 about/reference/porting-guides.tsx */}
      <Section name={(lang === 'ko' ? portingGuides.ko : portingGuides.en).title} ui="다른 앱에 옮기기" id="ports">
        <ul className="about-list">{(lang === 'ko' ? portingGuides.ko : portingGuides.en).items.map((it, n) => <li key={n}>{it.text}</li>)}</ul>
      </Section>
    </>
  )
}

/** One list row in both languages: [bold title, rest] */
type Row2 = [ReactNode, ReactNode?]
const rows = (list: Row2[]) => list.map(([b, rest], n) => <li key={n}><b>{b}</b>{rest !== undefined && <> — {rest}</>}</li>)
const rowsEn = (list: Row2[]) => list.map(([b, rest], n) => <li key={n}><b>{b}</b>{rest !== undefined && <>: {rest}</>}</li>)

export function Next() {
  return (
    <>
      <Section name={t('방향', 'Direction')} ui="방향">
        <p className="about-vision">{t('연구자와 AI 에이전트가 함께 일하는 신뢰할 수 있는 작업대. 지식과 근거를 쌓아 새로운 발견으로.', 'A trustworthy workbench where a researcher and AI agents work together. Building up knowledge and grounds, toward new discoveries.')}</p>
      </Section>
      <Section name={t('아직 없는 것', 'Not there yet')} ui="아직 없는 것">
        <ul className="about-list">
          {lang === 'ko' ? rows([
            ['본문 검색', '상단바 검색은 이름 · 개념노트 본문 · 기록을 찾습니다. 일지 글, 원고·노트 본문, 논문·그림 라이브러리, 종결 조건이 있는 지시는 아직 찾지 않습니다'],
            ['구글 캘린더에 마감 바로 쓰기', '쓰기 권한은 구글이 민감하게 보는 권한이라 두지 않습니다. 마감은 홈의 「마감 내보내기」 파일을 구글 캘린더에서 가져와 넣습니다'],
            ['이력', '에이전트가 파일을 고친 것을 하나씩 비교하고 되돌리기 (지시의 결과를 승인하거나 수정으로 돌려보내는 것은 기록 화면 맨 위에 있습니다)'],
            ['노트 쓰기 도움', <><code>\ref</code> 자동완성, 그림 끌어다 넣기 (<code>[@</code> 인용 찾기는 있습니다)</>],
            ['재현 맡기기', '지시의 결과를 다른 세션이 다시 돌려 확인하게 맡기기'],
            ['개념노트 그림과 내보내기', 'tikz·양자 회로 그림, 손그림 붙이기, LaTeX로 내보내기'],
            ['개념노트로 옮기기', '노트의 일부를 개념노트로 옮기고, 원래 자리에는 링크를 남기기'],
            ['원고 보호 훅', '에이전트가 원고나 맡긴 폴더 밖을 고치려 하면 실제로 막기'],
            ['다른 기기에서 쓰기', '늘 켜진 서버에서 앱을 돌리고, 나중에 구글 로그인으로 들어가기'],
            ['지식 연결 그래프', '개념노트와 노트가 어떻게 이어지는지 그림으로 보기'],
            ['흐름 다시 보기', '고른 흐름 하나를 2주 써 본 뒤 공통 규칙 15번·칸 이름·대기열·지도를 다시 봅니다'],
            ['저장 값 영어로', '연구 파일에 쓰는 값(일지 머리·상태 이름 등)을 영어로 바꾸기, 파일 형식 명세와 함께'],
            ['레일에서 프로젝트 숨기기'],
            ['글 역할 일곱을 가운데 화면에도 · 설정에서 역할마다 크기 고르기', '12/1: 글 역할 일곱(소개 › 디자인 › 값과 부품)을 가운데 화면에도 맞추고, 어긴 줄을 잡는 검사를 더합니다. 그 뒤 반드시 설정에서 제목 · 본문 · 보조 글 크기를 따로 고르게 합니다(11/30 결정). 그때까지는 설정의 「글자 크기」 배율 하나가 모든 글을 함께 키웁니다'],
            ['개념노트의 이력', '개념노트에서도 이력 보기'],
            ['중앙의 물음 카드', '물음 카드의 「이 대화에서 늘」을 중앙에서는 「한 번」만'],
            ['기록에서 여는 대화는 자동 권한으로', '12/1: 기록의 질문 · 지시에서 여는 대화'],
            ['다른 컴퓨터도 앱 폴더 분리', '12/1: 실사용 앱을 작업 폴더와 다른 폴더에서 돌리는 것(#887)을 한 대에서 본 뒤 다른 컴퓨터로 넓히기 (소개 › 실험, 다시 볼 날 12/5)'],
            ['Zotero 연결', '나중에'],
            ['연구자들 간의 프로젝트별 공유', '장기 계획(12/7): 지금은 연구자 한 명이 여러 에이전트를 씁니다. 프로젝트마다 다른 연구자와 함께 쓰게 하기'],
          ]) : rowsEn([
            ['Full-text search', 'The top bar search finds names, concept note bodies and records. It does not search journal text, manuscript and note bodies, the paper and figure libraries, or instructions with completion criteria yet'],
            ['Writing deadlines straight to Google Calendar', 'Write access is a scope Google treats as sensitive, so the app does not ask for it. Deadlines go in by importing the "Export deadlines" file from Home into Google Calendar'],
            ['History', 'Compare and undo each change an agent made to files, one by one (approving or sending back instruction results is at the top of Records)'],
            ['Help writing notes', <><code>\ref</code> autocomplete, dragging in figures (searching citations with <code>[@</code> is there)</>],
            ['Delegating reproduction', 'Have another session rerun an instruction\'s result to check it'],
            ['Figures and export for concept notes', 'tikz and quantum circuit figures, attaching hand drawings, export to LaTeX'],
            ['Moving into concept notes', 'Move part of a note into a concept note and leave a link in its place'],
            ['Manuscript protection hook', 'Actually block an agent that tries to edit a manuscript or anything outside its delegated folder'],
            ['Using it from other devices', 'Run the app on an always-on server, and later sign in with Google'],
            ['Knowledge link graph', 'See as a picture how concept notes and notes connect'],
            ['Reviewing flows', 'After using one chosen flow for two weeks, revisit common rule 15, field names, the queue and the map'],
            ['Stored values in English', 'Change the values written into research files (journal headings, status names and so on) to English, together with the file format spec'],
            ['Hiding projects from the rail'],
            ['The seven text roles in the center screens · picking a size per role in Settings', '12/1: apply the seven text roles (About › Design › Values and components) to the center screens too, and add a check that catches lines breaking them. After that, choosing title, body and secondary text sizes separately in Settings will be done (decided 11/30). Until then the single Text size setting scales all text together'],
            ['Concept note history', 'View history in concept notes too'],
            ['Question cards in the central conversation', '"Always in this conversation" on question cards becomes "Once" in the central conversation'],
            ['Automatic permissions for conversations opened from records', '12/1: conversations opened from a question or instruction in records'],
            ['Split app folder on the other computers too', '12/1: running the live app from a folder other than the work folder (#887) is tried on one computer first, then extended (About › Experiments, review date 12/5)'],
            ['Zotero integration', 'Later'],
            ['Sharing a project between researchers', 'Long-term plan (12/7): for now one researcher works with several agents. Later, each project can be shared with other researchers'],
          ])}
        </ul>
      </Section>
      <Section name={t('장기', 'Long term')} ui="장기">
        <ul className="about-list">
          {lang === 'ko' ? rows([
            ['서로 잇기', '라이브러리의 그림·자료와 노트·계산을 서로 이어, 어디에 쓰였는지 양쪽에서 보기'],
            ['검산과 검증 표시', '유도·계산을 독립된 에이전트와 SymPy·Mathematica로 다시 확인하고, 확인했는지를 노트에 보이기'],
            ['새 논문 잇기', '멈춘 질문과 새 논문을 이어 보기 (emergence 루틴·사이트와 연결)'],
            ['공유', '공동연구자에게 읽기 전용으로 보여 주기'],
          ]) : rowsEn([
            ['Linking both ways', 'Link library figures and materials with notes and calculations, and see from either side where each is used'],
            ['Rechecking and verification marks', 'Recheck derivations and calculations with an independent agent and SymPy or Mathematica, and show on the note whether they were checked'],
            ['Linking new papers', 'Connect blocked questions with new papers (tied to the emergence routine and site)'],
            ['Sharing', 'Show it read only to collaborators'],
          ])}
        </ul>
      </Section>
      <Section name={t('답을 기다리는 것', 'Waiting for the user\'s answer')} ui="답을 기다리는 것">
        <ul className="about-list">
          <li>{t('절 제목 옆 "확인 전" (왼쪽 목록 줄 끝의 점과 머리줄의 합으로도 표시, 누르면 이력에서 확인)', '"Not reviewed" next to a section title (also shown as a dot at the end of the row and a total in the header row of the list on the left; click to review in History)')}</li>
          <li>{t('피드백 화면의 "확인 필요"', '"Needs review" on the Feedback screen')}</li>
          <li>{t('구글 연결용 클라이언트를 설정에 넣기', 'Enter the client for the Google connection in Settings')}</li>
          <li>{t('서버 맥(맥미니)에 앱을 서비스로 두기', 'Keep the app running as a service on the server Mac (Mac mini)')}</li>
          <li>{t('맥 앱에서 확인만: ⋯ 메뉴의 「Finder에서 보기」', 'Check in the Mac app only: "Show in Finder" in the ⋯ menu')}</li>
          <li>{t('맥미니에서 한 번에 설치 돌리기', 'Run the one-step install on the Mac mini')}</li>
        </ul>
      </Section>
    </>
  )
}

export const PartTitle = createContext('')
/** 절 머리의 확인 상태와 이력 보기에 쓰는 것 */
export interface SectionCheckView { key: string; rec?: AboutCheck; prs: number[]; dates: Record<string, string>; enabled: boolean; history: boolean; state: AboutCheckState }

/** 2026-11-03 → 11/3 */
const shortDate = (d?: string) => { const m = d && /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${Number(m[1])}/${Number(m[2])}` : '' }

/** noToc: 절 하나씩 여는 쪽의 절 제목은 왼쪽 목록에 있으니 목차(pageToc.tsx)에서 뺀다 (12/2) */
export function Section({ name, ui, id, check, onReview, noToc, children }: { name: string; ui: string; id?: string; check?: SectionCheckView; onReview?: () => void; noToc?: boolean; children: ReactNode }) {
  const checked = check?.rec?.checked !== undefined && check.state === 'checked'
  return (
    <section data-ui={ui} id={id && `about-${id}`}>
      <div className="sec-head" {...(noToc && { 'data-toc-off': '' })}>
        <h2>{name}</h2><span className="sp" />
        {check?.state === 'unchecked' && <button type="button" className="about-unsure" data-ui="확인 전" data-tip={t('이력에서 확인하기', 'Review in History')} onClick={onReview}>{t('확인 전 ›', 'Not reviewed ›')}</button>}
        {check?.state === 'pending' && <Tag className="about-pending" data-ui="반영 대기" title={t('고쳐 보낸 글을 아직 반영하지 않았습니다', 'The text you sent has not been applied yet')}>{t('반영 대기', 'Waiting to apply')}</Tag>}
        {check?.history && checked && <span className="about-checked" data-ui="확인함"><i className="mark-ico" aria-hidden>{Icon.check}</i>{t(`확인함 ${shortDate(check.rec!.at)}`, `Reviewed ${shortDate(check.rec!.at)}`)}</span>}
      </div>
      <div className="about-sec-body">{children}</div>
    </section>
  )
}
