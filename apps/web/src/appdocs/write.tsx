import { useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { docHunks, pressedInApp, sectionAt, writtenFiles } from '@rw/core'
import { appDocsApi, type AppDocCheck, type AppDocWrite, type AppDocWriteBody, type AppDocWritten } from '../api'
import { flash } from '../flash'
import { monthDay } from '../format'
import { t } from '../i18n'
import { Button, TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { qk } from '../queries'
import { go } from '../router'
import { Sec } from './docParts'
import { discardDraft, type DocDraft } from './drafts'

/** 앱 문서에서 고치고 승인할 때 함께 쓰는 것 (명세 133 PR 5): 보내기 · 바뀐 곳 · 글 위의 띠 */

/** 보내고, 실패하면 알리고, 끝나면 앱 문서를 다시 읽는다 */
export function useSend() {
  const client = useQueryClient(), [busy, setBusy] = useState(false)
  const run = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true)
    try { return await f() } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }); return undefined } finally { setBusy(false); void client.invalidateQueries({ queryKey: qk.appDocs }); void client.invalidateQueries({ queryKey: qk.specClaims }) }
  }
  return { busy, run, write: (b: AppDocWriteBody): Promise<AppDocWritten | undefined> => run(() => appDocsApi.write(b)) }
}

/** PR을 연 뒤의 길. 고위험 글만 브리핑을 기다린다: 서버가 글마다 알려 준다 (highRisk.ts). 잠긴 글이 모두 고위험은 아니다 */
export const mergeWords = (highRisk: boolean) => (highRisk ? t(', 검사가 통과하면 합치기 전 브리핑을 보고 합칩니다.', '. After the checks pass you read a briefing before it is merged.') : t(', 검사가 통과하면 자동으로 합쳐집니다.', '. It is merged when the checks pass.'))

/** 승인한 뒤 바뀐 칸이 있는 글: 저장이 그 칸까지 승인한 것이 되지 않게, 승인은 따로 받는다 (서버 appDocsWrite.ts) */
export const noApproval = (words = false) => words ? t('승인한 뒤 바뀐 칸이 있어, 여기서는 이 수정만 승인합니다. 명세의 「진행 승인」은 따로 누릅니다.', 'Some sections changed after approval, so this approves only this edit. Press Approve to build on the spec separately.')
  : t('승인한 뒤 바뀐 칸이 있어, 저장해도 승인되지 않습니다. 「진행 승인」은 따로 누릅니다.', 'Some sections changed after approval, so saving does not approve them. Press Approve to build separately.')

