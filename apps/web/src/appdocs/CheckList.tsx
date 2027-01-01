import { useContext, useEffect, useRef, useState } from 'react'
import { toReview, unsureOf, type SpecCondition, type SpecDoc } from '@rw/core'
import { appDocsApi, type AppDocCheck, type AppDocWriteBody } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Button, TextButton } from '../parts/Button'
import { ComposeBox } from '../parts/Conversation'
import { Tag } from '../parts/Tag'
import { go, href } from '../router'
import { Fold, Sec } from './docParts'
import type { DocsModel, SpecRow } from './model'
import { ItemSays, SayButton, SayPath } from './SayParts'
import { PublicNote, useSend } from './write'
import { checkOn } from './writes'

/** 완료의 확인 (명세 133 PR 2c): 명세의 맨 위에서 사용자가 써 보고 「확인함」이나 「아님」을 고른다 */

type Mark = Extract<AppDocWriteBody, { op: 'confirm' | 'reject' | 'repick' | 'reopen' }>
/** 고른 것을 적는다. 그새 조건의 글이 바뀌었으면 적지 않고 새 글을 보인다. 답 = 적었는가 */
export function useMark() {
  const { busy, write, run } = useSend()
  const mark = async (b: Mark, said: string): Promise<boolean> => {
    const r = await write(b)
    if (r?.changed) flash(t('화면을 연 뒤 글이 바뀌어 적지 않았습니다. 새 글을 읽고 다시 누릅니다.', 'The doc changed after you opened it, so nothing was written. Read the new text and press again.'), undefined, { error: true })
    else if (r) flash(said)
    return !!r && !r.changed
  }
  return { busy, run, mark }
}

/** 이 글의 사용자 확인: 남은 것이 먼저고, 고른 것은 잘못 골랐을 때 되돌리도록 뒤에 둔다 */
export function userChecks(spec: SpecDoc | null | undefined): { left: SpecCondition[]; picked: SpecCondition[] } {
  if (!spec || spec.archived || !spec.approved || spec.changedSections.length) return { left: [], picked: [] }
  const ids = new Set(spec.checks.map((c) => c.id)), list = spec.conditions.list.filter((c) => c.user)
  return { left: list.filter((c) => ids.has(c.id)), picked: list.filter((c) => !ids.has(c.id) && (c.confirmed || c.rejected)) }
}

/** 확인할 것: 제목 바로 아래. 하나면 펴 두고, 여럿이거나 다 골랐으면 접는다. at = 내 차례에서 누른 조건: 펴서 그 줄이 보이게 한다 (명세 133의 「누르면 그 조건으로 간다」) */
export function CheckList({ model, path, spec, from, at }: { model: DocsModel; path: string; spec: SpecDoc; from: string | undefined; at?: string }) {
  const { left, picked } = userChecks(spec), [on, set] = useState(left.length === 1 || left.some((c) => c.id === at))
  if (!left.length && !picked.length) return null
  const can = model.editable && !from
  return <Sec ui="확인 항목" name={<>{left.length > 0 && <span className="turn-dot" aria-hidden />} {t('확인할 것', 'To check')}</>} n={left.length} act={<Fold on={on} set={set} />}>
    {on && <ul className="info-list ag-plain">{[...left, ...picked].map((c) => <Line key={`${c.id}:${c.sum}`} model={model} path={path} c={c} can={can} here={c.id === at} />)}</ul>}
  </Sec>
}

