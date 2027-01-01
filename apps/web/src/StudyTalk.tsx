import { useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID, STUDY_ABOUT } from '@rw/core'
import type { StudyDraft, StudyTalk } from '@rw/core/contract/studyCard'
import { AgentPanel } from './AgentChats'
import { InfoOrAgent } from './AgentSide'
import { agentChatsApi, studyApi, type StudyBook } from './api'
import { shown, t } from './i18n'
import { openRight } from './noteScreen'
import { MemoLine, MemoText } from './memo'
import { TitleText } from './parts/cardParts'
import { Button } from './parts/Button'
import { cx } from './parts/cx'
import { DecideBar } from './parts/DecideBar'
import { Tag } from './parts/Tag'
import { useScreenBar } from './phone/screen'
import { usePhone } from './phoneLayout'
import { qk } from './queries'
import { go } from './router'
import { ScreenInfo } from './ScreenInfo'
import { Bar, Mark } from './StudyParts'
import { studyChanged, useStudyTalks } from './studyData'
import { chapterName, dayName, dueLeft, dueName, groupsOf, lastOf, planOf, planSays, type Plan, type PlanRow } from './studyModel'
import { ABOUT } from './StudyViews'

/**
 * 에이전트와 함께 정하는 공부 화면 둘 (명세 181 PR 2): 새 주제의 초안(DraftPage)과 있는 주제의 목차 조율(AdjustView).
 * 대화는 오른쪽 사이드바에서 하고, 가운데에는 그 결과만 보인다. 저장은 하단 띠의 「이대로 만들기」 · 「적용」에서만 일어난다 (C8)
 */

/** 오른쪽 사이드바: 이 일을 하는 대화 */
export function TalkPanel({ talk, name, onSaved }: { talk?: StudyTalk; name: string; onSaved(msg: string): void }) {
  return <InfoOrAgent ui="화면 정보" onSaved={onSaved} agent={<AgentPanel key={talk?.chat ?? ''} rid={LIBRARY_RID} {...(talk && { start: { chat: talk.chat } })} onSaved={onSaved} />}><ScreenInfo page="study" name={name} /></InfoOrAgent>
}

/** 안에 답하거나 그만둔다. 끝나면 정하는 중인 목록을 다시 받는다 */
function useAnswer(talk: StudyTalk | undefined, onSaved: (msg: string) => void) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<unknown>, done: () => void) => {
    setBusy(true)
    try { await f(); done() } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(false); void client.invalidateQueries({ queryKey: qk.studyTalks }) }
  }
  return {
    busy,
    answer: (a: 'apply' | 'drop', done: (made?: string) => void) => {
      if (!talk?.card) return
      const { chat, card } = talk
      let made: string | undefined
      void run(async () => {
        const c = await agentChatsApi.studyCard(chat, { card: card.id, answer: a })
        client.setQueryData(qk.agentChat(chat), c)
        const it = c.items.find((x) => x.kind === 'study' && x.id === card.id)
        if (it?.kind === 'study') made = it.made
        if (a === 'apply') studyChanged()
      }, () => done(made))
    },
    quit: (done: () => void) => { if (talk) void run(() => studyApi.quit(talk.chat), done) },
  }
}

const MARK = { new: t('제안', 'Proposed'), edit: t('수정 제안', 'Edit proposed'), move: t('이동 제안', 'Move proposed') }

/** 장 한 줄. 학습 목표가 있으면 눌러서 펼친다 */
function PlanLine({ r, no, many, fresh }: { r: PlanRow; no: number; many: boolean; fresh?: boolean }) {
  const [open, setOpen] = useState(false)
  const mark = fresh ? undefined : r.mark, day = lastOf([r]), has = r.goals.length > 0
  const inside = <>
    <Mark state={r.state} /><span className="st-title"><TitleText text={chapterName(r.title, no)} />{r.was && <small className="st-was">{t('지금', 'Now')}: <TitleText text={r.was} /></small>}</span>
    {mark ? <Tag>{MARK[mark]}</Tag> : r.state === '끝' && day ? <span className="st-n">{dayName(day)}</span> : null}
  </>
  return (
    <div className={cx('st-plan-line', mark && 'mark')} data-ui="안의 장 줄" data-ui-item={r.title}>
      {has ? <button type="button" className={cx('st-row', many && 'in')} aria-expanded={open} title={t('학습 목표 보기', 'Show learning goals')} onClick={() => setOpen(!open)}>{inside}</button> : <div className={cx('st-row still', many && 'in')}>{inside}</div>}
      {open && <ul className="st-goals-peek">{r.goals.map((g, i) => <li key={i}><MemoText text={g} /></li>)}</ul>}
    </div>
  )
}