/** 저장소에 적히는 말을 쓰는 칸마다 */
export const PublicNote = ({ children }: { children?: ReactNode }) => <p className="muted ad-public" data-ui="공개되는 글">{children ?? t('공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'This goes to a public repository. Do not write anything private.')}</p>

/** 눈에 보이지 않는 글자의 표시 */
const mark = (c: string) => (c === ' ' ? '·' : c === '\t' ? '→' : `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`)
/** 원문 한 줄을 그대로: 서식으로 그리면 링크의 주소나 들여쓰기가 바뀐 것이 보이지 않는다. 앞뒤의 빈칸과 보이지 않는 글자는 표시를 붙인다 */
export function RawLine({ text, del = false }: { text: string; del?: boolean }) {
  const parts = text.split(/(^[ \t]+|[ \t]+$|[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|(?! )\p{Zs})/u)
  return <div className={del ? 'kcard-diff-del' : 'kcard-diff-add'}><span className="kcard-diff-sign" role="img" aria-label={del ? t('뺀 줄', 'Removed line') : t('더한 줄', 'Added line')}>{del ? '−' : '+'}</span>
    <span className="mono ad-raw">{text === '' ? <span className="muted">{t('빈 줄', 'Empty line')}</span> : parts.map((p, i) => (i % 2 ? <span key={i} className="muted">{[...p].map(mark).join('')}</span> : p))}</span></div>
}
/** 뺀 줄과 더한 줄. 바뀐 곳마다 그 칸의 이름을 위에 적는다 */
export function Changes({ from, to, name = t('변경사항', 'Changes'), ui = '변경사항' }: { from: string; to: string; name?: ReactNode; ui?: string }) {
  const hunks = useMemo(() => docHunks(from.replace(/\r$/gm, ''), to.replace(/\r$/gm, '')), [from, to])
  // 줄 끝의 글자(CRLF)만 바뀐 줄은 위에서 같은 줄로 본다: 수로 알린다
  const ends = useMemo(() => { const n = (hs: typeof hunks) => hs.reduce((k, h) => k + h.add.length, 0); return n(docHunks(from, to)) - n(hunks) }, [from, to, hunks])
  return <Sec ui={ui} name={name} n={hunks.length}>
    {ends > 0 && <p className="muted">{t(`줄 끝의 글자만 바뀐 줄 ${ends}`, `Lines where only the line ending changed: ${ends}`)}</p>}
    {!hunks.length && !ends && <Empty>{t('변경사항이 없습니다', 'No changes')}</Empty>}
    {hunks.map((h) => { const where = h.add.length ? sectionAt(to, h.to) : sectionAt(from, h.at); return <div key={`${h.at}-${h.to}`} className="kcard-diff ad-hunk">{where && <div className="muted ad-hunk-at">{where}</div>}{h.del.map((l, i) => <RawLine key={i} text={l} del />)}{h.add.map((l, i) => <RawLine key={i} text={l} />)}</div> })}
  </Sec>
}

/** 앞의 글과 지금 글을 견주는 화면: 승인이나 되돌리기가 듣지 않았을 때와 「바뀐 곳」 */
export interface Compare { from: string; to: string; note: string }

const Bar = ({ ui, children }: { ui: string; children: ReactNode }) => <div className="file-notice" data-ui={ui} role="status">{children}</div>
const PrLink = ({ w }: { w: AppDocWrite }) => w.pr && <TextButton href={w.pr.url} target="_blank" rel="noreferrer">{t('PR 보기 ›', 'View the PR ›')}</TextButton>
const ChatLink = ({ id }: { id: string }) => <TextButton data-ui="맡긴 대화" onClick={() => go({ page: 'agent', id })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>

/** 완료의 확인에서 고른 것 (PR 2c) */
const MARKED: Record<string, string | undefined> = {
  confirm: t('확인함으로 적었습니다', 'Written as checked'), reject: t('「아님」으로 적었습니다', 'Written as not right'), repick: t('고르기 전으로 되돌렸습니다', 'Your choice was taken back'), reopen: t('다시 열었습니다', 'Opened again'),
}
/** 글 위의 띠: 고친 글이 어디까지 갔는지와 할 수 있는 것 */
export function WriteBar({ w, onCompare, onResume }: { w: AppDocWrite; onCompare(c: Compare): void; /** 보내지 못한 내 글을 편집기에서 잇는다 (새 글 위에 얹는 것은 편집기가 한다) */ onResume(text: string, base: string): void }) {
  const { busy, run, write } = useSend()
  const drop = async () => {
    const r = await run(() => appDocsApi.act(w.id, 'drop'))
    const mine = r?.changed?.mine
    if (mine && w.did.includes('save')) onResume(mine.text, mine.base)
    else if (mine) onCompare({ from: mine.base, to: mine.text, note: t('적지 못한 내용입니다. 새 글을 읽고 다시 누릅니다.', 'This was not written. Read the new text and press again.') })
  }
  const hand = async () => { const r = await run(() => appDocsApi.act(w.id, 'hand')); if (r?.chat) go({ page: 'agent', id: r.chat }) }
  const undo = async () => {
    const r = await write({ op: 'undo', id: w.id })
    if (r?.changed) onCompare({ from: r.changed.text, to: r.changed.before ?? r.changed.text, note: t('합친 뒤에 글이 또 바뀌어 바로 되돌리지 않았습니다. 되돌리면 아래처럼 바뀝니다. 필요한 곳만 직접 고칩니다.', 'The doc changed again after the merge, so it was not undone. Undoing would change it as below. Edit only what you need.') })
  }
  const last = w.did.at(-1), approved = last === 'approve' || last === 'idea', marked = MARKED[last ?? ''], did = approved ? t('승인했습니다', 'Approved') : marked ?? t('저장했습니다', 'Saved')
  // 어느 상태에서나 나가는 길이 있다 (시험: edit.test.tsx). 맡긴 대화의 PR은 버려도 닫지 않는다
  const discard = <TextButton data-ui="버리기" disabled={busy} title={w.chat && w.pr ? t('PR은 맡은 대화에 남습니다', 'The pull request stays with the conversation') : undefined} onClick={() => void drop()}>{t('버리기', 'Discard')}</TextButton>
  switch (w.state) {
    case 'queued': return <Bar ui="두었다가 보냄"><span>{did}. {t('GitHub에 닿지 못해 이 컴퓨터에 두었습니다. 연결되면 보냅니다.', 'GitHub cannot be reached, so it is kept on this computer and sent when the connection is back.')}</span>{discard}</Bar>
    case 'opening': case 'waiting': return <Bar ui="합치는 중"><span>{w.chat ? t('에이전트가 이 글의 PR을 이어서 합니다.', 'An agent is carrying on with the pull request of this doc.')
      : approved || marked ? `${did}. ${t('PR로 올려 합치는 중입니다. 합쳐질 때까지 다른 컴퓨터에는 앞의 상태가 보입니다.', 'It is being merged. Other computers show the earlier state until then.')}`
      : w.pr ? `${t('고친 글을 PR로 올렸습니다', 'The change is in a pull request')}${mergeWords(w.highRisk)} ${t('그 전까지 다른 곳에는 앞의 글이 보입니다.', 'Until then other places show the earlier text.')}`
      : t('저장했습니다. PR을 여는 중입니다.', 'Saved. Opening a pull request.')}</span>{w.chat && <ChatLink id={w.chat} />}<PrLink w={w} />{discard}</Bar>
    case 'briefing': return <Bar ui="합치기 전 브리핑"><span>{t('고위험 글이라 자동으로 합치지 않습니다. 바꾼 것 · 검토가 찾은 것 · 남은 위험을 읽고 정합니다.', 'This is a high-risk doc, so it is not merged by itself. Read what changed, what the review found and the remaining risk, then decide.')}</span>
      {w.chat ? <TextButton data-ui="브리핑 읽기" onClick={() => go({ page: 'agent', id: w.chat! })}>{t('브리핑 읽기 ›', 'Read the briefing ›')}</TextButton> : <TextButton data-ui="브리핑 받기" disabled={busy} onClick={() => void hand()}>{t('브리핑 받기 ›', 'Get a briefing ›')}</TextButton>}<PrLink w={w} />
      {discard}</Bar>
    case 'blocked': return <Bar ui="막힌 PR"><span>{t('저장한 글을 합치지 못했습니다', 'The saved text could not be merged')}: {w.error} {t('쓴 글은 그대로 있습니다.', 'Your text is kept.')}</span>
      {w.chat && <ChatLink id={w.chat} />}
        {w.pr && !w.chat && <TextButton data-ui="막힌 PR 맡기기" disabled={busy} onClick={() => void hand()}>{t('에이전트에게 맡기기', 'Give to an agent')}</TextButton>}
        <TextButton data-ui="다시 보내기" disabled={busy} onClick={() => void run(() => appDocsApi.act(w.id, 'retry'))}>{t('다시 시도', 'Try again')}</TextButton>
        {discard}<PrLink w={w} /></Bar>
    case 'changed': return w.did.includes('save')
      ? <Bar ui="그새 바뀜"><span>{w.error}. {t('쓴 글은 그대로 있습니다. 새 글 위에 내가 바꾼 곳을 얹어 이어서 고칩니다.', 'Your text is kept. Go on with your changes placed on the new text.')}</span><TextButton data-ui="이어서 고치기" disabled={busy} onClick={() => void drop()}>{t('이어서 수정 ›', 'Go on editing ›')}</TextButton><PrLink w={w} /></Bar>
      : <Bar ui="그새 바뀜"><span>{w.error}. {t('새 글을 읽고 다시 누릅니다.', 'Read the new text and press again.')}</span><TextButton data-ui="새 글 보기" disabled={busy} onClick={() => void drop()}>{t('새 글 보기', 'Show the new text')}</TextButton><PrLink w={w} /></Bar>
    case 'told': return <Bar ui="대화에 전함"><span>{!w.chat && w.from?.startsWith('pr:') ? (w.error ? t(`PR #${w.from.slice(3)}에 남길 답: ${w.error}`, `Answer for PR #${w.from.slice(3)}: ${w.error}`) : t(`답을 PR #${w.from.slice(3)}의 댓글로 남겼습니다. 앱 밖의 에이전트가 글에 적으면 이 줄이 사라집니다.`, `The answer was left on PR #${w.from.slice(3)} as a comment. This line goes away when the agent outside the app writes it into the doc.`)) : t('이 글을 고치고 있는 대화에 적어 달라고 전했습니다.', 'The conversation that is editing this doc was asked to write it in.')}</span>{w.chat && <ChatLink id={w.chat} />}{discard}</Bar>
    case 'merged': return <Bar ui="합침"><span>{approved ? t('승인한 글을 합쳤습니다', 'The approved text is merged') : t('고친 글을 합쳤습니다', 'The change is merged')}. {t('이제 모든 곳에 이 글이 보입니다.', 'Every place now shows this text.')}</span><PrLink w={w} />{w.undo && <TextButton data-ui="되돌리기" disabled={busy} onClick={() => void undo()}>{t('되돌리기', 'Undo')}</TextButton>}</Bar>
  }
}

/** 말로 맡긴 고침이 어디까지 왔나 */
export function WordsBar({ c, onOpen }: { c: AppDocCheck; onOpen(): void }) {
  // 바꿀 곳 없이 끝났으면 질문에 답만 한 것이다
  const { busy, run } = useSend(), told = c.state === 'done' && !c.files.length
  return <Bar ui="말로 맡긴 고침">
    <span>{c.state === 'running' ? t('바꿀 것을 에이전트에게 맡겼습니다. 고친 글을 만드는 중입니다.', 'An agent is drafting the change you asked for.') : told ? t('에이전트가 질문에 답했습니다. 바뀌는 글은 없습니다.', 'The agent answered your question. No text changes.') : c.state === 'done' ? t('에이전트가 고친 글을 만들었습니다. 승인해야 들어갑니다.', 'The agent drafted the change. It goes in only after you approve it.') : `${t('에이전트가 고친 글을 만들지 못했습니다', 'The agent could not draft the change')}: ${c.error}`}</span>
    {c.state === 'running' ? c.chat && <ChatLink id={c.chat} /> : <TextButton data-ui="고친 글 보기" onClick={onOpen}>{told ? t('답 보기 ›', 'See the answer ›') : c.state === 'done' ? t('고친 글 보기 ›', 'See the change ›') : t('다시 말하기 ›', 'Say it again ›')}</TextButton>}
    {(c.state !== 'done' || told) && <TextButton data-ui="버리기" disabled={busy} onClick={() => void run(() => appDocsApi.dropCheck(c.id))}>{told ? t('닫기', 'Close') : t('버리기', 'Discard')}</TextButton>}
  </Bar>
}

export const DraftBar = ({ d, onResume }: { d: DocDraft; onResume(): void }) => <Bar ui="고치다 만 글"><span>{t('고치다 만 글이 이 컴퓨터에 있습니다. 아직 저장하지 않았습니다.', 'An unfinished edit is on this computer. It is not saved yet.')}</span>
  <TextButton data-ui="이어서 고치기" onClick={onResume}>{t('이어서 수정 ›', 'Go on editing ›')}</TextButton><TextButton data-ui="버리기" onClick={() => discardDraft(d.path)}>{t('버리기', 'Discard')}</TextButton></Bar>

/** 변경사항을 연 단추가 그 자리에서 「글로 돌아가기」가 된다 */
export function ChangedBar({ sections, before, now, open, onCompare, onBack }: { sections: string[]; before: string | null; now: string; /** 이 줄에서 연 변경사항을 보는 중 */ open: boolean; onCompare(c: Compare): void; onBack(): void }) {
  const names = sections.join(' · ')
  return <Bar ui="승인한 뒤 바뀜"><span>{t(`승인한 뒤 바뀐 칸: ${names}. 다시 승인하기 전에는 이 부분을 만들지 않습니다.`, `Changed after approval: ${names}. This part is not built until you approve it again.`)}</span>
    {before === null && <span>{t('승인한 때의 글을 읽지 못해 무엇이 바뀌었는지 보일 수 없습니다.', 'The approved text could not be read, so the changes cannot be shown.')}</span>}
    {before !== null && <TextButton data-ui="바뀐 곳 보기" onClick={() => (open ? onBack() : onCompare({ from: before, to: now, note: t('− 줄은 승인한 때의 글이고 + 줄은 지금 글입니다.', 'Lines with − are from the approved text. Lines with + are the text now.') }))}>{open ? backWords() : t('변경사항', 'Changes')}</TextButton>}</Bar>
}

const backWords = () => t('글로 돌아가기', 'Back to the doc')
/** 누른 단추 없이 열린 변경사항(승인이나 되돌리기가 듣지 않았을 때)에서 돌아가는 줄. 위의 줄과 같은 자리라 내려도 보인다 */
export const CompareBar = ({ note, onBack }: { note: string; onBack(): void }) => <Bar ui="변경사항 알림"><span>{note}</span><TextButton data-ui="글로 돌아가기" onClick={onBack}>{backWords()}</TextButton></Bar>

/** 승인한 때와 길: 「승인」 칸의 첫 줄과 마지막 고침 줄에서 읽는다 */
export function approvalFacts(text: string, on: string | null): string {
  const fix = [...text.matchAll(/^고침: (\d{4}-\d{2}-\d{2}) · (.+?) · 사용자가 /gm)].at(-1)
  return [on ? monthDay(on) : t('날짜 없음', 'no date'), pressedInApp(text) ? t('앱의 단추', 'button in the app') : t('대화의 말', 'words in a conversation'), fix && `${t('수정', 'Edited')} ${monthDay(fix[1]!)}: ${fix[2]!}`].filter(Boolean).join(' · ')
}

/** 「앱에서 승인」 아래에 적는 말: 누르면 어느 파일이 어떻게 달라지나 (늘 묻는 것은 specMerge.ts의 OPEN_AREAS 밖이다) */
export function againNote(text: string): string {
  const files = writtenFiles(text).map((p) => p.replace(/^.*\//, '')).join(' · ')
  return t(`이 명세의 고위험 파일(${files}) 변경을, 검토와 검사를 통과하면 묻지 않고 합칩니다. 허락 · 격리 · 합치기 · 비밀번호 · CI 파일은 그래도 묻습니다.`, `Changes to the high-risk files of this spec (${files}) are merged without asking once the review and checks pass. Permission, isolation, merge, password and CI files still ask.`)
}

/** 명세는 「진행 승인」, 목표는 「승인」: 화면에 보인 글과 파일이 같을 때만 듣는다. 명세의 승인은 만들기 전에 누르고, 만든 뒤에는 「확인함」이다 (12/26 사용자 결정) */
export function ApproveButton({ path, from, hash, text, again, onCompare, before = (go) => go() }: { /** 승인하기 전에 묻는 것: 보내지 않은 의견 (SayParts.tsx) */ before?: (go: () => void) => void; /** 말로 승인한 명세를 앱에서 한 번 더 승인한다 */ again?: boolean; path: string; from: string | undefined; hash: string | null; text: string; onCompare(c: Compare): void }) {
  const { busy, write } = useSend(), spec = path.startsWith('.agents/specs/')
  const press = async () => {
    const r = hash && await write({ op: 'approve', path, hash, ...(from && { from }) })
    if (r && r.changed) onCompare({ from: text, to: r.changed.text, note: t('화면을 연 뒤 글이 바뀌어 승인하지 않았습니다. 변경사항을 읽고 다시 누릅니다.', 'The doc changed after you opened it, so it was not approved. Read the changes and press again.') })
    else if (r) flash(t('승인했습니다', 'Approved'))
  }
  if (again) return <Button data-ui="앱에서 승인" disabled={busy || !hash} onClick={() => before(() => void press())}>{t('앱에서 승인', 'Approve in the app')}</Button>
  return <Button primary className="tip-end" data-ui="승인" data-tip={spec ? t('이대로 만들어도 됨. 만든 뒤에는 「확인할 것」에서 「확인함」을 누릅니다', 'OK to build as written. After it is built, press Checked under To check') : t('승인 = 이대로 만들어도 됨', 'Approve = OK to build as written')} disabled={busy || !hash} onClick={() => before(() => void press())}>{spec ? t('진행 승인', 'Approve to build') : t('승인', 'Approve')}</Button>
}
