import type { ReactNode } from 'react'

/** 폰 목록의 묶음과 줄 (12/26 승인 시안): 홈 · 관리 · 라이브러리 · 에이전트 · ＋와 ⋯ 시트가 같은 줄을 쓴다. 줄 높이는 56px부터(시트는 52px), 줄 전체를 누른다 */
export function PhoneGroup({ title, act, ui, children }: { title?: ReactNode; /** 묶음 이름 오른쪽의 단추 (「모두 16 ›」) */ act?: { label: string; onClick(): void }; ui: string; children: ReactNode }) {
  return (
    <section className="ph-lines" data-ui={ui}>
      {title && <div className="ph-lines-head"><h2>{title}</h2>{act && <button type="button" className="ph-all" data-ui="폰 모두 보기" onClick={act.onClick}>{act.label} ›</button>}</div>}
      <div className="ph-lines-box">{children}</div>
    </section>
  )
}

export function PhoneLine({ icon, color, title, sub, time, dot, end, pale, danger, disabled, plain, ui, item, onClick }: {
  icon?: ReactNode; title: ReactNode; sub?: ReactNode
  /** 아이콘 자리의 색 띠 (둘러보기의 프로젝트 줄). 이 줄은 이름 하나뿐이라 48px이다 */
  color?: string
  /** 오른쪽 끝의 때: 아래 줄이 길어도 밀려나지 않는다 (2027-01-02) */
  time?: string
  /** 제목 앞의 점: turn = 나를 기다림(주황), run = 일하는 중(파랑). 이름은 읽어 주는 글 */
  dot?: { kind: 'turn' | 'run'; name: string }
  /** 오른쪽 끝: 수나 「답하기」. pale이면 옅게(앱의 일) */
  end?: ReactNode; pale?: boolean
  danger?: boolean; disabled?: boolean
  /** 시트의 줄: 끝의 ›를 두지 않는다 */
  plain?: boolean
  ui: string; item?: string; onClick(): void
}) {
  return (
    <button type="button" className={`ph-line${danger ? ' danger' : ''}`} data-ui={ui} data-ui-item={item} disabled={disabled} onClick={onClick}>
      {icon && <span className="ph-line-icon" aria-hidden>{icon}</span>}
      {color && <span className="ph-line-color" style={{ background: color }} aria-hidden />}
      <span className="ph-line-text"><b>{dot && <span className={dot.kind === 'turn' ? 'turn-dot' : 'ph-run-dot'} role="img" aria-label={dot.name} />}{title}</b>{sub && <small>{sub}</small>}</span>
      {time && <span className="ph-line-time">{time}</span>}
      {end !== undefined && end !== null && end !== 0 && <span className={`ph-line-end${pale ? ' pale' : ''}`}>{end}</span>}
      {!plain && <span className="ph-line-go" aria-hidden>›</span>}
    </button>
  )
}