function Line({ model, path, c, can, here }: { model: DocsModel; path: string; c: SpecCondition; can: boolean; here: boolean }) {
  const line = useRef<HTMLLIElement>(null)
  // 글이 길어도 그 줄이 보이게 한 번 옮긴다
  useEffect(() => { if (here) line.current?.scrollIntoView({ block: 'center' }) }, [here])
  const sayPath = useContext(SayPath), [no, setNo] = useState(false), [words, setWords] = useState(''), { busy, mark } = useMark()
  const pick = { path, id: c.id, sum: c.sum }, picked = c.confirmed || c.rejected, unsure = unsureOf(c)
  const stuck = model.writes.some((w) => w.state === 'blocked' && w.path === path && w.did.includes('confirm'))
  const reject = async () => { if (words.trim() && !busy && await mark({ op: 'reject', ...pick, words }, t('「아님」으로 적었습니다', 'Written as not right'))) { setNo(false); setWords('') } }
  return <li ref={line} className="ad-check" data-say-item={c.id} data-ui="확인 항목 줄" data-ui-item={c.id} aria-current={here || undefined}>
    <div><b>{c.id}</b> {c.text}</div>
    {unsure && <div className="ad-line-sub" data-ui="확인 못 함">{t('다른 에이전트가 확인 못 함', 'Another agent could not check it')}: {unsure}</div>}
    {c.how && <div className="ad-line-sub" data-ui="해 보는 방법">{c.how.draft && <><Tag line dim>{t('초안', 'Draft')}</Tag> </>}{t('해 보기', 'Try')}: {c.how.text}</div>}
    {!c.how && !picked && <NoTry model={model} path={path} can={can} />}
    {c.claimed && !picked && <div className="ad-line-sub" data-ui="세지 않는 확인">{stuck ? t('누른 「확인함」의 PR이 막혀 아직 세지 않습니다. 위에서 막힌 것을 풀거나 다시 누릅니다', 'The pull request with your check is blocked, so it does not count yet. Fix it above or press again') : t('글에 「확인함」이 적혀 있지만 이 앱에서 누른 기록이 없어 세지 않습니다', 'The text says it is checked, but there is no record of the button in this app, so it does not count')}</div>}
    {picked && <div className="ad-line-sub" data-ui="고른 것">{c.confirmed ? `${t('확인함', 'Checked')} · ${c.confirmed}` : `${t('아님', 'Not right')}: ${c.rejected}`}</div>}
    {no && <>
      <ComposeBox focus fieldUi="아님 이유" value={words} onChange={setWords} placeholder={t('무엇이 다른지 한 줄', 'What is different, in one line')} onCancel={() => setNo(false)} send={{ onSend: () => void reject(), disabled: busy || !words.trim(), ui: '아님 보내기' }} />
      <PublicNote>{t('이 글은 공개되지 않습니다. 공개 명세에는 날짜와 「다름」만 적힙니다. 앱 안의 맡은 대화만 이 글을 받고, 앱 밖 에이전트에게는 가지 않습니다.', 'These words are not made public. The public spec shows only the date and that it differs. Only the conversation in the app that holds the work gets these words, not an agent outside the app.')}</PublicNote>
    </>}
    <div className="ad-btns">
      {can && sayPath && <><SayButton path={sayPath} at={{ item: c.id, part: t('확인할 것', 'To check'), quote: `${c.id}. ${c.text}`.slice(0, 160) }} /><span className="sp" /></>}
      {c.how?.to && <Button sm data-ui="해 볼 화면" href={c.how.to}>{t('화면 열기', 'Open the screen')}</Button>}
      {can && (picked ? <Button sm data-ui="다시 고르기" disabled={busy} onClick={() => void mark({ op: 'repick', ...pick }, t('고르기 전으로 되돌렸습니다', 'Your choice was taken back'))}>{t('다시 고르기', 'Choose again')}</Button>
        : !no && <><Button sm data-ui="아님" disabled={busy} onClick={() => setNo(true)}>{t('아님', 'Not right')}</Button><Button sm data-ui="확인함" disabled={busy} onClick={() => void mark({ op: 'confirm', ...pick }, t('확인함으로 적었습니다', 'Written as checked'))}>{t('확인함', 'Checked')}</Button></>)}
    </div>
    <ItemSays item={c.id} />
  </li>
}

