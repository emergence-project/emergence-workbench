// 피드백 화면 머리줄 오른쪽: 자동 처리 스위치, ⋯ 메뉴(피드백 파일로 보내기 · 가져오기, GitHub 이슈로 보내기), 관리자에게 보내기 (FeedbackPage.tsx에서 나눔)
import { useRef, useState } from 'react'
import { flash } from './flash'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type FeedbackItem } from './api'
import type { FeedbackToday } from '@rw/core/contract/feedback'
import { Dialog } from './parts/Dialog'
import { feedbackSummary, feedbackWhen, ISSUE_URL_MAX, issueDraft, issueUrl, type Hidden, type IssueDraft, type IssueItem } from './feedbackFormat'
import { feedbackKindName as kindName } from './feedbackTags'
import { go } from './router'
import { HERE, t } from './i18n'
import { qk } from './queries'
import { uiShown } from './uiNames'
import { agentChatsApi } from './api/agentChats'
import { Button, TextButton } from './parts/Button'

/** 띠의 수 · 등록 버튼과 같은 키 (FeedbackPage.tsx) */
const FEEDBACK_STATE = [...qk.feedback, 'state'] as const
const keyOf = (e: FeedbackItem) => `${e.source ?? ''} ${e.date} ${e.time} ${e.target} ${e.n}`
const kindOf = (e: FeedbackItem): string => e.status?.kind ?? e.kind

/**
 * 개인 저장소도 중계도 없는 앱(앱을 받아 쓰는 다른 사람, 12/12 공개 준비 2번 「바깥 사용자는 끄기」): 피드백은 GitHub 이슈로 보낸다.
 * 그때는 「GitHub 이슈로 보내기」를 ⋯ 안이 아니라 머리줄에 단추로 둔다 (「관리자에게 보내기」가 있던 자리)
 */
const issuesFirst = (s: FeedbackToday | undefined): s is FeedbackToday & { issues: string } => !!s && s.enabled && !s.publishable && !s.relay && !!s.issues

/** 이 컴퓨터의 창 크기 · 운영체제 (이슈의 환경 칸) */
const environmentNow = () => `${navigator.platform} · ${innerWidth}×${innerHeight}`

/**
 * 바깥 사용자 앱(issuesFirst)이면 새 이슈 주소, 아니면 null. 에이전트 대화의 피드백 카드가 「GitHub에 올리기」를 보일지 정한다 (AgentFeedbackCard.tsx)
 */
export function useIssueBase(): string | null {
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  return issuesFirst(state.data) ? state.data.issues : null
}

