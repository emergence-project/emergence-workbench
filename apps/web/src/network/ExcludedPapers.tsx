import { useState } from 'react'
import { t } from '../i18n'
import { TextButton } from '../parts/Button'

/** 제외한 논문 (12/27 사용자 승인 시안): 접어 두고, 펼치면 하나씩 복원한다. 새 논문과 참고 문헌 수록 논문이 같이 쓴다 */
export function ExcludedPapers({ papers, busy, onRestore }: { papers: { id: string; title: string }[]; busy: string | null; onRestore(id: string): void }) {
  const [open, setOpen] = useState(false)
  if (!papers.length) return null
  return (
    <div className="net-excluded" data-ui="제외한 논문">
      <TextButton sm className="muted" aria-expanded={open} onClick={() => setOpen(!open)}>{t(`제외한 논문 ${papers.length} ${open ? '▴' : '▾'}`, `Excluded papers ${papers.length} ${open ? '▴' : '▾'}`)}</TextButton>
      {open && <ul>{papers.map((p) => (
        <li key={p.id} data-ui-item={p.id}><span className="muted">{p.title}</span>
          <TextButton disabled={busy === p.id} data-ui="논문 복원" onClick={() => onRestore(p.id)}>{t('복원', 'Restore')}</TextButton></li>
      ))}</ul>}
    </div>
  )
}

/** 「제외」 단추의 설명 (두 목록이 같은 말을 쓴다) */
export const excludeTip = () => t('제외 — 이 연구자의 논문이 아니면 목록에서 제외합니다. 언제든 복원할 수 있습니다', 'Exclude it if it is not by this researcher. You can restore it any time')
