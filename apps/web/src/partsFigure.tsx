import { useState, type ReactNode } from 'react'
import { Card, CardAct, CardActions, CardLabel, CardPager, CardTurn } from './parts/Card'
import { DecideBar } from './parts/DecideBar'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { Icon } from './icons'
import { MoreMenu } from './parts/MoreMenu'
import { AgentTag } from './parts/NameTag'
import { Button, IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { Banner } from './parts/Banner'
import { Segmented } from './parts/Segmented'
import { PillBar } from './parts/PillBar'
import { Select } from './parts/Select'
import { LinkChip } from './parts/LinkChip'
import { PickChip } from './parts/PickChip'
import { Tag, TagButton } from './parts/Tag'
import { LowSetRow, Switch } from './parts/SetRow'
import { FolderIcon } from './fileIcons'
import { StatusDot } from './parts/StatusDot'
import { PartsStates } from './partsStates'
import { AddRow } from './parts/AddRow'
import { CardGrid } from './parts/CardGrid'
import { ListArea } from './parts/ListArea'
import { ComposeBox } from './parts/Conversation'
import { FindBox } from './parts/FindBox'
import { SideLabel, SideRow } from './parts/SideRow'
import { WidgetBox } from './parts/WidgetBox'
import { ListTable, type ColumnWidths, type ListColumn, type TableSort } from './parts/ListTable'
import { HeadPick, PageHead, type ListView } from './parts/PageHead'

/** 목록 표 견본의 줄 */
type SampleRow = { id: string; name: string; year: number }
const SAMPLE_ROWS: SampleRow[] = [{ id: 'a', name: t('평면 그래프', 'Planar graph'), year: 2024 }, { id: 'b', name: t('색칠 수', 'Chromatic number'), year: 2025 }, { id: 'c', name: t('켐페 사슬', 'Kempe chain'), year: 2023 }]
const SAMPLE_COLS: ListColumn<SampleRow>[] = [
  { id: 'name', label: t('이름', 'Name'), width: '160px', grow: true, value: (r) => r.name },
  { id: 'year', label: t('연도', 'Year'), width: '72px', num: true, value: (r) => String(r.year) },
]

/**
 * 부품 견본 (소개 › 화면 기준, 12/5 사용자 요청 「앱의 디자인을 컴포넌트로 정리」).
 * 화면이 쓰는 컴포넌트를 그대로 그리므로, 컴포넌트를 고치면 견본도 함께 바뀐다. 공용 컴포넌트를 더하면 여기에 줄을 더한다.
 */
export function PartsFigure() {
  const [on, setOn] = useState(true)
  const [view, setView] = useState(0)
  const [open, setOpen] = useState(false)
  const [listView, setListView] = useState<ListView>('list')
  const [listText, setListText] = useState(() => t('- 첫 줄\n- 둘째 줄', '- First line\n- Second line'))
  const [find, setFind] = useState('')
  const [say, setSay] = useState('')
  const [sort, setSort] = useState<TableSort>({ col: 'name', dir: 1 })
  const [widths, setWidths] = useState<ColumnWidths>({})
  const [picked, setPicked] = useState<string | null>(null)
  const sortedRows = [...SAMPLE_ROWS].sort((a, b) => (sort.col === 'year' ? a.year - b.year : a.name.localeCompare(b.name)) * sort.dir)
  const row = (name: string, code: string, look: ReactNode, when: string) => (
    <tr key={code}>
      <td><b>{name}</b><br /><code>{code}</code></td>
      <td><div className="parts-look">{look}</div></td>
      <td className="muted">{when}</td>
    </tr>
  )
  const views = [t('목록', 'List'), t('카드', 'Cards')]
  return (
    <div className="parts-fig">
      <table className="about-parts">
        <thead><tr><th>{t('부품', 'Component')}</th><th>{t('모양', 'Look')}</th><th>{t('언제 쓰나', 'When to use')}</th></tr></thead>
        <tbody>
          {row(t('버튼', 'Button'), 'Button', <>
            <Button primary>{t('저장', 'Save')}</Button><Button>{t('복사', 'Copy')}</Button><Button ghost>{t('취소', 'Cancel')}</Button><Button danger>{t('삭제', 'Delete')}</Button><Button disabled>{t('못 누름', 'Disabled')}</Button><Button sm>{t('작게', 'Small')}</Button><Button lg>{t('크게', 'Large')}</Button><Button on>{t('고름', 'Selected')}</Button>
          </>, t('가장 중요한 행동 하나만 primary, 되돌리기 어려운 일만 danger', 'primary for the one main action, danger only for what is hard to undo'))}
          {row(t('아이콘 버튼', 'Icon button'), 'IconButton', <>
            <IconButton aria-label={t('수정', 'Edit')} data-tip={t('수정', 'Edit')}>{Icon.pencil}</IconButton><IconButton on aria-label={t('고름', 'Selected')}>{Icon.pencil}</IconButton><IconButton disabled aria-label={t('못 누름', 'Disabled')}>{Icon.pencil}</IconButton><IconButton sm aria-label={t('작게', 'Small')}>{Icon.pencil}</IconButton><IconButton muted aria-label={t('옅게', 'Muted')}>{Icon.pencil}</IconButton>
          </>, t('머리줄은 기본 크기, 항목 안은 작게. 이름은 툴팁으로', 'Normal size in header rows, small inside items. The name goes in the tooltip'))}
          {row(t('텍스트 버튼', 'Text button'), 'TextButton', <><TextButton>{t('자세히', 'Details')}</TextButton><TextButton sm>sm</TextButton><TextButton sm muted>muted</TextButton><TextButton strong>strong</TextButton><span>{t('제목 안: ', 'In a heading: ')}<b><TextButton inherit>inherit</TextButton></b></span></>, t('글 사이의 가벼운 행동과 이동', 'Light actions and links between text'))}
          {row(t('세그먼트', 'Segmented control'), 'Segmented', <>{[false, true].map((small) => (
            <Segmented key={String(small)} small={small} role="radiogroup" aria-label={t('보기', 'View')}>
              {views.map((v, i) => <button key={v} type="button" role="radio" aria-checked={view === i} className={view === i ? 'on' : ''} onClick={() => setView(i)}>{v}</button>)}
            </Segmented>))}</>, t('둘 이상 중 하나 고르기', 'Picking one of a few'))}
          {row(t('알약 막대', 'Pill bar'), 'PillBar', <PillBar comment={{ on, count: 2, tip: t('고칠 곳을 골라 에이전트에게 말하기', 'Pick a place and tell the agent'), onToggle: () => setOn(!on) }}
            zoom={{ label: '100%', canOut: true, canIn: true, onStep: () => undefined, onFit: () => undefined }} />, t('그림 · 표 · 글 · PDF를 보는 곳의 도구. 늘 댓글 | 확대/축소 | 그곳의 것 | ⋯ 차례', 'Tools where pictures, tables, text and PDFs are viewed. Always Ask | zoom | what that place adds | ⋯'))}
          {row(t('고르기 상자', 'Select'), 'Select', <>
            <span><Select aria-label={t('기본', 'Normal')}><option>{t('기본', 'Normal')}</option></Select></span><Select mini aria-label={t('작게', 'Small')}><option>{t('작게', 'Small')}</option></Select><Select quiet aria-label={t('조용히', 'Quiet')}><option>{t('＋ 조용히…', '+ Quiet…')}</option></Select><span><Select lg aria-label={t('크게', 'Large')}><option>{t('크게', 'Large')}</option></Select></span>
          </>, t('고를 것이 많을 때. 머리줄과 작은 줄은 mini, 글 버튼 사이는 quiet, 큰 입력란 옆은 lg', 'When there are many choices. mini in header and small rows, quiet between text buttons, lg next to large inputs'))}
          {row(t('스위치', 'Switch'), 'Switch', <><Switch on={on} onChange={setOn} label={t('켬', 'On')} /><Switch on={false} disabled onChange={() => {}} label={t('못 누름', 'Disabled')} /></>, t('누르면 바로 적용되는 켬 · 끔', 'On/off that applies at once'))}
          {row(t('낮은 줄', 'Low row'), 'LowSetRow', <div className="set-rows low parts-wide"><div className="set-scroll">
            {([['graph-measurements', '~/data/graph-measurements', false], ['archive-2025', t('쓰이지 않음: 폴더가 없습니다 · /Volumes/lab/archive-2025', 'Not used: this folder does not exist · /Volumes/lab/archive-2025'), true]] as const).map(([name, desc, bad]) => <LowSetRow key={name} icon={<FolderIcon open={false} />} name={name} desc={desc} bad={bad} value={t('읽기', 'Read')}><IconButton aria-label={t('제거', 'Remove')}>{Icon.x}</IconButton></LowSetRow>)}
            <LowSetRow name="arxiv.org"><IconButton aria-label={t('제거', 'Remove')}>{Icon.x}</IconButton></LowSetRow>
          </div></div>, t('폴더 · 사이트처럼 길어지는 설정 목록. 틀이 여덟 줄쯤에서 멈추고 안에서 스크롤', 'Settings lists that grow long, such as folders and sites. The frame stops at about eight rows and scrolls inside'))}
          {row(t('태그', 'Tag'), 'Tag · TagButton', <>
            <Tag>{t('상태', 'Status')}</Tag><Tag caution>{t('주의', 'Caution')}</Tag><Tag line>{t('종류', 'Kind')}</Tag><Tag strong>{t('정리', 'Theorem')}</Tag><Tag strong mid>{t('명제', 'Proposition')}</Tag><Tag label>{t('분야', 'Field')}</Tag><Tag label line dim>{t('아직 없음', 'Not yet')}</Tag><TagButton type="button" label>{t('누르는 태그', 'Clickable')}</TagButton><Tag plain>{t('흰 바탕', 'Plain')}</Tag><Tag danger>{t('오류', 'Error')}</Tag>
          </>, t('네모는 앱이 정한 말, 알약(label)은 사용자가 지은 말', 'Square for words the app sets, pill (label) for words you make up'))}
          {row(t('링크 칩', 'Link chip'), 'LinkChip', <><LinkChip kind="concept">{t('개념노트', 'Concept note')}</LinkChip><LinkChip kind="agent">{t('대화', 'Conversation')}</LinkChip><LinkChip kind="task">{t('지시', 'Instruction')}</LinkChip><LinkChip path="lattice.jl">lattice.jl</LinkChip><LinkChip kind="concept" missing>{t('아직 없는 노트', 'Not written yet')}</LinkChip></>,
            t('글이나 파일을 가리키는 것. 색은 갈 곳의 종류, 파일은 흰 바탕', 'Points at a text or a file. The color is the kind of place; files are white'))}
          {row(t('고르기 알약', 'Pick chip'), 'PickChip', <><PickChip on={on} onClick={() => setOn(!on)}>{t('켜고 끄기', 'Toggle')}</PickChip><PickChip>{t('＋ 더하기', '+ Add')}</PickChip></>, t('누르면 고르거나 켜거나 더하는 칩', 'A chip that picks, toggles or adds'))}
          {row(t('이름 태그', 'Name tag'), 'AgentTag · UserTag', <AgentTag by="Claude" />, t('쓴 이와 맡은 이', 'Who wrote it or handles it'))}
          {row(t('상태 점', 'Status dot'), 'StatusDot', <>{(['in-progress', 'blocked', 'stopped', 'solved'] as const).map((s) => <span key={s} className="about-state"><StatusDot s={s} label /></span>)}</>, t('노트 · 지시 · 프로젝트의 상태', 'Status of notes, instructions and projects'))}
          {row(t('띠', 'Banner'), 'Banner', <div className="parts-wide"><Banner>{t('공용 라이브러리 폴더가 아직 없습니다', 'No shared library folder yet')}</Banner><Banner danger>{t('목록을 읽지 못했습니다', 'Could not read the list')}</Banner></div>,
            t('화면 · 목록 위의 한 줄 안내. 오류 · 충돌은 danger, 닫을 수 있으면 onClose', 'One line above a screen or list. danger for errors and conflicts, onClose when it can be closed'))}
          {row(t('빈 상태', 'Empty state'), 'Empty · EmptyBox', <Empty>{t('아직 메모가 없습니다', 'No memos yet')}</Empty>, t('목록이 비었을 때 상자 없는 한 줄', 'One line without a box when a list is empty'))}
          {row(t('카드', 'Card'), 'Card', (
            <Card kind="memo" top={<><CardTurn /><CardLabel icon={Icon.memo}>{t('메모', 'Memo')}</CardLabel><CardActions><CardAct icon={Icon.check} label={t('승인', 'Approve')} /></CardActions></>} bottom={t('오늘', 'Today')}>{t('카드의 본문', 'Card body')}</Card>
          ), t('기록 · 지시 · 여는 것. 자리는 상단줄 · 본문줄 · 하단줄', 'Records, instructions and things that open. Top row, body, bottom row'))}
          {row(t('넘기기', 'Pager'), 'CardPager', <CardPager at={0} count={3} onMove={() => {}} prev={t('앞 카드', 'Previous card')} next={t('다음 카드', 'Next card')} />,
            t('여러 장을 한 자리에서 하나씩: 답할 카드 묶음 · 질문이 여럿인 질문 카드', 'Several pages in one place, one at a time: stacked answer cards and question cards with several questions'))}
          {row(t('하단 띠', 'Bottom bar'), 'DecideBar', <DecideBar title={t('모두 정했습니다', 'Everything is decided')} note={t('승인하면 이대로 만들어도 된다는 뜻입니다', 'Approving means it is OK to build as written')}><Button>{t('의견', 'Comment')}</Button><Button primary>{t('진행 승인', 'Approve to build')}</Button></DecideBar>,
            t('글 전체의 결정. 남은 것과 누르면 일어날 일, 단추는 둘까지. 항목 하나의 판단은 그 항목 아래에', 'The decision on a whole document: what is left, what pressing does, at most two buttons. The judgment on one item goes under that item'))}
          {row(t('왼쪽 목록', 'Left list'), 'SideRow · SideLabel', <div className="parts-side">
            <SideRow icon={Icon.list} label={t('목록', 'List')} on><span className="n">12</span></SideRow>
            <SideLabel act={<IconButton sm aria-label={t('추가', 'Add')}>{Icon.plus}</IconButton>}>{t('묶음 이름', 'Group name')}</SideLabel>
            <SideRow label={t('이름만 둔 줄', 'A row with only a name')} title={t('설명은 툴팁에', 'Details go in the tooltip')}><span className="n">3</span></SideRow>
            <SideRow label={t('펼치는 줄', 'A row that expands')} open={false} />
          </div>, t('왼쪽 사이드바의 줄과 묶음 이름. 이름만 두고 설명은 툴팁에, 고른 줄만 굵게', 'Rows and group names of a left sidebar. Name only, details in the tooltip; only the selected row is bold'))}
          {row(t('위젯 틀', 'Widget box'), 'WidgetBox', <WidgetBox ui="견본 위젯" className="parts-wide" title={t('제목', 'Title')} note="2" onOpen={() => {}}><Empty>{t('위젯의 내용', 'Widget content')}</Empty></WidgetBox>,
            t('첫 화면의 위젯. 제목의 「›」가 넓은 화면을 연다. 높이는 내용만큼', 'A widget on a home page. The title opens the full screen; it is as tall as its content'))}
          {row(t('목록 머리', 'List page head'), 'PageHead · HeadPick', <div className="parts-wide">
            <PageHead title={t('개념노트 12', 'Concept notes 12')} view={listView} onView={setListView}>
              {listView === 'list' ? <Button sm>{t('열 고르기', 'Columns')}</Button> : <HeadPick label={t('정렬', 'Sort')} ui="카드 정렬" aria-label={t('정렬', 'Sort')}><option>{t('제목', 'Title')}</option></HeadPick>}
            </PageHead>
          </div>, t('목록 화면 맨 위: 찾기 입력란 · 무엇과 수 · 표와 카드 · 정렬. 표는 머리를 누르고, 카드는 「정렬」 상자 하나', 'Top of a list screen: search, what and how many, table or cards, sort. Tables sort by header click, cards by one Sort box'))}
          {row(t('여러 줄 입력란', 'Multi-line input box'), 'ListArea', <div className="parts-wide"><ListArea rows={3} value={listText} onText={setListText} aria-label={t('여러 줄 입력란', 'Multi-line input box')} /></div>,
            t('여러 줄 글은 모두 이것으로. 줄 맨 앞 「- 」는 「• 」로 보이고 Enter는 다음 •, Tab은 들여쓰기', 'All multi-line text uses this. A leading "- " shows as "• ", Enter starts the next •, Tab indents'))}
          {row(t('보내는 입력란', 'Send box'), 'ComposeBox', <div className="parts-wide"><ComposeBox value={say} onChange={setSay} placeholder={t('답 · 덧붙일 말', 'Reply · anything to add')} send={{ onSend: () => setSay(''), disabled: !say.trim() }} /></div>,
            t('글을 적어 보내는 곳: 피드백 답 · 수정 검토의 묻기 · 제안. 에이전트 대화의 입력란과 같은 상자, ⌘↵로 보낸다', 'Where you write and send: feedback replies, questions in edit review, proposals. Same box as the agent chat input, ⌘↵ sends'))}
          {row(t('찾기 입력란', 'Search input box'), 'FindBox', <div className="parts-wide"><FindBox slash={false} value={find} onChange={(e) => setFind(e.target.value)} placeholder={t('이름 · 다른 이름', 'Name · alias')} aria-label={t('찾기', 'Search')} /></div>,
            t('목록 · 첫 화면 맨 위 가운데. 결과는 쓰는 화면이 정한다', 'Top center of lists and home pages. The screen decides what the results are'))}
          {row(t('목록 표', 'List table'), 'ListTable', <div className="parts-wide">
            <ListTable rows={sortedRows} cols={SAMPLE_COLS} rowKey={(r) => r.id} label={t('견본 표', 'Sample table')} sort={sort}
              onSort={(col) => setSort((s) => (s.col === col ? { col, dir: s.dir === 1 ? -1 : 1 } : { col, dir: 1 }))} widths={widths} onWidths={setWidths}
              picked={picked} onRow={(r) => setPicked((p) => (p === r.id ? null : r.id))} rowUi="견본 줄" rowItem={(r) => r.id}
              add={<AddRow ui="견본 더하기" label={t('더하기', 'Add')} hint={t('이름을 적거나 파일을 놓기', 'Type a name or drop a file')} />} />
          </div>, t('목록 화면의 표. 머리를 누르면 정렬, 경계를 끌면 폭, 맨 위 점선 줄이 더하기', 'The table of a list screen. Click a header to sort, drag its edge to resize; the dashed row on top adds'))}
          {row(t('더하기 줄', 'Add row'), 'AddRow', <>
            <AddRow ui="견본 더하기" label={t('더하기', 'Add')} hint={t('파일을 놓아도 됩니다', 'Or drop a file')} />
            <AddRow card ui="견본 더하기" label={t('더하기', 'Add')} hint={t('카드 격자 맨 앞', 'First in a card grid')} />
          </>, t('표 맨 위 점선 줄 · 카드 격자 맨 앞 점선 카드. 같은 모양', 'Dashed row on top of a table, dashed card first in a grid. Same look'))}
          {row(t('카드 격자', 'Card grid'), 'CardGrid', <CardGrid min="120px" className="parts-wide">
            {[t('첫째', 'First'), t('둘째', 'Second'), t('셋째', 'Third')].map((name) => <Card key={name} link top={<span className="kcard-title">{name}</span>} bottom={t('오늘', 'Today')} />)}
          </CardGrid>, t('카드를 놓는 격자. 카드 폭은 격자의 값 하나', 'A grid of cards. The card width is one value of the grid'))}
          {row(t('메뉴', 'Menu'), 'MoreMenu', <MoreMenu ui="더 보기 메뉴" items={[{ label: t('이름 바꾸기', 'Rename'), onClick() {} }, { label: t('삭제', 'Delete'), danger: true, divider: true, onClick() {} }]} />, t('자주 쓰지 않는 행동', 'Actions used less often'))}
          {row(t('창', 'Dialog'), 'Dialog', <Button onClick={() => setOpen(true)}>{t('창 열기', 'Open a dialog')}</Button>, t('여러 값을 한 번에 저장하거나 확인을 받을 때', 'Saving several values at once, or asking to confirm'))}
        </tbody>
      </table>
      <h4 className="parts-states-h">{t('상태별 모양', 'Looks by state')}</h4>
      <PartsStates />
      {open && <Dialog title={t('창 견본', 'Sample dialog')} ui="창 견본" onClose={() => setOpen(false)} footer={<Button primary onClick={() => setOpen(false)}>{t('닫기', 'Close')}</Button>}>{t('창의 본문', 'Dialog body')}</Dialog>}
    </div>
  )
}