function PlanList({ plan, fresh }: { plan: Plan; fresh?: boolean }) {
  const groups = groupsOf(plan.rows), many = groups.length > 1
  // 바뀌는 장이 든 과목은 처음부터 펼친다. 새 주제는 모두 펼친다
  const [shut, setShut] = useState<Record<string, boolean>>({})
  return (
    <div className="st-plan" data-ui="안의 목차">
      <header className="st-outline-h"><b>{t('목차', 'Outline')}</b><span className="muted">{t(`${plan.rows.length}장`, `${plan.rows.length} ch.`)}</span></header>
      <div className="st-plan-rows">
        {groups.map((g, gi) => {
          const key = g.name ?? '', closed = shut[key] ?? (!fresh && !g.chapters.some((x) => x.c.mark || x.c.state === '읽는 중') && gi > 0)
          return <div key={key}>
            {(many || g.name) && <button type="button" className="st-row st-group" aria-expanded={!closed} data-ui="과목 줄" data-ui-item={key} onClick={() => setShut((s) => ({ ...s, [key]: !closed }))}><span className="tree-chev" aria-hidden><span>›</span></span>
              <b title={g.name}>{g.name ? `${gi + 1}. ${g.name}` : t('과목 없음', 'No part')}</b><span className="st-n">{g.chapters.filter((x) => x.c.state === '끝').length}/{g.chapters.length}</span></button>}
            {!closed && g.chapters.map(({ c, at, no }) => <PlanLine key={at} r={c} no={no} many={many || !!g.name} fresh={fresh} />)}
          </div>
        })}
        {plan.gone.length > 0 && <section className="st-plan-gone" data-ui="제거할 장"><h3>{t('제거할 장', 'Chapters to remove')}</h3>
          {plan.gone.map((c, i) => <div key={i} className="st-row still"><Mark state={c.state} /><s className="st-title"><TitleText text={c.title} /></s><Tag>{t('제거 제안', 'Removal proposed')}</Tag></div>)}</section>}
      </div>
    </div>
  )
}

/** 안에 적힌 설명과 자료. 조율이면 바뀌는 칸만 있다 */
function DraftAbout({ d, children }: { d: StudyDraft; children?: ReactNode }) {
  return (
    <div className="st-about" data-ui="안의 설명">
      {children}
      {STUDY_ABOUT.map((k) => { const l = d.about?.[k]
        return l && <section key={k}><h3>{ABOUT[k][0]}</h3>{l.length > 1 ? <ul>{l.map((x, i) => <li key={i}><MemoText text={x} /></li>)}</ul> : l[0] ? <MemoText text={l[0]} /> : <p className="st-none">{t('비움', 'Cleared')}</p>}</section> })}
      {!!d.refs?.length && <section><h3>{t('참고 자료', 'References')}</h3><ul>{d.refs.map((r, i) => <li key={i}>{r.text ?? r.key ?? r.url}{r.use && <span className="muted"> · {shown(r.use)}</span>}{r.text && r.url && <span className="muted"> · {r.url}</span>}</li>)}</ul></section>}
    </div>
  )
}
const saysMore = (d: StudyDraft) => Object.keys(d.about ?? {}).length > 0 || !!d.refs?.length

/** 폰은 옆에 대화를 둘 자리가 없다: 대화 화면으로 가고, 뒤로 돌아온다 */
const TalkButton = ({ chat, primary }: { chat: string; primary?: boolean }) => <Button primary={primary} data-ui="대화 보기" onClick={() => go({ page: 'agent', id: chat })}>{t('대화 보기', 'Open the conversation')}</Button>

