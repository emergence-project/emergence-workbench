import type { ReactNode } from 'react'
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

/** unit = 그 명세의 단위 (「PR 1」). 이름 뒤에 붙는다 */
export function SpecLink({ path, unit, onPick, className, sm = true }: { path: string; unit?: string; onPick?(): void; className?: string; sm?: boolean }) {
  return <TextButton sm={sm} muted className={className} data-ui="맡은 명세" title={t(`맡은 명세: ${path}`, `Its spec: ${path}`)} onClick={(e) => { e.stopPropagation(); go(specRoute(path)); onPick?.() }}><LinkWords name={unit ? `${specName(path)} · ${unit}` : specName(path)} /></TextButton>
}
const LinkWords = ({ name }: { name: string }) => <><span className="ac-link-name">{name}</span> ›</>

/**
 * 대화 줄의 글 두 줄 (12/29 사용자 결정): 제목과 오른쪽 끝의 시각, 그 아래 한 줄 설명(children)과 오른쪽 끝의 고친 줄 수 · 링크.
 * 줄이 버튼이라 링크(맡은 명세 · PR)를 안에 넣지 못한다. 그래서 같은 글을 보이지 않게 한 번 더 두어 링크의 폭만큼 자리를 비운다
 * (12/27 피드백: 이름이 긴 명세가 글과 겹쳤다)
 */
export function LineBody({ title, hideTitle = false, time, delta, link, children }: { title: string; hideTitle?: boolean; time: string; delta?: ReactNode; link: string | null; children: ReactNode }) {
  return <span className="ac-line-body">
    <span className="ac-line-top"><span className={`label${hideTitle ? ' hide' : ''}`}>{title}</span><span className="ac-line-time">{time}</span></span>
    <span className="ac-line-meta"><span className="ac-line-words">{children}</span>{delta}{link && <span className="ac-line-room" aria-hidden><LinkWords name={link} /></span>}</span>
  </span>
}

/** 맡은 명세, 없으면 연 PR. 둘 다 없으면 아무것도 */
export function WorkLink({ c, className }: { c: { spec?: string; pr?: { number: number; url: string } }; className?: string }) {
  if (c.spec) return <SpecLink path={c.spec} className={className} />
  return c.pr ? <TextButton sm muted className={className} data-ui="대화 PR" href={c.pr.url} target="_blank" rel="noreferrer"><LinkWords name={`PR #${c.pr.number}`} /></TextButton> : null
}
export const workName = (c: { spec?: string; pr?: { number: number } }) => (c.spec ? specName(c.spec) : c.pr ? `PR #${c.pr.number}` : null)
