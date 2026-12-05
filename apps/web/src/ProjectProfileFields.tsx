import { useMemo } from 'react'
import type { ProjectColor, ProjectKind, ProjectState, ResearchListItem } from './api'
import { FieldTags } from './FieldTags'
import { PROJECT_KIND_LABEL, PROJECT_KINDS, PROJECT_STATE_DOT, PROJECT_STATE_LABEL, PROJECT_STATES } from './projectProfile'
import { t } from './i18n'
import { Segmented } from './parts/Segmented'

export interface ProfilePatch { kind?: ProjectKind; fields?: string[]; state?: ProjectState; rail?: boolean; color?: ProjectColor | null }

/** 진행 상태 색 점 + 이름 (노트 상태와 같은 색, 이름은 진행 · 멈춤 · 완료) */
export function ProjectStateDot({ state, label }: { state: ProjectState; label?: boolean }) {
  const name = PROJECT_STATE_LABEL[state]
  return <>
    <span className={`g ${PROJECT_STATE_DOT[state]}`} role="img" aria-label={name} title={name} />
    {label && <span className="g-name">{name}</span>}
  </>
}

/** 다른 프로젝트가 많이 쓴 분야 (분야 더하기 칸의 첫 제안) */
export function usedFields(all: Pick<ResearchListItem, 'fields'>[]): Map<string, number> {
  const used = new Map<string, number>()
  for (const r of all) for (const f of r.fields) used.set(f.toLowerCase(), (used.get(f.toLowerCase()) ?? 0) + 1)
  return used
}

/** 10/10 12:59: 레일은 진행 중인 프로젝트만. 멈춤 · 완료도 레일에 두려면 켠다 (프로젝트 고치기 창 맨 아랫줄) */
export function ProjectRailCheck({ state, rail, onChange }: { state: ProjectState; rail?: boolean; onChange(patch: ProfilePatch): void }) {
  return (
    <label className="check pp-rail" data-ui="레일에 보이기">
      <input type="checkbox" checked={state === 'active' || !!rail} disabled={state === 'active'} onChange={(e) => onChange({ rail: e.target.checked })} />
      {state === 'active' ? t('진행 중이라 레일에 보입니다', 'Shown in the rail while in progress') : t('레일에 보이기', 'Show in the rail')}
      {/* 10/11 12:37: 꺼도 지금 연 프로젝트는 위치 표시로 레일에 남는다 (projectProfile.ts railProjects). 버그로 보이지 않게 알린다 */}
      {state !== 'active' && !rail && <span className="muted pp-rail-note">{t('· 열어 둔 동안은 보입니다', '· shown while open')}</span>}
    </label>
  )
}

/**
 * 성격(연구 · 업무 하나) · 분야(개념노트 분류에서 고르는 이름표 여러 개) · 진행 상태(진행 · 멈춤 · 완료) 고르기.
 * 프로젝트 고치기 창과 등록 창이 함께 쓴다. 바꾼 것만 onChange로 알린다.
 */
export function ProjectProfileFields({ kind, fields, state, all, onChange }: {
  kind: ProjectKind
  fields: string[]
  /** 없으면 진행 상태 줄을 두지 않는다 (등록 창) */
  state?: ProjectState
  /** 모든 프로젝트 (분야 제안) */
  all: Pick<ResearchListItem, 'fields'>[]
  onChange(patch: ProfilePatch, message: string): void
}) {
  const used = useMemo(() => usedFields(all), [all])
  return (
    <dl className="pp-fields" data-ui="프로젝트 성격과 분야">
      <dt>{t('성격', 'Kind')}</dt>
      <dd>
        <Segmented role="radiogroup" aria-label={t('프로젝트 성격', 'Project kind')} data-ui="성격 고르기">
          {PROJECT_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''}
              onClick={() => kind !== k && onChange({ kind: k }, t(`성격: ${PROJECT_KIND_LABEL[k]}`, `Kind: ${PROJECT_KIND_LABEL[k]}`))}>{PROJECT_KIND_LABEL[k]}</button>
          ))}
        </Segmented>
      </dd>
      <dt>{t('분야', 'Field')}</dt>
      <dd><FieldTags tags={fields} used={used} tagClassName="tag label" onChange={(next, message) => onChange({ fields: next }, message)} /></dd>
      {state && <>
        <dt>{t('진행 상태', 'Status')}</dt>
        <dd>
          <Segmented role="radiogroup" aria-label={t('진행 상태', 'Status')} data-ui="진행 상태 고르기">
            {PROJECT_STATES.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={state === s} className={state === s ? 'on' : ''}
                onClick={() => state !== s && onChange({ state: s }, t(`진행 상태: ${PROJECT_STATE_LABEL[s]}`, `Status: ${PROJECT_STATE_LABEL[s]}`))}><ProjectStateDot state={s} label /></button>
            ))}
          </Segmented>
        </dd>
      </>}
    </dl>
  )
}
