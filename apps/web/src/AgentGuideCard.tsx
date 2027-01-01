/**
 * 지침 제안 카드 (명세 126 2단계, 서버 agentGuideCard.ts, 12/23 사용자가 고른 시안 A): 에이전트가 바꾸자는 지침의 바뀐 줄을 처음부터 보인다. 새 결정 · 새 규칙이면 들어갈 글 전체다.
 * 단추는 거절 · 승인(「반려」는 이름 사전이 피드백의 「재처리」로 바꾼 말이라, 허락 카드와 같은 「거절」). 승인해야 파일에 들어가고, 그새 파일이 바뀌었으면 넣지 않는다. 잠긴 지침은 승인한 한 번만 들어가고 잠금은 남는다.
 * 앱에 든 지침(명세 157)의 카드는 승인하면 내 글이 된다. 빠지거나 바뀐 안전 규칙의 줄을 「승인」 앞에 보인다.
 * 라이브러리 대화의 카드(명세 171)는 첫 분류 · 개념노트 규칙이다. 분류는 파일의 글 대신 이름을 단계대로 보이고, 이름만 고친다.
 * 「수정」은 글 상자를 입력란으로 바꾸고 「의견 쓰기」는 에이전트에게 할 말을 적는다 (12/28 사용자 승인 시안 guide-card-plain-edit). 파일 이름과 폴더는 글 상자 밖에 두고 고치지 않는다.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID, libraryGuideOf, MY_GUIDE_NAMES, myGuideOfFile, renameSubjects, subjectNames, SUBJECTS_FILE } from '@rw/core'
import { APP_RID, CENTRAL_RID, type ChatItem } from './api'
import { answerGuideCard } from './api/agentGuideCard'
import { t } from './i18n'
import { qk } from './queries'
import { href } from './router'
import { errorOf } from './AgentChatParts'
import { ASK_FOCUS, AskFrame, askScope, Choices } from './AgentAskFrame'
import { AskHead, AskWhy } from './AgentAskParts'
import { useOpinion } from './AgentOpinion'
import { FileIcon } from './fileIcons'
import { carryGuideDrafts } from './guideCardCarry'
import { forgetKept, useKept } from './keptEdit'
import { CardLabel } from './parts/Card'
import { cx } from './parts/cx'
import { useFitHeight } from './parts/ListArea'
import { Tag } from './parts/Tag'
import type { RowChat } from './rowChat'
import { subjectsChanged } from './SubjectPicker'

export type GuideCardItem = Extract<ChatItem, { kind: 'guide' }>
type Guide = GuideCardItem['guide']

/** 아직 답할 지침 제안 카드 */
export const guideCardPending = (it: ChatItem): it is GuideCardItem => it.kind === 'guide' && !it.answer

/** 계약의 COMMON_GUIDE와 같은 값 (값을 가져오면 화면 번들에 zod가 들어간다) */
const COMMON = 'common'
/** 라이브러리 대화가 제안한 라이브러리의 글 */
const libraryOf = (rid: string, file: string) => (rid === LIBRARY_RID ? libraryGuideOf(file) : undefined)
export const nameOf =(rid: string, file: string) => {
  const id = myGuideOfFile(file), lib = libraryOf(rid, file)
  return lib ? t(lib.ko, lib.en) : id ? t(MY_GUIDE_NAMES[id].ko, MY_GUIDE_NAMES[id].en) : file === COMMON ? t('공통 규칙', 'Common rules') : file
}
/** 그 글을 여는 화면 */
export const linkOf =(rid: string, file: string) => libraryOf(rid, file) ? (file === SUBJECTS_FILE ? href({ page: 'library' }) : file === 'README.md' ? href({ page: 'docs', view: 'library', id: file }) : undefined)
  : myGuideOfFile(file) ? href({ page: 'docs', view: 'guides', id: rid === CENTRAL_RID ? 'central' : rid === LIBRARY_RID ? 'library' : 'project' }) : file === COMMON ? href({ page: 'settings', part: 'agents', sub: 'rules' })
  : rid === APP_RID ? href({ page: 'docs', view: 'doc', id: file }) : href({ page: 'file', rid, path: file })
