// 답할 카드의 새 틀 (12/15 사용자 결정, 시안 「대화 카드 모음」 https://claude.ai/artifact/LHqHTBpqnZXktxSnHJjPg5)
// 허락 · 계획 · 시안 · 질문 · 피드백 · 프로젝트 카드가 같은 머리줄 · 이유 줄 · 내용 상자를 쓴다. 단추 줄은 AgentAskFrame.tsx의 Choices
import { Fragment, type ReactNode } from 'react'
import { t } from './i18n'
import { FolderIcon } from './fileIcons'
import { CardActions, CardTurn } from './parts/Card'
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

/** 내용 상자 안의 이름 · 값 줄 (묻는 까닭, 지울 대상). mono = 값이 경로나 명령이면 */
export function AskFacts({ rows }: { rows: { name: string; text: string; mono?: boolean }[] }) {
  if (!rows.length) return null
  return (
    <dl className="ac-facts" data-ui="카드 이유">
      {rows.map((r) => <Fragment key={r.name}><dt>{r.name}</dt><dd className={r.mono ? 'mono' : undefined}>{r.text}</dd></Fragment>)}
    </dl>
  )
}

/** 폴더 한 줄 (파일 나무 FileTree의 폴더 기호를 쓴다): 폴더 기호 · 이름(굵게) · 경로(옅게) · (오른쪽) 태그. 나무로 펼치지 않는다 (12/15 사용자 「Neural Quantum State(~/Github/NQS)」) */
export function FolderLine({ path, tag }: { path: string; tag?: string }) {
  const name = path.replace(/\/+$/, '').split('/').pop() || path
  return (
    <div className="ac-folder" data-ui="폴더 줄">
      <FolderIcon open={false} />
      <b className="ac-folder-name">{name}</b>
      <span className="muted mono ac-folder-path" title={path}>{path}</span>
      {tag && <Tag className="ac-folder-tag">{tag}</Tag>}
    </div>
  )
}
