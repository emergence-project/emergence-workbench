import type { ResearchListItem } from '../api'
import { countBadge, projectColor } from '../format'
import { t } from '../i18n'
import { go } from '../router'
import { PhoneLine } from './lines'

/** 프로젝트 한 줄: 색 띠 · 이름 · 내 차례의 수 (홈의 최근 프로젝트 · 둘러보기) */
export const ProjectLine = ({ ui, r, n }: { ui: string; r: ResearchListItem; n: number }) => (
  <PhoneLine ui={ui} item={r.id} color={projectColor(r.id, r.color)} title={r.title} onClick={() => go({ page: 'projects', project: r.id })}
    end={n ? <span {...countBadge(n)} aria-label={t(`내 차례 ${n}`, `${n} for you`)} /> : undefined} />
)
