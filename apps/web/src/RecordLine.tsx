import { useEffect } from 'react'
import { localDate, stripDue } from '@rw/core'
import { AgentLogo } from './agentLogos'
import { AGENT_NAME } from './AgentPick'
import type { AgentKind, CommentEntry, RecordFile } from './api'
import { useSlot } from './Comments'
import { leadAgent } from './recordAgent'
import { monthDay } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { IconButton } from './parts/Button'
import { Tag } from './parts/Tag'
import { RECORD_KIND_ICON } from './recordKindIcon'
import { kindLabel, recordTitleLabel } from './recordLabels'
import { isDoneRecord, isTalkKind, recordDue, recordKind, recordWhen, todoParts, todoTalks } from './recordsPanelHelpers'

/** 접힌 카드의 글: 카드 전체가 펼치는 버튼이라 링크를 그리지 않는다. 앱 안 · 웹 링크의 원문([이름](주소)) 대신 이름만 한 줄로 */
export const previewText = (s: string) => s.replace(/(?<!!)\[([^\]\n]+)\]\((?:#\/|https?:\/\/)[^\s)]*\)/g, '$1').replace(/\s+/g, ' ').trim()

/** 한 줄에 보일 글: 제목(할 일은 첫 줄 · 첫 문장, 그 밖은 첫 줄)과 이어지는 글. 고른 글만 있는 기록은 그 글 */
export function lineParts(c: CommentEntry): { title: string; rest: string; /** 부른 에이전트 (글 앞의 @codex 자리에 알약으로, 12/26) */ agent?: AgentKind } {
  const call = c.by || recordKind(c) === '할 일' ? null : leadAgent(c.body)
  const text = (recordDue(c) ? stripDue(c.body) : call?.rest ?? c.body).trim() || c.quote?.trim() || ''
  const { title, rest } = todoParts(text)
  return { title: previewText(title), rest: previewText(rest),...(call && { agent: call.agent }) }
}

/** 기록의 글에서 부른 에이전트: 입력란의 알약과 같은 모양, 누르지는 않는다. 카드와 한 줄이 같이 쓴다 (12/26) */
export const CalledAgent = ({ agent }: { agent: AgentKind }) => <span className="record-called" data-ui="부른 에이전트"><AgentLogo agent={agent} />{AGENT_NAME[agent]}</span>

/** 할 일의 마감: 글 앞의 「10/20까지 —」를 태그로 (12/26). 지난 마감은 「지남」을 붙인다. 기록 카드와 한 줄이 같이 쓴다 */
export function TodoDue({ c, done }: { c: CommentEntry; done: boolean }) {
  const due = recordDue(c)
  if (!due) return null
  const late = !done && due < localDate()
  return <Tag caution={late} data-ui="할 일 마감">{t(`마감 ${monthDay(due)}`, `Due ${monthDay(due)}`)}{late ? t(' · 지남', ' · overdue') : ''}</Tag>
}

/**
 * 넓은 기록 화면의 한 줄 (12/26 사용자 「화면 전체를 가독성 좋고 조작이 편하게」): 종류 아이콘 · 제목 · 이어지는 글 · 마감 · 답변 수 · 시각 · 완료.
 * 누르면 그 자리에서 카드로 펼친다. 답하기 · 수정 · 삭제 같은 나머지 행동은 카드에 있다
 */
export function RecordLine({ rid, file, c, source, working, picked, busy, onPick, onOpen, onDone }: {
  rid: string; file: RecordFile; c: CommentEntry
  /** 붙은 곳의 이름도 (문서별로 묶지 않은 목록) */
  source: boolean
  working: boolean; picked?: boolean; busy: boolean
  /** 여럿 선택 중: 줄을 누르면 고른다 */
  onPick?(): void
  onOpen(): void; onDone(): void
}) {
  // 다른 화면이 이 기록을 가리키면(알림 · 검색 · 오른쪽 칸) 펼쳐 보인다
  const active = useSlot(rid, file.target, false).active === c.id
  useEffect(() => { if (active) onOpen() }, [active]) // eslint-disable-line react-hooks/exhaustive-deps
  const kind = recordKind(c), done = isDoneRecord(c), { title, rest, agent } = lineParts(c), when = recordWhen(c.id)
  const answers = isTalkKind(kind) ? c.answers.length : todoTalks(file.comments, true).get(c.id)?.records.length ?? 0
  return <div className={`record-item${done ? ' done' : ''}${picked ? ' on' : ''}`} data-ui="한 줄 기록" data-ui-item={c.id}>
    {onPick && <input type="checkbox" className="record-pick" data-ui="기록 선택" aria-label={t(`${title} 선택`, `Select ${title}`)} checked={picked ?? false} onChange={onPick} />}
    <span className="record-item-kind" title={kindLabel(kind)} role="img" aria-label={kindLabel(kind)}>{RECORD_KIND_ICON[kind] ?? Icon.memo}</span>
    <button type="button" className="record-item-text" data-ui="기록 펼치기" aria-expanded={onPick ? undefined : false} title={title} onClick={onPick ?? onOpen}>
      {agent && <CalledAgent agent={agent} />}<b>{title}</b>{rest && <span>{rest}</span>}
    </button>
    {source && file.target !== 'project' && <span className="record-item-m record-item-place">{recordTitleLabel(file.title)}</span>}
    {c.pinned && <span className="record-item-m">{t('고정됨', 'Pinned')}</span>}
    {kind === '할 일' && <TodoDue c={c} done={done} />}
    {working ? <span className="record-item-m">{t('답변 중…', 'Answering…')}</span> : answers > 0 && <span className="record-item-m">{t(`답변 ${answers}`, `${answers} ${answers === 1 ? 'answer' : 'answers'}`)}</span>}
    <span className="record-item-m record-item-when" title={when.title}>{when.label}</span>
    {!onPick && <IconButton sm muted disabled={busy} data-ui="기록 완료" data-tip={done ? t('다시 열기', 'Reopen') : t('완료', 'Close')} aria-label={done ? t(`${title} 다시 열기`, `Reopen ${title}`) : t(`${title} 완료`, `Close ${title}`)} onClick={onDone}>{done ? Icon.reopen : Icon.check}</IconButton>}
  </div>
}
