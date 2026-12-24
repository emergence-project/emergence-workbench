import { useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { docHunks, sectionAt } from '@rw/core'
import { appDocsApi, type AppDocCheck, type AppDocWrite, type AppDocWriteBody, type AppDocWritten } from '../api'
import { flash } from '../flash'
import { monthDay } from '../format'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Button, TextButton } from '../parts/Button'
import { Empty } from '../parts/Empty'
import { qk } from '../queries'
import { go } from '../router'
import { Sec } from './docParts'
import { dropDraft, type DocDraft } from './drafts'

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

/** PR을 연 뒤의 길. 잠긴 글은 모두 고위험 목록에 있어 저절로 합쳐지지 않는다 (서버 highRisk.ts) */
export const mergeWords = (locked: boolean) => (locked ? t(', 검사가 통과하면 합치기 전 브리핑을 보고 합칩니다.', '. After the checks pass you read a briefing before it is merged.') : t(', 검사가 통과하면 자동으로 합쳐집니다.', '. It is merged when the checks pass.'))

/** 저장소에 적히는 말을 쓰는 칸마다 */
export const PublicNote = ({ children }: { children?: ReactNode }) => <p className="muted ad-public" data-ui="공개되는 글">{children ?? t('공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'This goes to a public repository. Do not write anything private.')}</p>

/** 뺀 줄과 더한 줄. 바뀐 곳마다 그 칸의 이름을 위에 적는다 */
export function Changes({ from, to, opts, name = t('변경사항', 'Changes'), ui = '변경사항' }: { from: string; to: string; opts: RenderOptions; name?: ReactNode; ui?: string }) {
  const hunks = useMemo(() => docHunks(from.replace(/\r$/gm, ''), to.replace(/\r$/gm, '')), [from, to])
  const line = (l: string, i: number, del: boolean) => l.trim() !== '' && <div key={i} className={del ? 'kcard-diff-del' : 'kcard-diff-add'}><span className="kcard-diff-sign" role="img" aria-label={del ? t('뺀 줄', 'Removed line') : t('더한 줄', 'Added line')}>{del ? '−' : '+'}</span><ObsidianMarkdown text={l.trim()} options={opts} /></div>
  return <Sec ui={ui} name={name} n={hunks.length}>
    {!hunks.length && <Empty>{t('변경사항이 없습니다', 'No changes')}</Empty>}
    {hunks.map((h) => { const where = h.add.length ? sectionAt(to, h.to) : sectionAt(from, h.at); return <div key={`${h.at}-${h.to}`} className="kcard-diff ad-hunk">{where && <div className="muted ad-hunk-at">{where}</div>}{h.del.map((l, i) => line(l, i, true))}{h.add.map((l, i) => line(l, i, false))}</div> })}
  </Sec>
}

/** 앞의 글과 지금 글을 견주는 화면: 승인이나 되돌리기가 듣지 않았을 때와 「바뀐 곳」 */
export interface Compare { from: string; to: string; note: string }

const Bar = ({ ui, children }: { ui: string; children: ReactNode }) => <div className="file-notice" data-ui={ui} role="status">{children}</div>
const PrLink = ({ w }: { w: AppDocWrite }) => w.pr && <TextButton href={w.pr.url} target="_blank" rel="noreferrer">{t('PR 보기 ›', 'View the PR ›')}</TextButton>
const ChatLink = ({ id }: { id: string }) => <TextButton data-ui="맡긴 대화" onClick={() => go({ page: 'agent', id })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>

/** 글 위의 띠: 고친 글이 어디까지 갔는지와 할 수 있는 것 */
export function WriteBar({ w, onCompare, onResume }: { w: AppDocWrite; onCompare(c: Compare): void; /** 그새 바뀐 글 위에 얹은 글을 편집기에서 잇는다 */ onResume(text: string, base: string): void }) {
  const { busy, run, write } = useSend()
  const drop = async () => {
    const r = await run(() => appDocsApi.act(w.id, 'drop'))
    if (r?.changed?.before != null && w.did.includes('save')) onResume(r.changed.before, r.changed.text)
  }
  const hand = async () => { const r = await run(() => appDocsApi.act(w.id, 'hand')); if (r?.chat) go({ page: 'agent', id: r.chat }) }
  const undo = async () => {
    const r = await write({ op: 'undo', id: w.id })
    if (r?.changed) onCompare({ from: r.changed.text, to: r.changed.before ?? r.changed.text, note: t('합친 뒤에 글이 또 바뀌어 바로 되돌리지 않았습니다. 되돌리면 아래처럼 바뀝니다. 필요한 곳만 직접 고칩니다.', 'The doc changed again after the merge, so it was not undone. Undoing would change it as below. Edit only what you need.') })
  }
  const approved = w.did.at(-1) === 'approve' || w.did.at(-1) === 'idea', did = approved ? t('승인했습니다', 'Approved') : t('저장했습니다', 'Saved')
  switch (w.state) {
    case 'queued': return <Bar ui="두었다가 보냄"><span>{did}. {t('GitHub에 닿지 못해 이 컴퓨터에 두었습니다. 연결되면 보냅니다.', 'GitHub cannot be reached, so it is kept on this computer and sent when the connection is back.')}</span></Bar>
    case 'opening': case 'waiting': return <Bar ui="합치는 중"><span>{w.chat ? t('에이전트가 이 글의 PR을 이어서 합니다.', 'An agent is carrying on with the pull request of this doc.')
      : approved ? t('승인했습니다. PR로 올려 합치는 중입니다. 합쳐질 때까지 다른 컴퓨터에는 앞의 상태가 보입니다.', 'Approved and being merged. Other computers show the earlier state until then.')
      : w.pr ? `${t('고친 글을 PR로 올렸습니다', 'The change is in a pull request')}${mergeWords(w.locked)} ${t('그 전까지 다른 곳에는 앞의 글이 보입니다.', 'Until then other places show the earlier text.')}`
      : t('저장했습니다. PR을 여는 중입니다.', 'Saved. Opening a pull request.')}</span>{w.chat && <ChatLink id={w.chat} />}<PrLink w={w} /></Bar>
    case 'briefing': return <Bar ui="합치기 전 브리핑"><span>{t('고위험 글이라 자동으로 합치지 않습니다. 바꾼 것 · 검토가 찾은 것 · 남은 위험을 읽고 정합니다.', 'This is a high-risk doc, so it is not merged by itself. Read what changed, what the review found and the remaining risk, then decide.')}</span>
      {w.chat ? <TextButton data-ui="브리핑 읽기" onClick={() => go({ page: 'agent', id: w.chat! })}>{t('브리핑 읽기 ›', 'Read the briefing ›')}</TextButton> : <TextButton data-ui="브리핑 받기" disabled={busy} onClick={() => void hand()}>{t('브리핑 받기 ›', 'Get a briefing ›')}</TextButton>}<PrLink w={w} />
      {!w.chat && <TextButton data-ui="버리기" disabled={busy} onClick={() => void drop()}>{t('버리기', 'Discard')}</TextButton>}</Bar>
    case 'blocked': return <Bar ui="막힌 PR"><span>{t('저장한 글을 합치지 못했습니다', 'The saved text could not be merged')}: {w.error} {t('쓴 글은 그대로 있습니다.', 'Your text is kept.')}</span>
      {w.chat ? <ChatLink id={w.chat} /> : <>
        {w.pr && <TextButton data-ui="막힌 PR 맡기기" disabled={busy} onClick={() => void hand()}>{t('에이전트에게 맡기기', 'Give to an agent')}</TextButton>}
        <TextButton data-ui="다시 보내기" disabled={busy} onClick={() => void run(() => appDocsApi.act(w.id, 'retry'))}>{t('다시 시도', 'Try again')}</TextButton>
        <TextButton data-ui="버리기" disabled={busy} onClick={() => void drop()}>{t('버리기', 'Discard')}</TextButton></>}<PrLink w={w} /></Bar>
    case 'changed': return w.did.includes('save')
      ? <Bar ui="그새 바뀜"><span>{t('글을 고치는 동안 main의 글이 바뀌어 보내지 않았습니다. 새 글 위에 내가 바꾼 곳을 얹어 이어서 고칩니다.', 'The doc on main changed while you were editing, so nothing was sent. Go on with your changes placed on the new text.')}</span><TextButton data-ui="이어서 고치기" disabled={busy} onClick={() => void drop()}>{t('이어서 수정 ›', 'Go on editing ›')}</TextButton></Bar>
      : <Bar ui="그새 바뀜"><span>{t('그새 main의 글이 바뀌어 보내지 않았습니다. 새 글을 읽고 다시 누릅니다.', 'The doc on main changed, so nothing was sent. Read the new text and press again.')}</span><TextButton data-ui="새 글 보기" disabled={busy} onClick={() => void drop()}>{t('새 글 보기', 'Show the new text')}</TextButton></Bar>
    case 'told': return <Bar ui="대화에 전함"><span>{t('이 글을 고치고 있는 대화에 적어 달라고 전했습니다.', 'The conversation that is editing this doc was asked to write it in.')}</span>{w.chat && <ChatLink id={w.chat} />}</Bar>
    case 'merged': return <Bar ui="합침"><span>{approved ? t('승인한 글을 합쳤습니다', 'The approved text is merged') : t('고친 글을 합쳤습니다', 'The change is merged')}. {t('이제 모든 곳에 이 글이 보입니다.', 'Every place now shows this text.')}</span><PrLink w={w} />{w.undo && <TextButton data-ui="되돌리기" disabled={busy} onClick={() => void undo()}>{t('되돌리기', 'Undo')}</TextButton>}</Bar>
  }
}

/** 말로 맡긴 고침이 어디까지 왔나 */
export function WordsBar({ c, onOpen }: { c: AppDocCheck; onOpen(): void }) {
  const { busy, run } = useSend()
  return <Bar ui="말로 맡긴 고침">
    <span>{c.state === 'running' ? t('바꿀 것을 에이전트에게 맡겼습니다. 고친 글을 만드는 중입니다.', 'An agent is drafting the change you asked for.') : c.state === 'done' ? t('에이전트가 고친 글을 만들었습니다. 승인해야 들어갑니다.', 'The agent drafted the change. It goes in only after you approve it.') : `${t('에이전트가 고친 글을 만들지 못했습니다', 'The agent could not draft the change')}: ${c.error}`}</span>
    {c.state === 'running' ? c.chat && <ChatLink id={c.chat} /> : <TextButton data-ui="고친 글 보기" onClick={onOpen}>{c.state === 'done' ? t('고친 글 보기 ›', 'See the change ›') : t('다시 말하기 ›', 'Say it again ›')}</TextButton>}
    {c.state !== 'done' && <TextButton data-ui="버리기" disabled={busy} onClick={() => void run(() => appDocsApi.dropCheck(c.id))}>{t('버리기', 'Discard')}</TextButton>}
  </Bar>
}

export const DraftBar = ({ d, onResume }: { d: DocDraft; onResume(): void }) => <Bar ui="고치다 만 글"><span>{t('고치다 만 글이 이 컴퓨터에 있습니다. 아직 저장하지 않았습니다.', 'An unfinished edit is on this computer. It is not saved yet.')}</span>
  <TextButton data-ui="이어서 고치기" onClick={onResume}>{t('이어서 수정 ›', 'Go on editing ›')}</TextButton><TextButton data-ui="버리기" onClick={() => dropDraft(d.path)}>{t('버리기', 'Discard')}</TextButton></Bar>

export function ChangedBar({ sections, before, now, onCompare }: { sections: string[]; before: string | null; now: string; onCompare(c: Compare): void }) {
  const names = sections.join(' · ')
  return <Bar ui="승인한 뒤 바뀜"><span>{t(`승인한 뒤 바뀐 칸: ${names}. 다시 승인하기 전에는 이 부분을 만들지 않습니다.`, `Changed after approval: ${names}. This part is not built until you approve it again.`)}</span>
    {before !== null && <TextButton data-ui="바뀐 곳 보기" onClick={() => onCompare({ from: before, to: now, note: t('− 줄은 승인한 때의 글이고 + 줄은 지금 글입니다.', 'Lines with − are from the approved text. Lines with + are the text now.') })}>{t('변경사항', 'Changes')}</TextButton>}</Bar>
}

/** 승인한 때와 길: 「승인」 칸의 첫 줄과 마지막 고침 줄에서 읽는다 */
export function approvalFacts(text: string, on: string | null): string {
  const fix = [...text.matchAll(/^고침: (\d{4}-\d{2}-\d{2}) · (.+?) · 사용자가 /gm)].at(-1), pressed = on !== null && new RegExp(`${on} 앱에서 「승인」 단추를 누름`).test(text)
  return [on ? monthDay(on) : t('날짜 없음', 'no date'), pressed ? t('앱의 단추', 'button in the app') : t('대화의 말', 'words in a conversation'), fix && `${t('수정', 'Edited')} ${monthDay(fix[1]!)}: ${fix[2]!}`].filter(Boolean).join(' · ')
}

/** 「승인」: 화면에 보인 글과 파일이 같을 때만 듣는다 */
export function ApproveButton({ path, from, hash, text, onCompare }: { path: string; from: string | undefined; hash: string | null; text: string; onCompare(c: Compare): void }) {
  const { busy, write } = useSend()
  const press = async () => {
    const r = hash && await write({ op: 'approve', path, hash, ...(from && { from }) })
    if (r && r.changed) onCompare({ from: text, to: r.changed.text, note: t('화면을 연 뒤 글이 바뀌어 승인하지 않았습니다. 변경사항을 읽고 다시 누릅니다.', 'The doc changed after you opened it, so it was not approved. Read the changes and press again.') })
    else if (r) flash(t('승인했습니다', 'Approved'))
  }
  return <Button sm primary data-ui="승인" disabled={busy || !hash} onClick={() => void press()}>{t('승인', 'Approve')}</Button>
}
