/** 홈의 프로젝트 줄과 카드 (HomePage.tsx에서 옮김, 12/23): 프로젝트 수정 창의 미리보기도 이 카드를 쓴다. 홈 전체를 부르지 않게 따로 둔다 */
import type { DragEvent, KeyboardEvent } from 'react'
import { api, type ChangesCount, type ProjectState, type RepoSync, type ResearchListItem } from './api'
import { Card, CardActions } from './parts/Card'
import { CardImage } from './CardImage'
import { cardTime, TagLine } from './parts/cardParts'
import { projectColor } from './format'
import { ProjectMain } from './ProjectRowMain'
import { ProjectIntroLine } from './ProjectIntro'
import { oneLineText } from './docPreviewText'
import { issueTip, kindName, PROJECT_STATE_LABEL, PROJECT_STATES, pullStuck } from './projectProfile'
import { ProjectStateDot } from './ProjectProfileFields'
import { go } from './router'
import { t } from './i18n'
import { Tag, TagButton } from './parts/Tag'
import { MoreMenu } from './parts/MoreMenu'

export interface ProjectRowData {
  r: ResearchListItem
  /** 카드의 한 줄: 짧은 설명, 없으면 설명 */
  question: string
  image?: string
  last?: number
  error?: string
  /** 확인 필요의 수 (왼쪽 띠의 수와 같음) */
  issues: number
  /** issues 가운데 판단할 맡긴 일 */
  tasks?: number
  /** issues 가운데 에이전트 고침 */
  edits?: number
  /** issues 가운데 에이전트가 물은 기록 */
  records?: number
  problems?: number
  /** issues 가운데 검토할 문서 (12/12) */
  reviews?: number
  sync: RepoSync | null
  /** 내가 변경사항 쪽을 마지막으로 연 뒤 바뀐 것 */
  changes?: ChangesCount | null
  /** 줄 · 카드의 ⋯에서 진행 상태를 골랐다 (12/28) */
  onState(state: ProjectState): void
  drag: { draggable: boolean; onDragStart(e: DragEvent): void; onDragEnd(): void }
  dropTarget: { onDragOver(e: DragEvent): void; onDrop(e: DragEvent): void }
  dragging: boolean
  over: boolean
}

const open = (r: ResearchListItem) => { if (r.available) go({ page: 'overview', rid: r.id }) }
const linkProps = (r: ResearchListItem) => ({
  role: 'link' as const, tabIndex: r.available ? 0 : -1,
  onClick: () => open(r),
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(r) },
})
const DRAG_TIP = t('끌어서 순서 바꾸기', 'Drag to reorder')

/** 목록의 한 줄: 머리 글자 네모(확인 필요의 수)와 이름 · "유형 · 설명" · 분야 · 받지 못함 · 최근 작업 · ⋯ (12/28 안 B) */
export function ProjectRow(p: ProjectRowData) {
  const { r } = p
  return (
    <div className={`hp-row${r.available ? '' : ' off'}${p.dragging ? ' dragging' : ''}${p.over ? ' over' : ''}`} data-ui="프로젝트 카드" data-ui-item={r.title} {...linkProps(r)} {...p.dropTarget}>
      <ProjectMain id={r.id} title={r.title} path={r.path} kind={kindName(r)} question={p.question} avTip={DRAG_TIP} drag={p.drag} badge={<IssueCount {...p} />}>
        {p.error && <span className="error-text">{p.error}</span>}
      </ProjectMain>
      <span className="hp-fields"><TagLine tags={r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))} /></span>
      <span className="hp-stuck"><PullStuck sync={p.sync} /></span>
      <span className="hp-time">{p.last ? cardTime(p.last) : ''}</span>
      <StateMenu r={r} onState={p.onState} />
    </div>
  )
}

/**
 * 프로젝트 카드 (10/5 시안 "프로젝트 카드"): 왼쪽 위에서 아래까지 프로젝트 색 영역 + 가운데 그림(없으면 색만, 머리 글자 없음).
 * 색 영역을 잡아 끌어 순서를 바꾼다. 확인 필요의 수 · 제목 · [유형] · ⋯, 한 줄 설명, 분야 한 줄, 바닥 줄 최근 시각 · 받지 못함.
 */
type ProjectCardProps = (ProjectRowData & { preview?: false }) | (
  Pick<ProjectRowData, 'r' | 'question' | 'image' | 'last' | 'error'> & { preview: true; pc?: string }
)

