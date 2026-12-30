import type { ProjectColor, ProjectKind, ProjectState, ResearchListItem } from './api'
import type { ProjectChatStart } from '@rw/core/contract/research'
import { KindPick } from './KindPick'
import { ProjectFields } from './ProjectFields'
import { PROJECT_STATE_DOT, PROJECT_STATE_LABEL, PROJECT_STATES } from './projectProfile'
import { t } from './i18n'
import { Segmented } from './parts/Segmented'

/** kindName: 사용자가 더한 유형의 이름, null이면 처음 둘(kind). chat: 새 대화의 시작 값, null이면 앱의 값 */
export interface ProfilePatch { kind?: ProjectKind; kindName?: string | null; chat?: ProjectChatStart | null; fields?: string[]; state?: ProjectState; rail?: boolean; color?: ProjectColor | null }

/** 진행 상태 색 점 + 이름 (노트 상태와 같은 색, 이름은 진행 · 멈춤 · 완료) */
export function ProjectStateDot({ state, label }: { state: ProjectState; label?: boolean }) {
  const name = PROJECT_STATE_LABEL[state]
  return <>
    <span className={`g ${PROJECT_STATE_DOT[state]}`} role="img" aria-label={name} title={name} />
    {label && <span className="g-name">{name}</span>}
  </>
}

/** 10/10 12:59: 레일은 진행 중인 프로젝트만. 멈춤 · 완료도 레일에 두려면 켠다 (프로젝트 고치기 창 맨 아랫줄) */
export function ProjectRailCheck({ state, rail, onChange }: { state: ProjectState; rail?: boolean; onChange(patch: { rail: boolean }): void }) {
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
 * 유형(하나) · 분야(이름표 여러 개) · 진행 상태(진행 · 멈춤 · 완료) 고르기: 프로젝트 고치기 창. 유형과 분야는 새 프로젝트 창과 같은 부품이다. 바꾼 것만 onChange로 알린다.
 */
export function ProjectProfileFields({ kind, kindName, fields, state, all, onKind, onChange }: {
  /** 유형의 id와 보이는 이름 */
  kind: string
  kindName: string
  fields: string[]
  state: ProjectState
  /** 모든 프로젝트 (분야 제안) */
  all: Pick<ResearchListItem, 'fields'>[]
  onKind(id: string): void
  onChange(patch: { fields?: string[]; state?: ProjectState }): void
}) {
  return (
    <dl className="pp-fields" data-ui="프로젝트 성격과 분야">
      <dt>{t('유형', 'Type')}</dt>
      <dd>
        <KindPick value={kind} name={kindName} onChange={onKind} />
      </dd>
      <dt>{t('분야', 'Field')}</dt>
      <dd><ProjectFields fields={fields} all={all} onChange={(next) => onChange({ fields: next })} /></dd>
        <dt>{t('진행 상태', 'Status')}</dt>
        <dd>
          <Segmented role="radiogroup" aria-label={t('진행 상태', 'Status')} data-ui="진행 상태 고르기">
            {PROJECT_STATES.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={state === s} className={state === s ? 'on' : ''}
                onClick={() => state !== s && onChange({ state: s })}><ProjectStateDot state={s} label /></button>
            ))}
          </Segmented>
        </dd>
    </dl>
  )
}
