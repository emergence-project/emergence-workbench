import type { ReactElement } from 'react'
import { Icon } from './icons'

/**
 * 글 속 앱 안 링크 앞의 작은 기호 (12/2 피드백 19:13 "링크는 색이나 작은 아이콘을 두자. `…`이 코드와 헷갈려").
 * 링크는 무채색이라(디자인 문서 1절) 색 대신 갈 곳의 기호로 코드 글씨와 가른다:
 * 피드백 · 에이전트 대화 · 저장소 파일 · 그 밖의 앱 화면(→).
 */
export type LinkMarkKind = 'feedback' | 'agent' | 'file' | 'screen'

const MARK: Record<LinkMarkKind, ReactElement> = { feedback: Icon.feedback, agent: Icon.spark, file: Icon.pdf, screen: Icon.goto }

/** 기호 뒤의 단어 잇기(U+2060)로 기호만 앞 줄 끝에 남지 않게 */
export function LinkMark({ kind }: { kind: LinkMarkKind }) {
  return <><span className="ico link-mark" aria-hidden>{MARK[kind]}</span>{'\u2060'}</>
}