const Talk = ({ c }: { c: AppDocCheck }) => c.chat && <TextButton sm onClick={() => go({ page: 'agent', id: c.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>

/** 해 보는 방법이 없는 조건: 에이전트에게 초안을 받는다 */
function NoTry({ model, path, can }: { model: DocsModel; path: string; can: boolean }) {
  const { busy, run } = useSend(), c = checkOn(model.checks, path, 'done')
  return <div className="ad-line-sub" data-ui="해 보는 방법 없음">{c?.state === 'running' ? <>{t('에이전트가 해 보는 방법을 적는 중입니다', 'An agent is writing how to try it')} <Talk c={c} /></>
    : <>{t('해 보는 방법이 적혀 있지 않습니다', 'How to try it is not written')}{c?.state === 'failed' && ` · ${t('초안을 받지 못했습니다', 'No draft was made')}: ${c.error}`} {can && <TextButton sm data-ui="방법 초안 받기" disabled={busy} onClick={() => void run(() => appDocsApi.check({ kind: 'done', path }))}>{t('초안 받기', 'Get a draft')}</TextButton>}</>}</div>
}

/** 만들지 않은 에이전트의 확인이 어디까지 왔나. 처음의 확인은 앱이 스스로 열고, 실패하면 사용자가 다시 시킨다 */
export function DoneCheck({ model, path, row, from }: { model: DocsModel; path: string; row: SpecRow | undefined; from: string | undefined }) {
  const { busy, run } = useSend(), c = checkOn(model.checks, path, 'done')
  if (!c || c.state === 'done' || from || !toReview(row?.spec).length) return null
  return <p className="muted" data-ui="완료의 확인">{c.state === 'running' ? <>{t('다른 에이전트가 완료 조건을 확인하는 중입니다', 'Another agent is checking the conditions')} <Talk c={c} /></>
    : <>{t('다른 에이전트가 완료 조건을 확인하지 못했습니다', 'Another agent could not check the conditions')}: {c.error} {model.editable && <TextButton data-ui="완료의 확인 다시" disabled={busy} onClick={() => void run(() => appDocsApi.check({ kind: 'done', path }))}>{t('다시 확인', 'Check again')}</TextButton>}</>}</p>
}

/** 글에 적혀 있지만 세지 않는 「맞음」: 앱이 연 확인 대화의 기록이 없다. 사용자의 「확인함」을 세지 않을 때(위 Line)와 같은 말이다 */
export function Uncounted({ model, path, spec }: { model: DocsModel; path: string; spec: SpecDoc }) {
  const ids = spec.unread || spec.archived || spec.moved ? [] : spec.conditions.list.filter((c) => c.review?.claimed && !c.reviewed).map((c) => c.id)
  if (!ids.length) return null
  const stuck = model.writes.some((w) => w.state === 'blocked' && w.path === path && w.did.includes('review'))
  return <p className="muted" data-ui="세지 않는 확인">{stuck ? t('확인한 결과를 적는 PR이 막혀 아직 세지 않습니다. 위에서 막힌 것을 풉니다', 'The pull request with the check results is blocked, so they do not count yet. Fix it above') : t('글에 「맞음」이 적혀 있지만 이 앱이 연 확인의 기록이 없어 세지 않습니다', 'The text says the condition holds, but there is no record of a check this app opened, so it does not count')}: {ids.join(' · ')}</p>
}

/** 근거 줄의 PR 번호와 파일을 링크로: 누르면 PR이나 그 파일이 열린다. 다른 줄은 그대로 둔다 */
export function evidenceLinks(body: string, model: DocsModel, repo: string | null | undefined): string {
  const file = (s: string) => /^[\w.@-]+(?:\/[\w.@-]+)+\.\w+$/.test(s)
  return body.replace(/^[ \t]+(?:[-*][ \t]+)?근거:.*$/gm, (line) => line.replace(/\[[^\]]*\]\([^)]*\)|`([^`]+)`|(^|[^\w&/])#(\d+)\b/g, (all, code: string | undefined, before: string | undefined, n: string | undefined) =>
    code ? (file(code) ? `[${code}](${href(model.routeOf(code))})` : all) : n && repo ? `${before}[#${n}](${repo}/pull/${n})` : all))
}