/** 에이전트와 정하는 새 주제 */
export function DraftPage({ chat, rightOpen, onSaved }: { chat: string; rightOpen: boolean; onSaved(msg: string): void }) {
  const phone = usePhone(), talks = useStudyTalks(), talk = talks?.find((x) => x.chat === chat && !x.book)
  const act = useAnswer(talk, onSaved), d = talk?.card?.draft, title = talk?.card?.title ?? talk?.title ?? ''
  useScreenBar(phone && title ? { title } : null)
  // 주소로 바로 열어도 대화가 함께 보인다. 폰은 「대화 보기」로 연다
  useEffect(() => { if (!phone) openRight('agent') }, [chat, phone])
  const plan = d && planOf([], d.chapters)
  const leave = () => go({ page: 'study', list: true })
  return (
    <div className={cx('kh-layout st-layout', !rightOpen && 'no-right')}>
      {!talk ? <div className="st-main">{talks ? <div className="st-detail st-hollow" data-ui="끝난 초안"><b>{t('정하는 중인 주제가 아닙니다', 'This topic is not being set up')}</b><p>{t('이미 만들었거나 취소했습니다.', 'It was already made or cancelled.')}</p><Button onClick={leave}>{t('주제 목록 보기', 'See the topics')}</Button></div> : <div className="cn-loading">{t('읽는 중…', 'Reading…')}</div>}</div>
        : <div className="st-talk" data-ui="새 주제 초안">
          {(!phone || d) && <header className="st-head" data-ui="공부 주제 머리">
            {!phone && <h2 className="st-h st-book-h"><span className="st-h-name">{title}</span></h2>}
            {d?.summary && <p className="st-sum memo-text"><MemoLine text={d.summary} /></p>}
            {plan && <div className="st-meta"><span className="st-prog"><Bar value={0} />{t(`0/${plan.rows.length}장`, `0/${plan.rows.length} ch.`)}</span>{d.due && <span>{dueName(d.due)} · {dueLeft(d.due)}</span>}</div>}
          </header>}
          {plan ? <div className={cx('st-draft', saysMore(d) && 'two')}>
            {saysMore(d) && <div className="st-detail" data-ui="초안의 설명 칸"><h2>{t('주제 설명', 'About this topic')}</h2><DraftAbout d={d} /></div>}
            <PlanList key={talk.card!.id} plan={plan} fresh />
          </div> : <div className="st-draft"><div className="st-detail st-hollow"><b>{t('목차', 'Outline')}</b><p>{t('물음에 답하면 목차의 초안이 여기에 보입니다.', 'Once you answer the questions, a draft outline shows here.')}</p></div></div>}
          {plan ? <DecideBar title={t('초안을 확인해 주세요', 'Check the draft')} note={t('만들기를 누르면 목록에 새 주제로 저장됩니다.', 'It is saved to the list as a new topic when you make it.')}>
            <Button disabled={act.busy} data-ui="초안 버리기" onClick={() => act.answer('drop', leave)}>{t('버리기', 'Discard')}</Button>{phone && <TalkButton chat={talk.chat} />}
            <Button primary disabled={act.busy} data-ui="이대로 만들기" onClick={() => act.answer('apply', (made) => { onSaved(t('주제를 추가했습니다', 'Added the topic')); if (made) go({ page: 'study', book: made }) })}>{t('이대로 만들기', 'Make it')}</Button></DecideBar>
            : <DecideBar title={t('주제를 정하는 중입니다', 'Setting up the topic')} note={t('물음에 답하면 위에 초안이 채워집니다.', 'The draft fills in above as you answer.')}>
              <Button disabled={act.busy} data-ui="주제 정하기 취소" onClick={() => act.quit(leave)}>{t('취소', 'Cancel')}</Button>{phone && <TalkButton chat={talk.chat} primary />}</DecideBar>}
        </div>}
      {rightOpen && <TalkPanel talk={talk} name={title} onSaved={onSaved} />}
    </div>
  )
}