/** 카드 · 화면의 피드백 하나를 이슈 초안의 항목으로 */
export function issueItemOf(e: { date: string; time: string; kind: string; text: string; target: string; route?: string; version?: string }): IssueItem {
  return { date: e.date, time: e.time, kind: kindName(e.kind), text: e.text, area: uiShown(e.target), ...(e.route && { route: e.route }), ...(e.version && { version: e.version }) }
}
/** 대화의 피드백 카드 글 하나로 만든 이슈 초안 (아직 피드백 파일에 없으니 지금 시각) */
export function cardIssueDraft(base: string, fb: { kind: string; target: string; text: string }): IssueDraft {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return issueDraft(base, [issueItemOf({ date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`, time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, ...fb })], environmentNow())
}

const hiddenText = (h: Hidden): string => [
  h.key && t(`열쇠 ${h.key}`, `${h.key} key${h.key > 1 ? 's' : ''}`),
  h.path && t(`경로 ${h.path}`, `${h.path} path${h.path > 1 ? 's' : ''}`),
  h.email && t(`메일 주소 ${h.email}`, `${h.email} email address${h.email > 1 ? 'es' : ''}`),
].filter(Boolean).join(' · ')

/**
 * GitHub에 올릴 글 확인 (12/12 사용자 결정 「브라우저로 열기」): 올리기 전에 미리 채울 글 전부를 보이고 고치게 한다.
 * 열쇠 · 경로 · 메일 주소는 초안에서 이미 가렸고(feedbackFormat.ts hideSecrets), 무엇을 가렸는지 알린다. 연구 내용은 앱이 가려내지 못해 사용자에게 보라고 적는다.
 * 「GitHub에 올리기」는 이 글을 채운 새 이슈 화면을 브라우저에 연다. 앱은 GitHub 로그인을 다루지 않는다: 로그인과 올리기는 GitHub에서 한다.
 * 주소가 길어 열리지 않을 글이면 단추를 막고 줄이라고 알린다
 */
export function IssueConfirm({ base, draft, onBack, onClose, onSent }: { base: string; draft: IssueDraft; onBack?(): void; onClose(): void; onSent?(): void }) {
  const [title, setTitle] = useState(draft.fields.title)
  const [what, setWhat] = useState(draft.fields.what)
  const fields = { ...draft.fields, title: title.trim(), what: what.trim() }
  const url = issueUrl(base, fields)
  const tooLong = url.length > ISSUE_URL_MAX
  const hidden = hiddenText(draft.hidden)
  const send = () => { window.open(url, '_blank', 'noopener'); onSent?.(); onClose() }
  return <Dialog title={t('GitHub에 올릴 글', 'Text to post on GitHub')} wide onClose={onClose}
    footer={<>
      {tooLong && <span className="error-text fbi-cut">{t('글이 길어 GitHub 주소에 들어가지 않습니다. 본문을 줄이세요', 'Too long for the GitHub address. Shorten the text')}</span>}
      <span className="sp" />
      <Button onClick={onBack ?? onClose}>{onBack ? t('뒤로', 'Back') : t('취소', 'Cancel')}</Button>
      <Button primary data-ui="GitHub 이슈 올리기" disabled={!fields.title || !fields.what || tooLong} onClick={send}>{t('GitHub에 올리기', 'Post to GitHub')}</Button>
    </>}>
    <p className="muted fbi-help">{t('이슈는 누구나 봅니다. 연구 내용(노트 글 · 프로젝트 이름 · 원고)이 있으면 지우세요. 「GitHub에 올리기」를 누르면 이 글을 채운 이슈 쓰기 화면이 브라우저에 열리고, 로그인과 올리기는 GitHub에서 합니다.', 'Issues are public. Remove any research content (note text, project names, manuscripts). "Post to GitHub" opens the issue form filled with this text in your browser; you sign in and post on GitHub.')}</p>
    {hidden && <p className="fbi-help fbi-hidden" data-ui="가린 것 알림">{t(`가린 것: ${hidden}. 그 자리에는 [hidden: …]이 남습니다. 꼭 필요하면 직접 다시 쓰세요.`, `Hidden: ${hidden}, shown as [hidden: …]. Write it back yourself only if it is really needed.`)}</p>}
    <label className="field"><span>{t('제목', 'Title')}</span>
      <input value={title} maxLength={200} data-ui="이슈 제목" onChange={(e) => setTitle(e.target.value)} />
    </label>
    <label className="field"><span>{t('본문', 'Text')}</span>
      <textarea rows={10} value={what} data-ui="이슈 본문" onChange={(e) => setWhat(e.target.value)} />
    </label>
    <dl className="fbi-fields" data-ui="함께 채우는 칸">
      {fields.area && <><dt>{t('화면 부위', 'Screen part')}</dt><dd>{fields.area}</dd></>}
      {fields.version && <><dt>{t('앱 버전', 'App version')}</dt><dd>{fields.version}</dd></>}
      <dt>{t('환경', 'Environment')}</dt><dd>{fields.environment}</dd>
    </dl>
  </Dialog>
}

/**
 * 모아서 GitHub 이슈로 보내기 (10/22 사용자: 항목마다 보내지 않고 등록해 두었다가 한 번에).
 * 앱 폴더가 공개 저장소를 가리켜 새 이슈 주소가 있을 때만 ⋯ 메뉴에 있다(12/2). 지금 거른 목록에서 고르고, 다음 창에서 올릴 글 전부를 보고 고친 뒤 GitHub에 올린다(12/12, IssueConfirm)
 */
function IssueDialog({ list, base, onClose }: { list: FeedbackItem[]; base: string; onClose(): void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [review, setReview] = useState<IssueDraft | null>(null)
  const rows = [...list].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`) || b.n - a.n)
  const chosen = rows.filter((e) => picked.has(keyOf(e))).reverse()
  const draft = chosen.length ? issueDraft(base, chosen.map((e) => issueItemOf({ date: e.date, time: e.time, kind: kindOf(e), text: e.status?.clean ?? e.text, target: e.target, ...(e.route && { route: e.route }), ...(e.version && { version: e.version }) })), environmentNow()) : null
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n })
  if (review) return <IssueConfirm base={base} draft={review} onBack={() => setReview(null)} onClose={onClose} />
  return <Dialog title={t('GitHub 이슈로 보내기', 'Send as GitHub issue')} ui="GitHub 이슈로 보내기" wide onClose={onClose}
    footer={<>
      {draft && draft.included < chosen.length && <span className="muted fbi-cut">{t(`주소가 길어 앞의 ${draft.included}개만 넣습니다`, `Only the first ${draft.included} fit in the address`)}</span>}
      <span className="sp" />
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary data-ui="올릴 글 보기" disabled={!draft} onClick={() => setReview(draft)}>{t(`올릴 글 보기 · ${chosen.length}`, `Review text · ${chosen.length}`)}</Button>
    </>}>
    <p className="muted fbi-help">{t('고른 피드백을 공개 저장소의 버그 양식 하나에 차례로 적습니다. 다음 창에서 올릴 글 전부를 보고 고칩니다. 그림은 넣지 않으니 필요하면 GitHub에서 붙이세요.', 'The picked feedback is written in order into one bug form of the public repository. The next window shows the whole text to check and edit. Pictures are not included; attach them on GitHub if needed.')}</p>
    <div className="fbi-all">
      <TextButton onClick={() => setPicked(picked.size === rows.length ? new Set() : new Set(rows.map(keyOf)))}>{picked.size === rows.length ? t('선택 해제', 'Unpick all') : t('모두 고르기', 'Pick all')}</TextButton>
      <span className="muted">{t(`${rows.length}개 중 ${picked.size}개`, `${picked.size} of ${rows.length}`)}</span>
    </div>
    <ul className="fbi-list" data-ui="보낼 피드백 목록">
      {rows.map((e) => { const k = keyOf(e); return (
        <li key={k}><label className="fbi-row">
          <input type="checkbox" checked={picked.has(k)} onChange={() => toggle(k)} />
          <span className="mono muted">{feedbackWhen(e.date, e.time)}</span>
          <span className="fbi-text">{feedbackSummary(e.status?.clean ?? e.text)}</span>
        </label></li>
      ) })}
    </ul>
  </Dialog>
}

