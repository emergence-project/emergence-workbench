import { useState } from 'react'
import { t } from './i18n'
import { Icon } from './icons'
import { PopButton } from './parts/PopButton'
import type { RecordPlace } from './workRecords'

/** 앞말 「노트」를 뗀 이름 (RecordPlaceChip과 같게). 노트를 정하지 않고 프로젝트에 남긴 기록은 「노트 없음」 */
const nameOf = (p: RecordPlace) => p.target === 'project' ? t('노트 없음', 'No note') : p.title.replace(/^(노트 |Note: )/, '')
/** 고르기 차례: 「노트 없음」 → 내 차례가 있는 곳 → 최근에 기록이 생긴 곳, 다 끝난 곳은 끝 */
export const pickOrder = (places: readonly RecordPlace[]): RecordPlace[] =>
  [...places].sort((a, b) => Number(b.target === 'project') - Number(a.target === 'project') || Number(b.turn > 0) - Number(a.turn > 0) || Number(b.count > 0) - Number(a.count > 0) || b.latest.localeCompare(a.latest))

/**
 * 메모 화면에서 노트 고르기 (12/26 사용자 「질문 · 할 일 · 메모 양식을 지킨 채로 노트를 골라보면」): 노트마다 칸을 두면 노트가 많을 때 읽기 어렵다.
 * 찾아 고르고, 줄 오른쪽 수는 열린 기록이며 내 차례가 있으면 주황 점이 붙는다
 */
export function RecordPlacePick({ places, place, onPick }: { places: readonly RecordPlace[]; place: string | null; onPick(target: string | null): void }) {
  const on = places.find((p) => p.target === place)
  return <PopButton ui="기록 노트 고르기" tip={t('노트를 골라 그 기록만 보기', 'Show the records of one note')} wide pill down start
    label={<><span className="ac-pop-ico" aria-hidden>{Icon.memo}</span><span className="ac-pick-name">{on ? nameOf(on) : t('모든 노트', 'All notes')}</span> ▾</>}>
    {(close) => <PlaceMenu places={places} place={place} onPick={(p) => { close(); onPick(p) }} />}
  </PopButton>
}

function PlaceMenu({ places, place, onPick }: { places: readonly RecordPlace[]; place: string | null; onPick(target: string | null): void }) {
  const [q, setQ] = useState('')
  const want = q.trim().toLowerCase(), shown = pickOrder(places).filter((p) => nameOf(p).toLowerCase().includes(want))
  const check = (on: boolean) => <span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>
  return <>
    <input className="ac-pick-search" data-ui="노트 찾기" autoFocus placeholder={t('노트 찾기', 'Find a note')} aria-label={t('노트 찾기', 'Find a note')} value={q} onChange={(e) => setQ(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'Enter' && want && shown[0]) onPick(shown[0].target) }} />
    {!want && <button type="button" role="menuitemradio" aria-checked={!place} className={place ? '' : 'on'} onClick={() => onPick(null)}>{check(!place)}{t('모든 노트', 'All notes')}</button>}
    {shown.map((p) => <button key={p.target} type="button" role="menuitemradio" aria-checked={p.target === place} data-ui="노트 고르기" data-ui-item={p.target} className={`record-pick-place${p.target === place ? ' on' : ''}`} onClick={() => onPick(p.target)}>
      {check(p.target === place)}<span className="ac-pick-name">{nameOf(p)}</span>
      {p.turn > 0 && <span className="turn-dot" role="img" aria-label={t(`내 차례 ${p.turn}`, `Your turn ${p.turn}`)} />}<span className="more-menu-note">{p.count}</span></button>)}
    {!shown.length && <div className="muted ac-pop-h">{t('맞는 노트가 없습니다', 'No matching note')}</div>}
  </>
}
