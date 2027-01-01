import { useState, type ReactNode } from 'react'
import { Icon } from './icons'
import { t } from './i18n'
import { SideLabel, SideRow } from './parts/SideRow'
import { foldCount, MoreToggle } from './parts/WidgetGrid'
import { SideTabs } from './SectionToc'

/** 왼쪽 탭의 한 줄 */
export interface LibraryRow { key: string; label: string; n?: number; on: boolean; title?: string; ui: string; item?: string; icon?: ReactNode; go(): void }

/** 프로젝트를 처음에 몇 줄 보이나: 프로젝트 목차의 주제와 같다 */
const PROJECT_MAX = 5

const Row = ({ row, sub }: { row: LibraryRow; sub?: boolean }) => (
  <SideRow sub={sub} on={row.on} icon={row.icon} label={row.label} title={row.title} data-ui={row.ui} data-ui-item={row.item} onClick={row.go}>
    {row.n !== undefined && <span className="n">{row.n}</span>}
  </SideRow>
)

/**
 * 세 라이브러리(지식 · 논문 · 작업물)의 왼쪽 탭 (12/29 사용자 의견 「라이브러리에서 왼쪽 탭도 부분적으로 통일」).
 * 같은 것: 첫 화면 → 목록 → 분류 → 프로젝트의 차례와 이름, 수의 자리.
 * 다른 것: 목록 아래의 종류(kinds), 그 라이브러리에만 있는 화면(views), 맨 아래의 옮기기 전 자료(old)
 */
export function LibrarySide({ title, ui, home, list, kinds = [], views = [], subjects, projects = [], old }: {
  title: string; ui: string
  home: LibraryRow; list: LibraryRow
  kinds?: LibraryRow[]; views?: LibraryRow[]
  /** 분류 묶음: 이름과 나무 */
  subjects?: ReactNode
  projects?: LibraryRow[]
  old?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const fold = foldCount(projects.length, PROJECT_MAX, open)
  return (
    <div className="cn-side">
    <SideTabs label={title}>
      <div className="set-side" data-ui={ui}>
        <div className="side-quick" data-ui="빠른 이동">
          <Row row={home} />
          <Row row={{ icon: Icon.list, ...list }} />
          {kinds.length > 0 && <div className="tree-notes side-sub">{kinds.map((k) => <Row key={k.key} row={k} sub />)}</div>}
          {views.map((v) => <Row key={v.key} row={v} />)}
        </div>
        {subjects}
        {projects.length > 0 && <>
          {/* 다섯까지만 보이므로 모두 몇 개인지 이름 옆에 적는다 (2027-01-01 사용자가 되살림) */}
          <SideLabel n={projects.length}>{t('프로젝트', 'Projects')}</SideLabel>
          {/* 고른 프로젝트는 접힌 쪽이어도 보인다 */}
          {projects.filter((p, i) => i < fold.cap || p.on).map((p) => <Row key={p.key} row={p} />)}
          <MoreToggle more={fold.more} open={open} cut={fold.more > 0} noun={t('프로젝트', 'project')} ui="프로젝트 더 보기" onToggle={() => setOpen((v) => !v)} />
        </>}
        {old}
      </div>
    </SideTabs>
    </div>
  )
}