/**
 * 머리줄 오른쪽 ⋯ 메뉴 (12/2 시안 1절): 피드백 파일로 보내기 · 가져오기, GitHub 이슈로 보내기, 보내는 이름 넣기.
 * 피드백 파일로 주고받기 (11/8 "친구의 피드백도 관리자인 나는 볼 수 있게"): GitHub 없이 쓰는 사람은 남긴 피드백을 한 파일로 만들어 카카오톡 · 메일로 보내고,
 * 관리자(피드백을 GitHub에 등록하는 앱)는 그 파일을 가져와 이 목록에서 함께 본다. 받은 항목은 남긴 이 칸에 보낸 사람 이름이 보인다. 결과는 화면 아래 알림으로
 */
export function FeedbackMore({ list }: { list: FeedbackItem[] }) {
  const client = useQueryClient()
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState(false)
  const s = state.data
  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    try { flash(await work()) } catch (e) { flash(e instanceof Error ? e.message : String(e), undefined, { error: true }) } finally { setBusy(false) }
  }
  const send = () => run(async () => {
    const r = await api.exportFeedback()
    return t(`${r.count}개를 파일로 만들었습니다: ${r.file} — 카카오톡이나 메일로 관리자에게 보내 주세요`, `Saved ${r.count} items to ${r.file}. Send this file to the app's maintainer by message or email`)
  })
  const take = (file: File) => run(async () => {
    let body: unknown
    try { body = JSON.parse(await file.text()) } catch { throw new Error(t('피드백 파일(.json)이 아닙니다', 'Not a feedback file (.json)')) }
    const r = await api.importFeedback(body)
    void client.invalidateQueries({ queryKey: qk.feedback })
    return t(`${r.from}의 피드백 ${r.count}개를 가져왔습니다`, `Imported ${r.count} feedback items from ${r.from}`)
  })
  const items: MoreItem[] = []
  if (s?.enabled) {
    if (s.publishable) items.push({ label: busy ? t('가져오는 중…', 'Importing…') : t('피드백 파일 가져오기', 'Import feedback file'), ui: '피드백 가져오기', disabled: busy, onClick: () => input.current?.click() })
    else if (!s.relay || s.relay.error) items.push({ label: busy ? t('만드는 중…', 'Saving…') : t('피드백 파일로 보내기', 'Send as file'), ...(!s.relay && { desc: t('한 파일로 만들어 메일 등으로 건넵니다', 'Makes one file to pass on by email or message') }), ui: '피드백 파일로 보내기', disabled: busy, onClick: () => void send() })
    // 내 이름도 GitHub 로그인도 없으면 컴퓨터 사용자 이름(윈도우는 흔히 USER)으로 가니, 이름을 넣으라고 알린다 (11/9)
    if (s.relay && !s.relay.named) items.push({ label: t(`보내는 이름: ${s.relay.from}`, `Sending as: ${s.relay.from}`), desc: t('계정에서 내 이름 넣기', 'Add your name in Account'), ui: '보내는 이름', onClick: () => go({ page: 'account' }) })
  }
  if (s?.issues && !issuesFirst(s)) items.push({ label: t('GitHub 이슈로 보내기', 'Send as GitHub issue'), ui: 'GitHub 이슈로 보내기', divider: items.length > 0, onClick: () => setIssue(true) })
  if (!items.length) return null
  return <>
    <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void take(f) }} />
    <MoreMenu pop items={items} ui="피드백 더 보기" />
    {issue && s?.issues && <IssueDialog list={list} base={s.issues} onClose={() => setIssue(false)} />}
  </>
}

