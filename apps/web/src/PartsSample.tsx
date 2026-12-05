import { useState } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { Button, IconButton, TextButton } from './parts/Button'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { Tag } from './parts/Tag'

/** 설정 › 화면 › 부품 모양의 견본. 실제 부품을 그리므로 고른 값이 곧바로 보인다 */
export function PartsSample() {
  const [view, setView] = useState(0)
  const views = [t('목록', 'List'), t('지도', 'Map'), t('표', 'Table')]
  return (
    <div className="parts-sample" data-ui="부품 견본" aria-label={t('부품 견본', 'Component preview')}>
      <div className="parts-sample-line">
        <Button primary>{t('저장', 'Save')}</Button><Button>{t('취소', 'Cancel')}</Button><Button on>{t('필터 켜짐', 'Filter on')}</Button>
        <IconButton on aria-label={t('켜진 아이콘 버튼', 'Icon button, on')}>{Icon.pencil}</IconButton><IconButton aria-label={t('아이콘 버튼', 'Icon button')}>{Icon.pencil}</IconButton>
        <span><Select aria-label={t('고르기 상자', 'Select')}><option>{t('최근 7일', 'Last 7 days')}</option></Select></span>
      </div>
      <div className="parts-sample-line">
        <Segmented small role="radiogroup" aria-label={t('보기', 'View')}>
          {views.map((v, i) => <button key={v} type="button" role="radio" aria-checked={view === i} className={view === i ? 'on' : ''} onClick={() => setView(i)}>{v}</button>)}
        </Segmented>
        <Tag>{t('진행', 'Active')}</Tag><Tag line>{t('정리', 'Theorem')}</Tag><Tag label>{t('분야', 'Field')}</Tag>
      </div>
      <p className="parts-sample-text">{t('기록 3개가 남았습니다.', '3 records are left.')} <TextButton>{t('기록 열기', 'Open records')}</TextButton> · <TextButton sm muted>{t('처리 과정 보기', 'Show steps')}</TextButton></p>
      <Empty>{t('아직 기록이 없습니다', 'No records yet')}</Empty>
    </div>
  )
}
