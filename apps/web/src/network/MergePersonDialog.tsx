import { personId, sameReason } from '@rw/core'
import { useState } from 'react'
import { networkApi, type PersonView } from '../api'
import { t } from '../i18n'
import { forgetKept } from '../keptEdit'
import { Button } from '../parts/Button'
import { Dialog } from '../parts/Dialog'
import { byStarThenName } from './people'

const REASON = {
  email: () => t('이메일 일치', 'Same email'),
  s2: () => t('Semantic Scholar 저자 일치', 'Same Semantic Scholar author'),
  name: () => t('성 · 이니셜 일치', 'Same surname and initial'),
}
const RANK = { email: 0, s2: 1, name: 2 }

/** 합칠 후보: 같은 사람일 근거가 있는 사람 먼저, 나머지는 사람 목록의 차례로 */
export function mergeCandidates(person: PersonView, people: PersonView[], query = ''): { p: PersonView; why: keyof typeof REASON | null }[] {
  const q = query.trim().toLowerCase()
  return people.filter((p) => p.id !== person.id && (!q || [p.name, ...p.aliases, ...p.affiliations].some((s) => s.toLowerCase().includes(q))))
    .map((p) => ({ p, why: sameReason(person, p) }))
    .sort((a, b) => (a.why ? RANK[a.why] : 3) - (b.why ? RANK[b.why] : 3) || byStarThenName(a.p, b.p))
}

/**
 * 프로필 합치기 (12/27 피드백, 사용자 승인 시안): 같은 연구자가 둘로 나뉜 프로필을 하나로.
 * 한글 이름과 영문 이름처럼 앱이 알 수 없는 것은 찾아서 고른다. 합친 뒤에는 나누지 못하므로 창에 그렇게 적는다.
 */
export function MergePersonDialog({ person, people, onClose, onMerged }: { person: PersonView; people: PersonView[]; onClose(): void; onMerged(id: string): void }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(() => { const [first] = mergeCandidates(person, people); return first?.why ? first.p.id : '' })
  const [name, setName] = useState(person.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = mergeCandidates(person, people, query)
  const other = people.find((p) => p.id === picked)
  // 고른 프로필은 찾는 말에 맞지 않아도 남아 있다: 무엇과 합치는지 늘 보이게
  if (other && !rows.some((r) => r.p.id === other.id)) rows.unshift({ p: other, why: sameReason(person, other) })
  const pick = (id: string) => { setPicked(id); setName(person.name); setError('') }
  const merge = async () => {
    if (!other) return
    setBusy(true); setError('')
    try {
      await networkApi.mergePerson(person.id, { other: other.id, name })
      // 합치기 전 값을 담은 고치던 칸이 남아 있으면 다음 저장이 합친 것을 되돌린다
      forgetKept(`person:${person.id}`); forgetKept(`person:${other.id}`)
      onMerged(personId(name))
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e)
      setError(t(`합치지 못했습니다 — ${why}`, `Could not merge: ${why}`)); setBusy(false)
    }
  }
  return (
    <Dialog title={t('프로필 합치기', 'Merge profiles')} ui="프로필 합치기" onClose={() => { if (!busy) onClose() }} footer={<>
      <Button disabled={busy} onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !other} onClick={() => void merge()}>{t('합치기', 'Merge')}</Button>
    </>}>
      <p className="muted ask-hint">{t('같은 연구자의 프로필을 하나로 합칩니다.', 'Merges two profiles of the same researcher into one.')}</p>
      <div className="field">
        <span>{t('중복 프로필', 'Duplicate profile')}</span>
        <input value={query} data-ui="중복 프로필 검색" placeholder={t('이름 또는 기관 검색', 'Search by name or institution')} aria-label={t('중복 프로필 검색', 'Search duplicate profiles')} onChange={(e) => setQuery(e.target.value)} />
        <div className="s2-list net-merge-list" role="radiogroup" aria-label={t('중복 프로필', 'Duplicate profile')}>
          {rows.length === 0 && <span className="muted">{t('검색 결과가 없습니다', 'No results')}</span>}
          {rows.map(({ p, why }) => <Choice key={p.id} group="other" name={p.name} meta={why ? REASON[why]() : p.orgs[0]} on={p.id === picked} onPick={() => pick(p.id)} />)}
        </div>
      </div>
      {other && <div className="field">
        <span>{t('대표 이름', 'Main name')}</span>
        <div className="s2-list" role="radiogroup" aria-label={t('대표 이름', 'Main name')}>
          {[person.name, other.name].map((n) => <Choice key={n} group="name" name={n} on={n === name} onPick={() => setName(n)} />)}
        </div>
      </div>}
      <p className="muted ask-hint">{t('두 프로필의 논문 · 소속 · 이메일 · 연구 분야를 모두 유지합니다. 대표가 아닌 이름은 「다른 이름」에 보관합니다. 합친 뒤에는 취소할 수 없습니다.', 'Keeps the papers, affiliations, emails and fields of both profiles. The name you do not pick is kept under Other names. This cannot be undone.')}</p>
      {error && <p className="error-text" role="alert">{error}</p>}
    </Dialog>
  )
}

function Choice({ group, name, meta, on, onPick }: { group: string; name: string; meta?: string; on: boolean; onPick(): void }) {
  return (
    <label className={`s2-cand${on ? ' on' : ''}`}>
      <input type="radio" name={`merge-${group}`} checked={on} onChange={onPick} />
      <span><b>{name}</b>{meta && <span className="muted"> · {meta}</span>}</span>
    </label>
  )
}