/** 「GitHub 이슈로 보내기」 단추: 개인 저장소도 중계도 없는 앱의 머리줄에 (issuesFirst). 누르면 ⋯의 것과 같은 상자 */
export function IssueButton({ list }: { list: FeedbackItem[] }) {
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  const [open, setOpen] = useState(false)
  const s = state.data
  if (!issuesFirst(s)) return null
  return <>
    <Button primary data-ui="GitHub 이슈로 보내기" disabled={!list.length} title={t('고른 피드백을 이 앱의 공개 저장소에 이슈 초안으로 엽니다. 보내기는 GitHub에서 합니다', 'Opens the picked feedback as an issue draft on this app\'s public repository. You send it on GitHub')} onClick={() => setOpen(true)}>{t('GitHub 이슈로 보내기', 'Send as GitHub issue')}</Button>
    {open && <IssueDialog list={list} base={s.issues} onClose={() => setOpen(false)} />}
  </>
}

/**
 * 「관리자에게 보내기 · n」 (11/27): 중계로 보내는 컴퓨터에서, 보낼 것이 있으면 머리줄 오른쪽에 (⋯ 안에 숨기지 않는다: 수가 보여야 한다)
 */
export function RelayButton() {
  const client = useQueryClient()
  const state = useQuery({ queryKey: FEEDBACK_STATE, queryFn: () => api.feedbackState() })
  const [busy, setBusy] = useState(false)
  const relay = state.data?.enabled ? state.data.relay : null
  if (!relay) return null
  const send = () => {
    setBusy(true)
    api.relayFeedback().then((r) => { void client.invalidateQueries({ queryKey: qk.feedback }); flash(r.message) }, (e: Error) => flash(e.message, undefined, { error: true })).finally(() => setBusy(false))
  }
  return <>
    {relay.error && <span className="fbp-file-note error-text" data-ui="피드백 파일 결과">{relay.error}</span>}
    <Button primary={relay.pending > 0} data-ui="관리자에게 보내기" disabled={busy || !relay.pending}
      title={!relay.pending ? t('남긴 피드백을 모두 관리자에게 보냈습니다', 'All your feedback has been sent to the maintainer')
        : relay.auto ? t('남긴 피드백은 잠시 뒤 자동으로 관리자에게 갑니다. 지금 바로 보내려면 누르세요', 'Feedback goes to the maintainer automatically shortly after you leave it. Click to send now')
          : t('누르면 남긴 피드백(글 · 그림)과 보내는 이름이 관리자의 서버로 갑니다. 누르기 전에는 아무것도 보내지 않고, 한 번 보낸 뒤로는 설정 › 동기화의 기록 올리기 주기에 따라 자동으로 보냅니다(수동이면 이 버튼으로만)', 'Click to send your feedback (text and pictures) and the sending name to the maintainer\'s server. Nothing is sent before you click; after the first time, new feedback is sent automatically on the Push records interval in Settings › Sync (with Manual, only with this button)')}
      onClick={send}>
      {busy ? t('보내는 중…', 'Sending…') : relay.pending ? `${t('관리자에게 보내기', 'Send to maintainer')} · ${relay.pending}` : t('모두 보냄', 'All sent')}
    </Button>
  </>
}

