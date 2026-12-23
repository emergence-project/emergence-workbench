/** 레일의 프로젝트 버튼을 끌어 순서 바꾸기 (App.tsx에서 나눔). 버튼은 RailProjects.tsx가 그리고, 끄는 그림과 미끄러짐은 railDrag.ts에 있다 */
import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type ResearchListItem } from './api'
import { t } from './i18n'
import { moveId, railProjects } from './projectProfile'
import { railDragImage, useRailSlide } from './railDrag'

export function useRailOrder({ researches, setResearches, rid, flash }: {
  researches: ResearchListItem[] | null
  setResearches: Dispatch<SetStateAction<ResearchListItem[] | null>>
  rid: string | null
  flash: (message: string) => void
}) {
  // 레일의 프로젝트 버튼도 끌어서 순서를 바꾼다 (10/7 18:07). 홈 목록·카드와 같은 순서(설정)에 저장한다
  const [railDrag, setRailDrag] = useState<{ from: string | null; over: string | null }>({ from: null, over: null })
  // 10/7 18:07 피드백: 끄는 그림은 둥근 네모만, 끄는 동안 다른 버튼이 비켜나 놓일 자리를 보인다
  const railIds = railProjects(researches ?? [], rid).map((x) => x.id)
  const railShown = railDrag.from && railDrag.over ? moveId(railIds, railDrag.from, railDrag.over) : railIds
  const railBox = useRef<HTMLDivElement>(null)
  useRailSlide(railBox, railShown.join('\n'))

  const railDragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id)
      railDragImage(e)
      setRailDrag({ from: id, over: null })
    },
    onDragEnd: () => setRailDrag({ from: null, over: null }),
    // 끄는 버튼 자신 위에서는 놓일 자리를 그대로 둔다 (자리가 바뀌며 앞뒤로 흔들리지 않게)
    onDragOver: (e: React.DragEvent) => { if (railDrag.from && id !== railDrag.from && railDrag.over !== id) setRailDrag({ ...railDrag, over: id }) },
  })
  const railDropProps = {
    onDragOver: (e: React.DragEvent) => { if (railDrag.from) e.preventDefault() },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      const { from, over } = railDrag
      setRailDrag({ from: null, over: null })
      if (!from || !over || from === over || !researches) return
      // 띠에 없는 프로젝트(멈춤 · 완료)의 자리는 그대로: 전체 순서에서 옮긴다
      const ids = moveId(researches.map((x) => x.id), from, over)
      const byId = new Map(researches.map((x) => [x.id, x]))
      setResearches(ids.map((x) => byId.get(x)!))
      api.setOrder(ids).then((r) => setResearches(r.researches)).catch((err: Error) => flash(t(`순서를 저장하지 못했습니다 — ${err.message}`, `Could not save the order: ${err.message}`)))
    },
  }
  return { railBox, railIds, railShown, railDrag, railDragProps, railDropProps }
}
