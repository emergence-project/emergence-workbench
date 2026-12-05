import { useState, type ReactNode } from 'react'
import { Card, CardAct, CardActions, CardLabel, CardTurn } from './parts/Card'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { Icon } from './icons'
import { MoreMenu } from './parts/MoreMenu'
import { AgentTag } from './parts/NameTag'
import { Button, IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { Tag, TagButton } from './parts/Tag'
import { Switch } from './parts/SetRow'
import { StatusDot } from './parts/StatusDot'
import { PartsStates } from './partsStates'

/**
 * 부품 견본 (소개 › 화면 기준, 12/5 사용자 요청 「앱의 디자인을 컴포넌트로 정리」).
 * 화면이 쓰는 컴포넌트를 그대로 그리므로, 컴포넌트를 고치면 견본도 함께 바뀐다. 공용 컴포넌트를 더하면 여기에 줄을 더한다.
 */
export function PartsFigure() {
  const [on, setOn] = useState(true)
  const [view, setView] = useState(0)
  const [open, setOpen] = useState(false)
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
          {row(t('고르기 상자', 'Select'), 'Select', <>
            <span><Select aria-label={t('기본', 'Normal')}><option>{t('기본', 'Normal')}</option></Select></span><Select mini aria-label={t('작게', 'Small')}><option>{t('작게', 'Small')}</option></Select><Select quiet aria-label={t('조용히', 'Quiet')}><option>{t('＋ 조용히…', '+ Quiet…')}</option></Select><span><Select lg aria-label={t('크게', 'Large')}><option>{t('크게', 'Large')}</option></Select></span>
          </>, t('고를 것이 많을 때. 머리줄과 작은 줄은 mini, 글 버튼 사이는 quiet, 큰 입력란 옆은 lg', 'When there are many choices. mini in header and small rows, quiet between text buttons, lg next to large inputs'))}
          {row(t('스위치', 'Switch'), 'Switch', <><Switch on={on} onChange={setOn} label={t('켬', 'On')} /><Switch on={false} disabled onChange={() => {}} label={t('못 누름', 'Disabled')} /></>, t('누르면 바로 적용되는 켬 · 끔', 'On/off that applies at once'))}
          {row(t('태그', 'Tag'), 'Tag · TagButton', <>
            <Tag>{t('상태', 'Status')}</Tag><Tag line>{t('종류', 'Kind')}</Tag><Tag strong>{t('정리', 'Theorem')}</Tag><Tag strong mid>{t('명제', 'Proposition')}</Tag><Tag label>{t('분야', 'Field')}</Tag><Tag label line dim>{t('아직 없음', 'Not yet')}</Tag><TagButton type="button" label>{t('누르는 태그', 'Clickable')}</TagButton><Tag plain>{t('흰 바탕', 'Plain')}</Tag><Tag danger>{t('오류', 'Error')}</Tag>
          </>, t('네모는 앱이 정한 말, 알약(label)은 사용자가 지은 말', 'Square for words the app sets, pill (label) for words you make up'))}
          {row(t('이름 태그', 'Name tag'), 'AgentTag · UserTag', <AgentTag by="Claude" />, t('쓴 이와 맡은 이', 'Who wrote it or handles it'))}
          {row(t('상태 점', 'Status dot'), 'StatusDot', <>{(['in-progress', 'blocked', 'stopped', 'solved'] as const).map((s) => <span key={s} className="about-state"><StatusDot s={s} label /></span>)}</>, t('노트 · 지시 · 프로젝트의 상태', 'Status of notes, instructions and projects'))}
          {row(t('빈 상태', 'Empty state'), 'Empty · EmptyBox', <Empty>{t('아직 메모가 없습니다', 'No memos yet')}</Empty>, t('목록이 비었을 때 상자 없는 한 줄', 'One line without a box when a list is empty'))}
          {row(t('카드', 'Card'), 'Card', (
            <Card kind="memo" top={<><CardTurn /><CardLabel icon={Icon.memo}>{t('메모', 'Memo')}</CardLabel><CardActions><CardAct icon={Icon.check} label={t('승인', 'Approve')} /></CardActions></>} bottom={t('오늘', 'Today')}>{t('카드의 본문', 'Card body')}</Card>
          ), t('기록 · 지시 · 여는 것. 자리는 상단줄 · 본문줄 · 하단줄', 'Records, instructions and things that open. Top row, body, bottom row'))}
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