/**
 * 「자동 처리」 스위치 (11/20 시안 4절, 11/19 22:32 제안 "On/off 디자인이 조금 더 깔끔하면" · 10:55 코멘트 "자동 처리 모드"):
 * 설정 › 에이전트 › 앱 피드백 「맡기기」와 같은 값. 켬 = 자동(instant), 끔 = 누를 때(설정에서 끔이면 꺼진 채로 보이고, 끄기를 눌러도 끔을 그대로 둔다).
 * 앱 저장소가 있는 맥에서만 보인다. 클라우드에서 처리가 켜져 있어도 끄고 켤 수 있다: 클라우드 루틴이 맡은 항목만 건너뛴다 (11/20).
 * 서버로 정한 컴퓨터가 따로 있으면 (11/20) 서버의 값을 읽고 바꾸고, 피드백은 서버에서 맡는다 (설정 › 기기 관리의 「피드백 돕기」를 켠 맥은 넘치는 것을 돕는다, 11/23). 서버에 닿지 않으면 스위치 옆에 그렇다고 보이고 바꿀 수 없다.
 * 예전(11/19)에는 「바로 맡기기 끄기 · 켜기」 두 칸 고르기였다. data-ui 이름은 피드백 기록과 맞추려고 그대로 둔다.
 */
export function InstantToggle() {
  const client = useQueryClient()
  const list = useQuery({ queryKey: qk.agentChatList(), queryFn: () => agentChatsApi.list() })
  const settings = useQuery({ queryKey: qk.agentSettings, queryFn: api.agentSettings, staleTime: 5 * 60_000 })
  const cloud = useQuery({ queryKey: qk.feedbackCloud, queryFn: () => api.feedbackCloud() })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!list.data?.app || !settings.data) return null
  const on = settings.data.feedback === 'instant'
  const cloudOn = cloud.data?.enabled === true
  const set = (next: boolean) => {
    setBusy(true); setError(null)
    api.saveAgentSettings({ feedback: next ? 'instant' : settings.data.feedback === 'off' ? 'off' : 'manual' })
      .then((v) => client.setQueryData(qk.agentSettings, v))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  const place = settings.data.place
  const where = place ? t(`서버(${place.server})의 Claude가`, `Claude on the server (${place.server})`) : t(`${HERE.ko}의 Claude가`, `Claude on ${HERE.en}`)
  const shown = error ?? place?.error ?? null
  // 피드백 돕기를 켠 맥 (11/23 안 A): 서버의 자리가 차면 넘치는 것을 이 맥이 맡는다
  const helps = place && settings.data.helper > 0 ? t(`. 서버가 차면 ${HERE.ko}도 ${settings.data.helper}개까지 돕기`, `. When the server is full, ${HERE.en} helps with up to ${settings.data.helper}`) : ''
  const tip = shown ?? (cloudOn ? t(`${where} 바로 처리 (클라우드가 맡은 것은 빼고)${helps}`, `${where} handles it right away (except what the cloud claimed)${helps}`) : t(`${where} 바로 처리${helps}`, `${where} handles it right away${helps}`))
  return (
    <span className="fbp-pick fbp-auto tip-end" data-ui="바로 맡기기" data-tip={tip}>
      <span id="fbp-auto-label">{t('자동 처리', 'Auto handling')}</span>
      <button type="button" role="switch" className="switch" aria-labelledby="fbp-auto-label" aria-checked={on} disabled={busy || !!place?.error} onClick={() => set(!on)} />
      {shown && <span className="error-text">{place?.error && !error ? t(`서버(${place.server})에 닿지 않음`, `Server (${place.server}) unreachable`) : shown}</span>}
    </span>
  )
}
