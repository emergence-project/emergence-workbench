import type { ReactNode } from 'react'

/**
 * 하단 띠 (명세 177): 글 전체에 대한 결정의 자리. 스크롤하는 칸의 바로 아래에 두어 글을 어디까지 읽었든 같은 자리에서 누른다.
 * 왼쪽은 남은 것과 누르면 일어날 일 두 줄, 오른쪽은 단추 둘까지다. 폰에서는 단추가 둘이면 글 아래로 내려간다.
 * 항목 하나(물음 · 조건 · 주장)의 판단은 여기 두지 않고 그 항목의 맨 아래에 둔다. 누를 수 없는 짙은 단추 대신 남은 곳으로 가는 단추를 둔다 (styles/parts/decide-bar.css)
 */
export const DecideBar = ({ title, note, children }: { title: ReactNode; note?: ReactNode; children: ReactNode }) => (
  <div className="decide-bar" data-ui="하단 띠"><div className="decide-in">
    <div className="decide-say"><b>{title}</b>{note && <span>{note}</span>}</div>
    <div className="decide-acts">{children}</div>
  </div></div>
)
