import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { Icon } from './icons'

/**
 * 글 속 앱 안 링크 앞의 작은 기호 (12/2 피드백 19:13 "링크는 색이나 작은 아이콘을 두자. `…`이 코드와 헷갈려").
 * 기호는 갈 화면의 것(작업 화면 탭의 기호와 같게): 피드백 · 에이전트 대화 · 저장소 파일 · 원고 · 개념노트 · 문헌노트 · 지시 · 기록 · 흐름 · 그 밖의 앱 화면(→).
 */
export type LinkMarkKind = 'feedback' | 'agent' | 'file' | 'manuscript' | 'concept' | 'paper' | 'task' | 'records' | 'flow' | 'study' | 'screen'
  /** 공부에서 다듬는 노트 (명세 175) */
  | 'draft'

const MARK: Record<LinkMarkKind, ReactElement> = {
  feedback: Icon.feedback, agent: Icon.spark, file: Icon.pdf, manuscript: Icon.manuscript, concept: Icon.concept, paper: Icon.paper,
  task: Icon.task, records: Icon.comment, flow: Icon.branch, study: Icon.study, screen: Icon.goto, draft: Icon.pencil,
}

/**
 * 앱 안 링크의 색 가족 (12/22 사용자 결정 시안 가′ 「비슷한 기능은 비슷한 색」): 가족마다 한 색의 칩.
 * talk 소통(대화 · 피드백) 보라 · research 연구 글(원고 · 노트 · 파일) 초록 · work 일(지시 · 기록 · 흐름) 호박 · plain 그 밖의 앱 화면 무채색.
 * 앱 밖(웹 · PR)은 칩이 아니라 파랑 밑줄 + ↗ (`.ext-link`)
 */
export type LinkFamily = 'talk' | 'research' | 'work' | 'plain'
const FAMILY: Record<LinkMarkKind, LinkFamily> = {
  agent: 'talk', feedback: 'talk', file: 'research', manuscript: 'research', concept: 'research', paper: 'research', study: 'research',
  task: 'work', records: 'work', flow: 'work', screen: 'plain', draft: 'plain',
}
export const linkFamily = (kind: LinkMarkKind): LinkFamily => FAMILY[kind]
/** 앱 안 링크 칩의 class (styles/parts/link-chip.css) */
export const linkChipClass = (kind: LinkMarkKind): string => `link-chip lc-${FAMILY[kind]}`

/** 기호 뒤의 단어 잇기(U+2060)로 기호만 앞 줄 끝에 남지 않게 */
export function LinkMark({ kind }: { kind: LinkMarkKind }) {
  return <><span className="ico link-mark" aria-hidden>{MARK[kind]}</span>{'⁠'}</>
}

/** 기호의 svg를 글로 (기호는 svg · path처럼 겹친 태그뿐이다) */
export const svgHtml = (n: ReactNode): string => Array.isArray(n) ? n.map(svgHtml).join('')
  : isValidElement<{ children?: ReactNode }>(n) ? `<${String(n.type)}${Object.entries(n.props).filter(([k]) => k !== 'children').map(([k, v]) => ` ${k === 'strokeWidth' ? 'stroke-width' : k}="${String(v)}"`).join('')}>${svgHtml(n.props.children)}</${String(n.type)}>` : ''
/** 같은 기호를 HTML 글로 그리는 곳(노트 본문)에 */
export const linkMarkHtml = (kind: LinkMarkKind): string => `<span class="ico link-mark" aria-hidden="true">${svgHtml(MARK[kind])}</span>\u2060`

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/**
 * 노트 글의 [[개념노트]] 칩 (12/27): 읽기 화면(.ob-link)과 바로 보기(.cm-wikilink)가 같이 쓴다.
 * 보이는 글을 원문과 글자 그대로 견주어 기록 · 제안을 붙이므로(recordAnchors.ts) 단어 잇기(U+2060)를 넣지 않는다.
 * 대신 기호와 첫 글자(수식 자리표시면 그 전체)를 한 줄로 묶는다
 */
export function conceptLinkHtml(name: string, attrs: string): string {
  const head = /^(?:\u0001\d+\u0001|[^])/u.exec(name)?.[0] ?? ''
  const icon = `<span class="ico link-mark" aria-hidden="true">${svgHtml(MARK.concept)}</span>`
  return `<span ${attrs}><span class="link-head">${icon}${esc(head)}</span>${esc(name.slice(head.length))}</span>`
}
