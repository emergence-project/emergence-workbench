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

export function PhoneLine({ icon, title, sub, end, pale, danger, disabled, plain, ui, item, onClick }: {
  icon?: ReactNode; title: ReactNode; sub?: ReactNode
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
      <span className="ph-line-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {end !== undefined && end !== null && end !== 0 && <span className={`ph-line-end${pale ? ' pale' : ''}`}>{end}</span>}
      {!plain && <span className="ph-line-go" aria-hidden>›</span>}
    </button>
  )
}

/** 화면의 결정 단추: 하단바 바로 위에 고정한다. 글을 어디까지 내렸든 같은 자리에서 누른다 (12/26 승인) */
export function PhoneActs({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return <div className="ph-acts" data-ui="폰 결정 단추"><div className="ph-acts-row">{children}</div>{note && <p>{note}</p>}</div>
}
