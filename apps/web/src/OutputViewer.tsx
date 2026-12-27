// 크게 보기 창 안의 작업물: 가운데 탭(OutputTab.tsx)과 같은 막대 · 본문 · 수정 (12/27 피드백 「크게보기 창에서도 바로 편집」).
// 저장하지 않은 고침은 창(PictureGallery)이 닫거나 넘기기 전에 묻는다
import { useState } from 'react'
import type { OutputRow } from './api'
import { canLook, OutputBody, viewOf, type BodyPick } from './OutputBody'
import { canEditText, useOutputEdit } from './outputEdit'
import { OutputEditButtons, OutputEditor } from './OutputEditor'
import { HeadBar } from './parts/HeadBar'
import type { PillComment } from './parts/PillBar'
import { SlideTools, type SlideNow } from './SlideEditor'
import type { ViewComments } from './ViewComments'
import { pillZoom } from './viewZoom'

export function OutputViewer({ rid, o, comment, pick, ask }: { rid: string; o: OutputRow; /** 댓글을 받는 곳이 있을 때만 */ comment?: PillComment; pick?: BodyPick; ask?: ViewComments }) {
  const [zoom, setZoom] = useState(1)
  const [slide, setSlide] = useState<SlideNow | null>(null)
  const e = useOutputEdit(rid, o), view = viewOf(o.ext)
  return <>
    {/* PDF의 막대는 제 도구 줄 안에 있다 */}
    {canLook(o) && view !== 'pdf' && <HeadBar comment={e.on ? undefined : comment} zoom={!e.on || view === 'table' ? pillZoom(zoom, setZoom) : undefined} tools={e.on && o.slides ? <SlideTools now={slide} /> : undefined}>
      {canEditText(o) && <OutputEditButtons o={o} e={e} onStart={() => ask?.off()} />}
    </HeadBar>}
    {e.on ? <OutputEditor rid={rid} o={o} e={e} zoom={zoom} onSlide={setSlide} /> : <OutputBody rid={rid} o={o} zoom={zoom} pick={pick} ask={ask} />}
  </>
}
