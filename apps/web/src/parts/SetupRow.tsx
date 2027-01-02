import type { ReactNode } from 'react'
import { t } from '../i18n'

const Dot = ({ ok, optional }: { ok: boolean; optional?: boolean }) =>
  <span className={`g ${ok ? 'solved' : optional ? 'stopped' : 'blocked'}`} role="img" aria-label={ok ? t('됨', 'Done') : optional ? t('선택', 'Optional') : t('할 차례', 'To do')} title={ok ? t('됨', 'Done') : optional ? t('선택: 쓰고 싶을 때만', 'Optional: only if you want it') : t('할 차례', 'To do')} />

/** 설정의 줄 카드 한 줄: 상태 점 · 이름(옆에 옅은 값) · 설명 · 오른쪽 단추 */
export function SetupRow({ ok, optional, name, sub, children, action, ui, open, onToggle }: { ok: boolean; optional?: boolean; name: string; sub?: ReactNode; children: ReactNode; action?: ReactNode; ui: string; /** 누르면 아래를 펼치는 줄 */ open?: boolean; onToggle?(): void }) {
  const main = <><div className="set-name">{name}{sub && <small className="setup-sub">{sub}</small>}</div><div className="setup-desc">{children}</div></>
  return (
    <div className="setup-row" data-ui={ui}>
      <Dot ok={ok} optional={optional && !ok} />
      <div className="setup-main">
        {onToggle ? <button type="button" className="setup-toggle" aria-expanded={open} onClick={onToggle}>{main}</button> : main}
      </div>
      {action && <div className="setup-act">{action}</div>}
    </div>
  )
}

/** 옅은 안내 상자 (창 아래) */
export const HintBox = ({ children }: { children: ReactNode }) => <p className="notes ag-hint">{children}</p>