/** 앱 고치기 대화의 카드는 앱 문서를 바꾼다 (12/27) */
const askOf = (rid: string, g: Guide) => {
  const lib = libraryOf(rid, g.file)
  return lib ? t(lib.askKo, lib.askEn) : guideAsk(rid, g)
}
const guideAsk = (rid: string, g: Guide) => g.fresh === 'decision' ? t('새 결정을 남길까요?', 'Record a new decision?') : g.fresh ? t('새 규칙을 만들까요?', 'Create a new rule?')
  : rid === APP_RID ? t('앱 문서를 바꿀까요?', 'Change the app document?') : t('지침을 바꿀까요?', 'Change the guidance?')
const linesOf = (s: string) => s ? s.split('\n') : []

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 (SendCardSpot과 같은 꼴) */
export function GuideCardSpot({ rid, it }: { rid: string; it: GuideCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{askOf(rid, it.guide)} · {nameOf(rid, it.guide.file)}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

/** 글이 들어갈 파일 한 줄 (글 상자 밖, 12/28): 이름은 진하게, 폴더는 옅게. 새 파일은 아직 없어 링크가 아니다. 대신할 옛 결정이 있으면 그 아래 한 줄 */
function FileLine({ rid, guide: g }: { rid: string; guide: Guide }) {
  const lib = libraryOf(rid, g.file), link = g.fresh ? undefined : linkOf(rid, g.file)
  const at = lib ? 0 : g.file.lastIndexOf('/') + 1, name = nameOf(rid, g.file).slice(at)
  const tag = g.fresh ? t('새 파일', 'New file') : !g.locked ? '' : rid === APP_RID ? t('잠긴 글', 'Locked text') : t('잠긴 지침', 'Locked guidance')
  return (
    <div className="ac-guide-file" data-ui="제안한 파일">
      <FileIcon name={myGuideOfFile(g.file) ? 'guide.md' : g.file} />
      {link ? <a data-ui="바뀔 지침 열기" href={link}><b>{name}</b></a> : <b>{name}</b>}
      {lib && <span className="muted">{g.file}</span>}
      {at > 0 && <span className="muted">{g.file.slice(0, at)}</span>}
      {tag && <><span className="sp" /><Tag>{tag}</Tag></>}
      {g.replaces && <div className="ac-guide-old" data-ui="대체할 결정"><span className="muted">{t('승인하면 대체되는 결정', 'Superseded if you approve')}</span> <a href={linkOf(rid, g.replaces.file)}>{g.replaces.title}</a></div>}
    </div>
  )
}

/** 고치는 글 칸: 보던 줄과 같은 왼쪽 자리 · 줄 사이. 목록 입력란(ListArea)은 「- 」를 「•」로 바꿔 보여 쓰지 않는다: 여기서는 파일에 들어갈 글자 그대로다 */
function TextEdit({ value, onText, focus, label }: { value: string; onText(v: string): void; focus: boolean; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null), first = useRef(focus)
  useFitHeight(ref, value, true)
  useLayoutEffect(() => { if (first.current) ref.current?.focus({ preventScroll: true }) }, [])
  return <textarea ref={ref} className="ac-guide-area" rows={1} value={value} aria-label={label} data-ui="제안한 글 고치기" onChange={(e) => onText(e.target.value)} />
}

/** 글 상자: 바뀌는 글만. 길면 상자 안에서 내린다. texts가 있으면(수정 중) 새 줄이 입력란이 되고 지울 줄은 그대로 보인다 */
function Changes({ guide, texts, onTexts, focus }: { guide: Guide; texts: string[] | null; onTexts(v: string[]): void; focus: boolean }) {
  const line = (k: 'del' | 'add', s: string, i: number) => (
    <div key={`${k}${i}`} className={`kcard-diff-${k}`}>
      <span className="kcard-diff-sign" role="img" aria-label={k === 'del' ? t('지울 줄', 'Line to remove') : t('새 줄', 'New line')}>{k === 'del' ? '−' : '+'}</span>
      <div className="ac-guide-line">{s || ' '}</div>
    </div>
  )
  return (
    <div className={cx('ac-well', texts && 'ac-guide-edit')} role="group" aria-label={t('바뀌는 글', 'Changed text')} data-ui="바뀔 지침">
      <div className="ac-guide-diff">
        {guide.parts.map((p, i) => (
          <div key={i} className="kcard-diff" data-ui="지침의 바뀐 줄">
            {linesOf(p.old).map((s, n) => line('del', s, n))}
            {texts ? <TextEdit value={texts[i] ?? p.new} focus={focus && i === 0} label={guide.parts.length > 1 ? t(`새 글 ${i + 1}`, `New text ${i + 1}`) : t('새 글', 'New text')} onText={(v) => onTexts(guide.parts.map((x, n) => n === i ? v : texts[n] ?? x.new))} />
              : linesOf(p.new).map((s, n) => line('add', s, n))}
          </div>
        ))}
      </div>
    </div>
  )
}

export const doneLabel =(rid: string, it: GuideCardItem) => {
  const g = it.guide, wait = it.unpushed ? t(' · GitHub에는 아직', ' · not on GitHub yet') : ''
  switch (it.answer) {
    case 'applied':
      if (libraryOf(rid, g.file)) return it.texts ? t('고쳐서 라이브러리에 넣음', 'Edited and added to the library') : t('라이브러리에 넣음', 'Added to the library')
      if (rid === APP_RID) return t('승인함 · 진행은 글에서 보기', 'Approved · see the progress on the document')
      if (g.fresh === 'decision') return `${it.texts ? t('고쳐서 결정을 남김', 'Edited and recorded the decision') : t('결정을 남김', 'Recorded the decision')}${wait}`
      if (g.fresh) return `${it.texts ? t('고쳐서 규칙을 만듦', 'Edited and created the rule') : t('규칙을 만듦', 'Created the rule')}${wait}`
      return `${it.texts ? t('고쳐서 지침에 넣음', 'Edited and added to the guidance') : t('지침에 넣음', 'Added to the guidance')}${wait}`
    case 'stale': return g.fresh ? t('그새 파일이 바뀌어 만들지 않음', 'Not created: the files changed in the meantime') : t('그새 파일이 바뀌어 넣지 않음', 'Not added: the file changed in the meantime')
    case 'said': return t('의견을 보냄', 'Sent a comment')
    case 'withdrawn': return t('새 카드로 바뀜', 'Replaced by a newer card')
    default: return t('거절함', 'Declined')
  }
}

interface GuideCardProps { chat: RowChat; it: GuideCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode; /** 이 카드가 대신한 옛 카드들 (guideCardCarry.ts): 거기서 고치던 글과 의견을 이어받는다 */ before?: readonly GuideCardItem[] }

/** 답한 카드는 고치던 글을 쥐지 않는다: 쥐면 새 카드로 옮긴 글을 옛 카드가 다시 적는다 */
export function GuideCard(p: GuideCardProps) { return p.it.answer ? <DoneCard {...p} /> : <OpenCard {...p} /> }

function DoneCard({ chat, it, dock }: GuideCardProps) {
  const g = it.guide, link = !g.fresh || it.answer === 'applied' ? linkOf(chat.rid, g.file) : undefined
  return (
    <AskFrame dock={dock} kind="permit" done ui="지침 제안 카드" className="ac-fbcard"
      top={<><CardLabel>{doneLabel(chat.rid, it)}</CardLabel>{link ? <a className="kcard-m" data-ui="바뀔 지침 열기" href={link}>{nameOf(chat.rid, g.file)}</a> : <span className="kcard-m">{nameOf(chat.rid, g.file)}</span>}</>} />
  )
}

/** 분류는 이름만 보이고 이름만 고친다: 카드의 글은 그대로 두고 보이는 글만 바꾼다 */
const isNaming = (rid: string, g: Guide) => libraryOf(rid, g.file)?.file === SUBJECTS_FILE
const shownParts = (rid: string, g: Guide) => isNaming(rid, g) ? g.parts.map((p) => ({ old: '', new: subjectNames(p.new) })) : g.parts

function OpenCard({ chat, it, onError, dock, pager, before }: GuideCardProps) {
  const client = useQueryClient()
  const raw = it.guide, naming = isNaming(chat.rid, raw)
  const g = { ...raw, parts: shownParts(chat.rid, raw) }, scope = askScope(chat.id, it.id)
  // 아래의 칸들이 남은 글을 읽기 전에 한 번. 옮기고 나면 옛 카드에 남은 글이 없어 다시 불러도 그대로다
  useState(() => { if (before?.length) carryGuideDrafts(before.map((x) => ({ scope: askScope(chat.id, x.id), parts: shownParts(chat.rid, x.guide) })), scope, g.parts) })
  const [busy, setBusy] = useState(false)
  // 고치던 글은 다른 화면을 보고 와도 남는다 (keptEdit.ts). null = 고치지 않는 중
  const [texts, setTexts] = useKept<string[] | null>(scope, 'texts', null)
  const [pressed, setPressed] = useState(false)
  /** 답에 싣는 고친 글. 분류의 줄 수가 달라졌으면 null */
  const sent = !texts ? undefined : !naming ? texts : raw.parts.reduce<string[] | null>((all, p, i) => { const made = renameSubjects(p.new, texts[i] ?? ''); return all && made ? [...all, made] : null }, [])
  const run = async (answer: 'approve' | 'reject' | 'say', note?: string) => {
    setBusy(true)
    const own = answer === 'approve' && sent?.some((x, i) => x !== raw.parts[i]?.new) ? sent : undefined
    try {
      client.setQueryData(qk.agentChat(chat.id), await answerGuideCard(chat.id, it.id, answer, { ...(own && { texts: own }), ...(note && { note }) }))
      forgetKept(scope)
      if (answer === 'approve') void client.invalidateQueries({ queryKey: libraryOf(chat.rid, g.file) ? qk.library : myGuideOfFile(g.file) ? qk.myGuides : g.file === COMMON ? qk.commonRules : chat.rid === APP_RID ? qk.appDocs : g.fresh ? qk.repoFiles(chat.rid) : qk.guide(chat.rid, g.file) })
      // 왼쪽의 분류 목록은 이 알림으로 다시 읽는다
      if (answer === 'approve' && naming) subjectsChanged()
      if (answer === 'approve' && myGuideOfFile(g.file)) void client.invalidateQueries({ queryKey: qk.agentEnvironments })
    } catch (e) { onError(errorOf(e)) } finally { setBusy(false) }
  }
  const opinion = useOpinion({
    scope, busy, send: (note) => void run('say', note),
    hint: t('↑는 의견만 보냅니다. 파일은 그대로이고 에이전트가 다시 제안합니다. 승인이나 거절을 누르면 의견도 함께 갑니다.', '↑ sends only the comment. The file stays the same and the agent proposes again. Approve or Decline sends the comment with it.'),
  })
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="지침 제안 카드" className="ac-fbcard"
      top={<AskHead kind="offer" q={askOf(chat.rid, g)} pager={pager} />}>
      {g.why && <AskWhy>{g.why}</AskWhy>}
      <FileLine rid={chat.rid} guide={g} />
      <Changes guide={g} texts={texts} onTexts={setTexts} focus={pressed} />
      {naming && texts && <p className={cx('ac-guide-hint', sent ? 'muted' : 'error-text')}>{t('여기서는 이름만 고칩니다. 분류를 더하거나 빼려면 「의견 쓰기」로 말해 주세요.', 'Only names can change here. To add or remove subjects, use “Write a comment”.')}</p>}
      {g.locked && <p className="muted ac-guide-hint">{t('승인하면 이번 한 번만 들어가고, 잠금은 그대로 남습니다.', 'If you approve, only this change is written. The lock stays.')}</p>}
      {myGuideOfFile(g.file) && <p className="muted ac-guide-hint">{t('승인하면 내 글이 되어 새로 여는 대화부터 받습니다. 앱의 기본 설정은 그대로입니다.', 'If you approve, this becomes your own text and new conversations receive it. The default in the app does not change.')}{g.over && ` ${t('전에 저장해 둔 내 글은 이 글로 바뀝니다.', 'It replaces the text of yours that was set aside.')}`}</p>}
      {g.safety && <div className="ac-guide-safety" data-ui="빠지는 안전 규칙">
        <b>{t(`안전 규칙 ${g.safety.length}줄이 빠지거나 바뀝니다`, `Safety rules missing or changed: ${g.safety.length}`)}</b>
        <ul>{g.safety.map((l) => <li key={l}>{l.replace(/\*\*/g, '')}</li>)}</ul>
      </div>}
      {opinion.box}
      <Choices busy={busy} choices={texts ? [
        { label: t('고친 글로 승인', 'Approve the edited text'), ui: '고친 글로 승인', disabled: !sent || !!g.fresh && !texts.some((x) => x.trim()), run: () => void run('approve', opinion.note) },
        { label: t('취소', 'Cancel'), ui: '제안한 글 고치기 취소', left: true, run: () => setTexts(null) },
        opinion.choice,
      ] : [
        { label: t('승인', 'Approve'), ui: '지침 제안 승인', run: () => void run('approve', opinion.note) },
        { label: t('거절', 'Decline'), ui: '지침 제안 거절', run: () => void run('reject', opinion.note) },
        { label: t('수정', 'Edit'), ui: '제안한 글 수정', left: true, run: () => { setPressed(true); setTexts(g.parts.map((p) => p.new)) } },
        opinion.choice,
      ]} />
    </AskFrame>
  )
}
