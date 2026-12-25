/** 홈의 프로젝트 줄과 카드 (HomePage.tsx에서 옮김, 12/23): 프로젝트 수정 창의 미리보기도 이 카드를 쓴다. 홈 전체를 부르지 않게 따로 둔다 */
import type { DragEvent, KeyboardEvent, ReactNode } from 'react'
import { api, type ChangesCount, type RepoSync, type ResearchListItem } from './api'
import { Card, CardActions } from './parts/Card'
import { CardImage } from './CardImage'
import { cardTime, TagLine } from './parts/cardParts'
import { projectColor } from './format'
import { ProjectMain } from './ProjectRowMain'
import { ProjectIntroLine } from './ProjectIntro'
import { oneLineText } from './docPreviewText'
import { Icon } from './icons'
import { issueTip, PROJECT_KIND_LABEL, type AttentionMark } from './projectProfile'
import { ProjectStateDot } from './ProjectProfileFields'
import { go } from './router'
import { t, plural } from './i18n'
import { Tag } from './parts/Tag'
import { IconButton } from './parts/Button'

export interface ProjectRowData {
  r: ResearchListItem
  question: string
  image?: string
  last?: number
  error?: string
  mark: AttentionMark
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
  onUpdate(): void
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

/** 목록의 한 줄: 상태 기호 · 머리 글자 네모와 이름 · "성격 · 설명" · 분야 · 최근 작업 */
export function ProjectRow(p: ProjectRowData) {
  const { r } = p
  return (
    <div className={`hp-row${r.available ? '' : ' off'}${p.dragging ? ' dragging' : ''}${p.over ? ' over' : ''}`} data-ui="프로젝트 카드" data-ui-item={r.title} {...linkProps(r)} {...p.dropTarget}>
      <span className="hp-mark"><Attention {...p} /></span>
      <ProjectMain id={r.id} title={r.title} path={r.path} kind={r.kind} question={p.question} avTip={DRAG_TIP} drag={p.drag}>
        {p.error && <span className="error-text">{p.error}</span>}
      </ProjectMain>
      <span className="hp-fields"><TagLine tags={r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))} /></span>
      <span className="hp-time">{p.last ? cardTime(p.last) : ''}</span>
    </div>
  )
}

/**
 * 프로젝트 카드 (10/5 시안 "프로젝트 카드"): 왼쪽 위에서 아래까지 프로젝트 색 영역 + 가운데 그림(없으면 색만, 머리 글자 없음).
 * 색 영역을 잡아 끌어 순서를 바꾼다. 제목 · 한 줄 설명 · [성격] 네모 이름표 + 분야 한 줄 · 바닥 줄 최근 시각 · 상태 기호.
 */
type ProjectCardProps = (ProjectRowData & { preview?: false }) | (
  Pick<ProjectRowData, 'r' | 'question' | 'image' | 'last' | 'error'>
  & Partial<Pick<ProjectRowData, 'mark' | 'issues' | 'tasks' | 'edits' | 'records' | 'problems' | 'reviews' | 'sync'>>
  & { preview: true; pc?: string }
)

