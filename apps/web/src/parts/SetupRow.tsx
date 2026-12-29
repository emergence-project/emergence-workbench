import type { ReactNode } from 'react'
import { t } from '../i18n'

const Dot = ({ ok, optional }: { ok: boolean; optional?: boolean }) =>
  <span className={`g ${ok ? 'solved' : optional ? 'stopped' : 'blocked'}`} role="img" aria-label={ok ? t('됨', 'Done') : optional ? t('선택', 'Optional') : t('할 차례', 'To do')} title={ok ? t('됨', 'Done') : optional ? t('선택: 쓰고 싶을 때만', 'Optional: only if you want it') : t('할 차례', 'To do')} />

/** 설정의 줄 카드 한 줄: 상태 점 · 이름(옆에 옅은 값) · 설명 · 오른쪽 단추 */
export function SetupRow({ ok, optional, name, sub, children, action, ui }: { ok: boolean; optional?: boolean; name: string; sub?: ReactNode; children: ReactNode; action?: ReactNode; ui: string }) {
  return (
    <div className="setup-row" data-ui={ui}>
      <Dot ok={ok} optional={optional && !ok} />
      <div className="setup-main">
        <div className="set-name">{name}{sub && <small className="setup-sub">{sub}</small>}</div>
        <div className="setup-desc">{children}</div>
      </div>
      {action && <div className="setup-act">{action}</div>}
    </div>
  )
}

/** 옅은 안내 상자 (창 아래) */
export const HintBox = ({ children }: { children: ReactNode }) => <p className="notes ag-hint">{children}</p>
