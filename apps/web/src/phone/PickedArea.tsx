import { useState, type PointerEvent } from 'react'
import { t } from '../i18n'
import { bigEnough, draftBox, pagePoint, type PageBox } from '../pdfTouch'

/** 폰의 PDF에서 잡은 영역 (2027-01-02 사용자 승인 시안 phone-pdf-menu): 파란 테두리와 어두운 둘레. 두 모서리의 동그라미를 끌어 크기를 고친다 */
export function PickedArea({ box, onChange }: { box: PageBox; /** 없으면 아직 끄는 중 */ onChange?(box: PageBox): void }) {
  /** 고치는 중: 움직이지 않는 모서리(x0, y0)와 손가락(x, y) */
  const [drag, setDrag] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  const now = drag ? draftBox({ page: 0, ...drag }) : box
  const at = (e: PointerEvent<HTMLElement>) => { const page = e.currentTarget.closest('.pdf-page'); return page ? pagePoint(page, e.clientX, e.clientY) : { x: 0, y: 0 } }
  const handle = (end: boolean) => <button type="button" className={`pdf-area-grip${end ? ' end' : ''}`} aria-label={end ? t('영역의 오른쪽 아래 끌기', 'Drag the lower right of the area') : t('영역의 왼쪽 위 끌기', 'Drag the upper left of the area')}
    onPointerDown={(e) => {
      // 메뉴의 바깥 누르기로 들리면 영역이 풀린다
      e.stopPropagation(); e.nativeEvent.stopImmediatePropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setDrag(end ? { x0: box.x, y0: box.y, x: box.x + box.w, y: box.y + box.h } : { x0: box.x + box.w, y0: box.y + box.h, x: box.x, y: box.y })
    }}
    onPointerMove={(e) => { if (drag) setDrag({ ...drag, ...at(e) }) }}
    onPointerUp={() => { setDrag(null); if (drag && bigEnough(now)) onChange?.(now) }} onPointerCancel={() => setDrag(null)} />
  return <div className="pdf-area-pick" data-ui="잡은 영역" style={{ left: `${now.x * 100}%`, top: `${now.y * 100}%`, width: `${now.w * 100}%`, height: `${now.h * 100}%` }}>{onChange && <>{handle(false)}{handle(true)}</>}</div>
}