export function ProjectCard(p: ProjectCardProps) {
  const { r } = p
  const fields = r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))
  // 카드 틀 (12/1 「카드 통일」 가 여는 카드, 미리보기 왼쪽): 왼쪽 프로젝트 색 칸과 그림(끌어 순서 바꾸기) · 상단줄 [확인 필요 수] 이름 [유형] … ⋯ ·
  // 본문줄 한 줄 설명과 분야 태그 · 하단줄 최근 시각(또는 변경사항 수) · 진행 상태 · 받지 못함
  return (
    <Card link={r.available && !p.preview} pvLeft className={`pcard${r.available ? '' : ' off'}${p.preview ? ' preview' : ''}${!p.preview && p.dragging ? ' dragging' : ''}${!p.preview && p.over ? ' over' : ''}`} data-ui={p.preview ? '프로젝트 카드 미리보기' : '프로젝트 카드'} data-ui-item={r.title}
      style={{ ['--pc' as string]: (p.preview && p.pc) || projectColor(r.id) }} {...(p.preview ? {} : { ...linkProps(r), ...p.dropTarget })}
      preview={<span className="pcard-band" title={p.preview ? undefined : DRAG_TIP} {...(p.preview ? {} : p.drag)}>
        {p.image && <CardImage image={p.image} legacyUrl={api.imageUrl(r.id, p.image)} />}
      </span>}
      top={<>
        {!p.preview && <IssueCount {...p} />}
        <span className="kcard-title pcard-title" data-ui="프로젝트 이름" title={r.path.replace(/^\/Users\/[^/]+/, '~')}>{r.title}</span>
        <Tag line>{kindName(r)}</Tag>
        {!p.preview && <CardActions><StateMenu r={r} onState={p.onState} /></CardActions>}
      </>}
      bottom={<>
        {!p.preview && p.changes?.count
          ? <span data-ui="변경사항 수" title={t('내가 마지막으로 본 뒤 변경사항 (프로젝트 정보 › 변경사항)', 'Changed since you last looked (Project info › Changes)')}><b>{t(`변경사항 ${p.changes.count}`, `Changes ${p.changes.count}`)}</b>{p.changes.last && ` · ${cardTime(Date.parse(p.changes.last))}`}</span>
          : p.last ? <span className="kcard-when">{t(`최근 ${cardTime(p.last)}`, `Last ${cardTime(p.last)}`)}</span> : null}
        {r.state !== 'active' && <span className="kc-state"><ProjectStateDot state={r.state} /></span>}
        {!p.preview && pullStuck(p.sync) && <span><PullStuck sync={p.sync} /></span>}
      </>}>
      <span className="pcard-desc" data-ui="한 줄 설명" title={p.question && oneLineText(p.question)}>{p.question ? <ProjectIntroLine text={p.question} /> : ' '}</span>
      {fields.length > 0 && <TagLine tags={fields} />}
      {p.error && <span className="error-text">{p.error}</span>}
    </Card>
  )
}

/** 확인 필요: 왼쪽 띠와 같은 주황 수 (12/28, 그 전에는 「상태」 칸의 점) */
function IssueCount({ issues, tasks = 0, edits = 0, records = 0, problems = 0, reviews = 0 }: Pick<ProjectRowData, 'issues' | 'tasks' | 'edits' | 'records' | 'problems' | 'reviews'>) {
  if (issues <= 0) return null
  const inside = issueTip(tasks, edits, records, problems, reviews)
  const tip = t(`확인 필요 — ${inside}`, `Needs review: ${inside}`)
  return <span className="rail-count" data-ui="확인 필요 수" role="img" aria-label={tip} title={tip}>{issues}</span>
}

/**
 * 받지 못함 (12/28): 앱이 저절로 받을 수 있는 새 커밋은 보이지 않고, 저절로 받지 못할 때만 까닭과 함께 보인다.
 * 누르면 설정 › 저장소 (직접 받고 올리는 「동기화하기」가 있는 곳)
 */
function PullStuck({ sync }: { sync: RepoSync | null }) {
  const why = pullStuck(sync)
  if (!why) return null
  return <TagButton caution data-ui="받지 못함" title={t(`${why}\n누르면 설정 › 동기화가 열립니다`, `${why}\nClick to open Settings › Sync`)}
    onClick={(e) => { e.stopPropagation(); go({ page: 'repos' }) }} onKeyDown={(e) => e.stopPropagation()}>{t('받지 못함', 'Not pulled')}</TagButton>
}

/** 줄 · 카드의 ⋯: 진행 상태 바꾸기. 줄 전체가 링크라, 단추와 떠 있는 메뉴의 누름이 줄로 번지지 않게 막는다 */
function StateMenu({ r, onState }: { r: ResearchListItem; onState(state: ProjectState): void }) {
  return <span className="hp-more" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
    <MoreMenu small pop ui="프로젝트 메뉴" tip={t('프로젝트 메뉴', 'Project menu')} title={t('진행 상태', 'Status')}
      items={PROJECT_STATES.map((s) => ({ label: PROJECT_STATE_LABEL[s], checked: r.state === s, radio: { group: t('진행 상태', 'Status'), ui: '진행 상태 고르기' }, onClick: () => { if (s !== r.state) onState(s) } }))} />
  </span>
}
