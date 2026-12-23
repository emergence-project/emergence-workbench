import { useState } from 'react'
import type { VerificationBlock } from '../../api/verification'
import { InfoSection } from '../../InfoSection'
import { t } from '../../i18n'
import { Button, TextButton } from '../../parts/Button'
import { StatusDot } from '../../parts/StatusDot'
import { Tag } from '../../parts/Tag'
import { href } from '../../router'
import { CheckDialog, CheckTrouble, needsUser, RunButton, useCheck, useCheckDo } from './CheckSettings'
import { useCodeRid } from './pick'

type Lean = NonNullable<VerificationBlock['lean']>
/** 단계의 이름과, 그 단계가 말해 주는 것 */
export const LEAN_STAGE: Record<Lean['stage'], { name: () => string; means: () => string }> = {
  proved: { name: () => t('증명됨', 'Proved'), means: () => t('아래 Lean 문장이 참입니다. 이 문장이 블록의 글과 같은 뜻인지는 따로 봐야 합니다.', 'The Lean statement below is true. Whether it means the same as the block is a separate question.') },
  conditional: { name: () => t('조건부', 'Conditional'), means: () => t('아직 증명하지 않은 가정 위에서만 참입니다.', 'True only under hypotheses that are not proved yet.') },
  statement: { name: () => t('문장만', 'Statement only'), means: () => t('Lean 문장만 있고 증명은 아직 없습니다.', 'Only the Lean statement exists; it has no proof yet.') },
  failed: { name: () => t('증명 못 함', 'Not proved'), means: () => t('증명을 시도했지만 끝내지 못했습니다.', 'A proof was tried but not finished.') },
  definition: { name: () => t('정의', 'Definition'), means: () => t('정의라서 증명할 것이 없습니다.', 'A definition has nothing to prove.') },
}

/** Lean 결과 한 건: 단계 · 문장 먼저, 이름과 파일은 아래 줄 */
export function LeanFacts({ rid, lean }: { rid: string; lean: Lean }) {
  const s = LEAN_STAGE[lean.stage]
  return <div className="vf-lean">
    <div><Tag data-ui="Lean 단계">{lean.stage === 'proved' && !lean.stale && <StatusDot s="solved" name={s.name()} />}{s.name()}</Tag>{lean.stale && <Tag data-ui="Lean 다시 확인"><StatusDot s="blocked" name={t('다시 확인', 'Recheck')} />{t('다시 확인', 'Recheck')}</Tag>}</div>
    <p className="muted">{lean.stale ? t('이 결과 뒤에 Lean 코드가 바뀌었습니다. 다시 검사하세요.', 'The Lean code changed after this result. Check again.') : s.means()}</p>
    {lean.assumes.length > 0 && <p>{t('가정: ', 'Assumes: ')}{lean.assumes.map((a) => <code key={a}>{a} </code>)}</p>}
    <pre className="vf-out" data-ui="Lean 문장">{lean.statement}</pre>
    <p><TextButton data-ui="Lean 코드 열기" href={href({ page: 'file', rid, path: lean.file })}>{lean.file}{lean.line ? `:${lean.line}` : ''}</TextButton></p>
  </div>
}

/** 세부정보의 「Lean 증명」: 이 블록의 이름표가 붙은 Lean 선언과 마지막 검사의 결과 */
export function LeanProof({ rid, b }: { rid: string; b: VerificationBlock }) {
  const code = useCodeRid(rid)
  return code ? <LeanAt rid={code} b={b} /> : null
}
/** rid = 검증 코드가 있는 프로젝트 */
function LeanAt({ rid, b }: { rid: string; b: VerificationBlock }) {
  const { data: s, error } = useCheck(rid), act = useCheckDo(rid), [open, setOpen] = useState(false)
  if (error) return <p className="error-text">{error.message}</p>
  // 검사 명령이 없는 프로젝트는 한 줄로 알리기만 한다: 수치 · 기호 계산만 쓸 수도 있다
  const ready = s?.config === 'ready'
  return <InfoSection label={t('Lean 증명', 'Lean proof')} ui="블록 Lean 증명">
    {b.lean ? <LeanFacts rid={rid} lean={b.lean} /> : <p className="muted">{ready && b.label ? t(`안 함. Lean 코드에 @[claim "${b.label}"]을 붙이고 검사하면 여기에 보입니다.`, `Not done. Put @[claim "${b.label}"] on the Lean declaration and check to see it here.`) : t('안 함', 'Not done')}</p>}
    {s && ready && <CheckTrouble s={s} />}
    <div className="vf-acts">
      {s && ready && s.approval === 'ok' && <RunButton s={s} busy={act.isPending} act={(what) => act.mutate({ what })} />}
      {s && (!ready || s.approval !== 'ok') && <Button sm data-ui="검사 설정 열기" onClick={() => setOpen(true)}>{needsUser(s) && <StatusDot s="blocked" name={t('다시 허락 필요', 'Needs approval again')} />}{t('검사 설정', 'Check settings')}</Button>}
      {s?.running && <span className="muted">{t('검사 중…', 'Checking…')}</span>}
    </div>
    {open && <CheckDialog rid={rid} onClose={() => setOpen(false)} />}
  </InfoSection>
}
