import type { ReactNode } from 'react'
import type { Attach } from './api'
import { Icon } from './icons'
import { t } from './i18n'
import { Tag } from './parts/Tag'

/** 그림 + 대화(PictureTalk)가 오른쪽 대화에 주는 위치 찍기: 켜는 단추 · 찍은 위치(찍은 차례) · 하나 제거 · 보낸 뒤 모두 지우기 */
export interface MarkKit { button: ReactNode; marks: Attach[]; drop(i: number): void; clear(): void }

/** 글로 보내는 입력란(피드백)에 둘 찍은 위치 칩: 에이전트 입력란의 붙임 칩과 같은 모양, 「이름 ①」과 제거 × */
export function MarkChips({ kit }: { kit?: MarkKit }) {
  if (!kit?.marks.length) return null
  return (
    <div className="ac-chips" data-ui="찍은 위치 칩">
      {kit.marks.map((a, i) => (
        <Tag key={a.label} className="ac-chip" data-ui="첨부 칩">
          <span className="ac-chip-t" title={a.text}>{a.label}</span>
          <button type="button" className="ac-chip-x" aria-label={t(`${a.label} 제거`, `Remove ${a.label}`)} onClick={() => kit.drop(i)}>{Icon.x}</button>
        </Tag>
      ))}
    </div>
  )
}
