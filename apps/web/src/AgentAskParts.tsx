// 답할 카드의 새 틀 (12/15 사용자 결정, 시안 「대화 카드 모음」 https://claude.ai/artifact/LHqHTBpqnZXktxSnHJjPg5)
// 허락 · 계획 · 시안 · 질문 · 피드백 · 프로젝트 카드가 같은 머리줄 · 이유 줄 · 내용 상자를 쓴다. 단추 줄은 AgentAskFrame.tsx의 Choices
import type { ReactNode } from 'react'
import { t } from './i18n'
import { FileIcon, FolderIcon } from './fileIcons'
import { CardActions, CardTurn } from './parts/Card'
import { Icon } from './icons'
import { Tag } from './parts/Tag'

/**
 * 카드의 세 갈래 (12/15 사용자 분류):
 * 허락 = 허락하면 에이전트가 한다 · 질문 = 답이 에이전트에게 정보로 간다 · 제안 = 누르면 앱의 도구가 만든다(에이전트는 결과만 안다)
 */
export type AskKind = 'permit' | 'question' | 'offer'
export const ASK_KIND_NAME: Record<AskKind, () => string> = {
  permit: () => t('허락', 'Approval'),
  question: () => t('질문', 'Question'),
  offer: () => t('제안', 'Proposal'),
}

/** 머리줄: 차례 점 · 갈래 태그 · 묻는 말 · (오른쪽) 도구나 출처 · 넘기기 */
export function AskHead({ kind, q, src, mono, pager }: { kind: AskKind; q: string; src?: ReactNode; /** src가 도구 이름(Bash …)이면 */ mono?: boolean; pager?: ReactNode }) {
  return <>
    <CardTurn />
    <Tag label className="ac-kind" data-ui="카드 갈래">{ASK_KIND_NAME[kind]()}</Tag>
    <span className="kcard-label"><span className="kcard-name ac-q-title">{q}</span></span>
    {(src || pager) && <CardActions>{src && <span className={`kcard-m ac-src${mono ? ' mono' : ''}`}>{src}</span>}{pager}</CardActions>}
  </>
}

/** 이유 줄: 왜 묻는지 한 줄 (옅게) */
export function AskWhy({ children }: { children: ReactNode }) {
  return <div className="muted ac-why" data-ui="카드 이유">{children}</div>
}

/** 내용 상자: 무엇이 생기거나 바뀌는지를 앱에서 보이는 모양 그대로. label은 상자 위 작은 이름 */
export function AskBox({ label, children, ui }: { label?: ReactNode; children: ReactNode; ui?: string }) {
  return (
    <div className="ac-well" data-ui={ui ?? '카드 내용'}>
      {label && <div className="muted ac-well-label">{label}</div>}
      {children}
    </div>
  )
}

/** 폴더 한 줄 (파일 나무 FileTree의 폴더 기호를 쓴다): 폴더 기호 · 이름(굵게) · 경로(옅게) · (오른쪽) 태그. 나무로 펼치지 않는다 (12/15 사용자 「Neural Quantum State(~/Github/NQS)」) */
/** file = 파일 기호로 (무거운 카드의 지울 것), site = 사이트 이름(경로 줄 없이), whole = 경로를 자르지 않고 줄을 바꿔 모두 보인다 (허락할 폴더), name = 굵게 보일 이름(노트 제목 등, 없으면 경로의 끝) */
export function FolderLine({ path, tag, file, site, whole, name: shown }: { path: string; tag?: string; file?: boolean; site?: boolean; whole?: boolean; name?: string }) {
  const name = site ? path : shown || path.replace(/\/+$/, '').split('/').pop() || path
  return (
    <div className={`ac-folder${whole || site ? ' whole' : ''}`} data-ui={site ? '사이트 줄' : file ? '파일 줄' : '폴더 줄'}>
      {site ? <span className="ico" aria-hidden>{Icon.link}</span> : file ? <FileIcon name={path} /> : <FolderIcon open={false} />}
      <b className="ac-folder-name">{name}</b>
      {!site && <span className="muted mono ac-folder-path" title={path}>{path}</span>}
      {tag && <Tag className="ac-folder-tag">{tag}</Tag>}
    </div>
  )
}
