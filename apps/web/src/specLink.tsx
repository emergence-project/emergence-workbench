import { TextButton } from './parts/Button'
import { t } from './i18n'
import { go, type Route } from './router'

/** 대화가 맡은 명세로 가는 링크 (명세 133 「대화와 잇기」): 대화 목록의 줄 · 대화 제목 옆 · 작업 현황 · 이 대화. 누르면 앱 문서에서 그 명세가 열린다 */
export const specRoute = (path: string): Route => ({ page: 'docs', view: 'doc', id: path })
const file = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '')
/** 명세의 이름: 번호. 번호가 없는 글은 파일 이름 */
export const specName = (path: string) => { const n = /^(\d+)-/.exec(file(path))?.[1]; return n ? t(`명세 ${n}`, `Spec ${n}`) : file(path) }
/** 앱 문서에서 여는 글만 링크로: 명세와, 물음에 답해 대화를 연 목표 글 (작업 설명의 명세 칸은 다른 저장소의 글이나 옛 글일 수 있다) */
export const isSpecPath = (path: string) => /^\.agents\/(?:specs|goals)\/[^\s]+\.md$/.test(path)

export function SpecLink({ path, onPick, className, sm = true }: { path: string; onPick?(): void; className?: string; sm?: boolean }) {
  return <TextButton sm={sm} muted className={className} data-ui="맡은 명세" title={t(`맡은 명세: ${path}`, `Its spec: ${path}`)} onClick={(e) => { e.stopPropagation(); go(specRoute(path)); onPick?.() }}>{specName(path)} ›</TextButton>
}

/** 맡은 명세, 없으면 연 PR. 둘 다 없으면 아무것도 */
export function WorkLink({ c, className }: { c: { spec?: string; pr?: { number: number; url: string } }; className?: string }) {
  if (c.spec) return <SpecLink path={c.spec} className={className} />
  return c.pr ? <TextButton sm muted className={className} data-ui="대화 PR" href={c.pr.url} target="_blank" rel="noreferrer">PR #{c.pr.number} ›</TextButton> : null
}
export const workName = (c: { spec?: string; pr?: { number: number } }) => (c.spec ? specName(c.spec) : c.pr ? `PR #${c.pr.number}` : null)