/** 있는 주제의 목차 조율: 바뀌는 곳만 표시해 목차 전체를 보인다. 진도 칸과 왼쪽 줄은 조율하는 동안 치운다 */
export function AdjustView({ book, talk, busy, onStart, onSaved, onDone }: { book: StudyBook; talk?: StudyTalk; busy: boolean; onStart(): void; onSaved(msg: string): void; onDone(): void }) {
  const phone = usePhone(), act = useAnswer(talk, onSaved), card = talk?.card, d = card?.draft
  // 안을 낸 뒤 목차가 바뀌면 번호가 어긋난다: 섞어 보이지 않고 다시 제안받게 한다 (서버도 적용하지 않는다)
  const stale = !!card?.base && !!d?.chapters && (card.base.length !== book.chapters.length || card.base.some((x, i) => x.title !== book.chapters[i]!.title || x.group !== book.chapters[i]!.group))
  const live = stale ? undefined : d, plan = planOf(book.chapters, live?.chapters)
  const chat = talk?.chat
  useEffect(() => { if (chat && !phone) openRight('agent') }, [chat, phone])
  return <>
    <div className="st-draft">
      {live && (saysMore(live) || live.title || live.summary !== undefined || live.due) && <div className="st-detail st-changes" data-ui="바뀌는 설명"><div className="st-changes-h"><h2>{t('주제 설명', 'About this topic')}</h2><Tag>{MARK.edit}</Tag></div>
        <DraftAbout d={live}>
          {live.title && <section><h3>{t('이름', 'Name')}</h3><p>{live.title}</p></section>}
          {live.summary !== undefined && <section><h3>{t('한 줄 설명', 'One-line description')}</h3><p className="memo-text"><MemoLine text={live.summary || t('비움', 'Cleared')} /></p></section>}
          {live.due && <section><h3>{t('끝낼 날', 'Finish by')}</h3><p>{dueName(live.due)}</p></section>}
        </DraftAbout></div>}
      <PlanList key={card?.id ?? ''} plan={plan} />
    </div>
    {!talk ? <DecideBar title={t('목차를 에이전트와 조율합니다', 'Adjust the outline with an agent')} note={t('대화로 말하면 바뀔 곳을 목차에 표시합니다.', 'Say what to change, and it is marked in the outline.')}><Button onClick={onDone}>{t('돌아가기', 'Back')}</Button><Button primary disabled={busy} onClick={onStart}>{t('조율 시작', 'Start')}</Button></DecideBar>
      : live ? <DecideBar title={planSays(plan, live)} note={plan.gone.length ? t('제거할 장의 진도와 노트 연결은 없어집니다. 나머지 장은 그대로입니다.', 'Removed chapters lose their progress and note links. The others stay as they are.') : t('적용해도 있던 장의 진도와 노트는 그대로입니다.', 'Existing chapters keep their progress and notes.')}>
        <Button disabled={act.busy} data-ui="제안 버리기" onClick={() => act.answer('drop', onDone)}>{t('버리기', 'Discard')}</Button>{phone && <TalkButton chat={talk.chat} />}
        <Button primary disabled={act.busy} data-ui="제안 적용" onClick={() => act.answer('apply', () => { onSaved(t('적용했습니다', 'Applied')); onDone() })}>{t('적용', 'Apply')}</Button></DecideBar>
        : <DecideBar title={stale ? t('제안한 뒤에 목차가 바뀌었습니다', 'The outline changed after the proposal') : t('바꿀 곳이 아직 없습니다', 'Nothing to change yet')} note={stale ? t('대화에서 다시 제안해 달라고 해 주세요.', 'Ask for a new proposal in the conversation.') : t('대화로 말하면 바뀔 곳을 목차에 표시합니다.', 'Say what to change, and it is marked in the outline.')}>
          <Button disabled={act.busy} data-ui="주제 정하기 취소" onClick={() => act.quit(onDone)}>{t('취소', 'Cancel')}</Button>{phone && <TalkButton chat={talk.chat} primary />}</DecideBar>}
  </>
}