export function ProjectCard(p: ProjectCardProps) {
  const { r } = p
  const fields = r.fields.map((f) => ({ key: f, label: f, cls: 'tag label' }))
  const mark = <Attention mark={p.mark ?? null} issues={p.issues ?? 0} tasks={p.tasks ?? 0} edits={p.edits ?? 0} records={p.records ?? 0} problems={p.problems ?? 0} reviews={p.reviews ?? 0} sync={p.sync ?? null} onUpdate={p.preview ? undefined : p.onUpdate} />
  // 카드 틀 (12/1 「카드 통일」 가 여는 카드, 미리보기 왼쪽): 왼쪽 프로젝트 색 칸과 그림(끌어 순서 바꾸기) · 상단줄 [확인 필요 점] 이름 [성격] … [업데이트] ·
  // 본문줄 한 줄 설명과 분야 태그 · 하단줄 최근 시각(또는 변경사항 수) · 진행 상태
  return (
    <Card link={r.available && !p.preview} pvLeft className={`pcard${r.available ? '' : ' off'}${p.preview ? ' preview' : ''}${!p.preview && p.dragging ? ' dragging' : ''}${!p.preview && p.over ? ' over' : ''}`} data-ui={p.preview ? '프로젝트 카드 미리보기' : '프로젝트 카드'} data-ui-item={r.title}
      style={{ ['--pc' as string]: (p.preview && p.pc) || projectColor(r.id) }} {...(p.preview ? {} : { ...linkProps(r), ...p.dropTarget })}
      preview={<span className="pcard-band" title={p.preview ? undefined : DRAG_TIP} {...(p.preview ? {} : p.drag)}>
        {p.image && <CardImage image={p.image} legacyUrl={api.imageUrl(r.id, p.image)} />}
      </span>}
      top={<>
        {p.mark === 'check' && mark}
        <span className="kcard-title pcard-title" data-ui="프로젝트 이름" title={r.path.replace(/^\/Users\/[^/]+/, '~')}>{r.title}</span>
        <Tag line>{PROJECT_KIND_LABEL[r.kind]}</Tag>
        {p.mark && p.mark !== 'check' && <CardActions>{mark}</CardActions>}
      </>}
      bottom={<>
        {!p.preview && p.changes?.count
          ? <span data-ui="변경사항 수" title={t('내가 마지막으로 본 뒤 변경사항 (프로젝트 정보 › 변경사항)', 'Changed since you last looked (Project info › Changes)')}><b>{t(`변경사항 ${p.changes.count}`, `Changes ${p.changes.count}`)}</b>{p.changes.last && ` · ${cardTime(Date.parse(p.changes.last))}`}</span>
          : p.last ? <span className="kcard-when">{t(`최근 ${cardTime(p.last)}`, `Last ${cardTime(p.last)}`)}</span> : null}
        {r.state !== 'active' && <span className="kc-state"><ProjectStateDot state={r.state} /></span>}
      </>}>
      <span className="pcard-desc" data-ui="한 줄 설명" title={p.question && oneLineText(p.question)}>{p.question ? <ProjectIntroLine text={p.question} /> : ' '}</span>
      {fields.length > 0 && <TagLine tags={fields} />}
      {p.error && <span className="error-text">{p.error}</span>}
    </Card>
  )
}

/** 상태 기호 하나. 업데이트 필요이고 앱에서 받을 수 있으면(빨리 감기만) 누르면 받는다 */
function Attention({ mark, issues, tasks = 0, edits = 0, records = 0, problems = 0, reviews = 0, sync, onUpdate }: Pick<ProjectRowData, 'mark' | 'issues' | 'tasks' | 'edits' | 'records' | 'problems' | 'reviews' | 'sync'> & { onUpdate?(): void }) {
  if (!mark) return null
  const tip0 = issueTip(tasks, edits, records, problems, reviews)
  const checkTip = t(`확인 필요 — ${tip0}`, `Needs review: ${tip0}`)
  const updateReason = sync?.ahead ? t(' · 이 컴퓨터에 커밋이나 변경이 있어 터미널에서 git pull', ' · this computer has commits or changes, so run git pull in a terminal')
    : sync?.conflictCount ? t(` · 이 컴퓨터의 변경과 겹치는 파일: ${sync.conflicts.join(', ')}${sync.conflictCount > sync.conflicts.length ? ` 외 ${sync.conflictCount - sync.conflicts.length}개` : ''} (터미널에서 합치기)`, ` · Files overlapping with changes on this computer: ${sync.conflicts.join(', ')}${sync.conflictCount > sync.conflicts.length ? ` and ${sync.conflictCount - sync.conflicts.length} more` : ''} (merge in a terminal)`)
      : sync?.canUpdate && onUpdate ? t(' (누르면 받습니다)', ' (click to pull)') : ''
  const updateTip = sync?.defaultBranch
    ? t(`업데이트 필요 — 이 폴더가 ${sync.defaultBranch}가 아닌 ${sync.branch} 브랜치에 있어 자동으로 받기와 기록 올리기를 멈췄습니다 (터미널에서 git switch ${sync.defaultBranch})`, `Needs update: this folder is on the ${sync.branch} branch, not ${sync.defaultBranch}, so automatic pulls and record pushes are paused (run git switch ${sync.defaultBranch} in a terminal)`)
    : sync ? t(`업데이트 필요 — GitHub에 새 커밋 ${sync.behind}개${updateReason}`, `Needs update: ${plural(sync.behind, 'new commit')} on GitHub${updateReason}`) : ''
  if (mark === 'check') return <span className="turn-dot" role="img" aria-label={checkTip} title={checkTip} />
  const tip = mark === 'both' ? `${checkTip}\n${updateTip}` : updateTip
  const icon: ReactNode = <>{Icon.sync}{mark === 'both' && <span className="turn-dot am-badge" aria-hidden />}</>
  return sync?.canUpdate && !sync.defaultBranch && onUpdate
    ? <IconButton sm className="am-sync" aria-label={tip} title={tip} onClick={(e) => { e.stopPropagation(); onUpdate() }} onKeyDown={(e) => e.stopPropagation()}>{icon}</IconButton>
    : <span className="am-sync" role="img" aria-label={tip} title={tip}>{icon}</span>
}
