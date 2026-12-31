// 시작하기의 실제 화면 안내 (12/2 공개 배포 준비 PR C, 사용자 결정 「안 A의 시작하기 쪽 + 안 B의 안내 카드」).
// 시작하기 쪽(Tutorial.tsx)의 단계 버튼이 실제 화면으로 데려가면, 여기의 안내 카드가 누를 곳을 「여기」 테두리로 두르고 무엇을 할지 적는다.
// 단계를 마치면 시작하기 쪽으로 돌아가 그 줄이 「됨」이 된다. 화면 파일은 고치지 않고 data-ui 이름으로만 누를 곳을 찾는다.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { type AgentKind, agentChatsApi, tutorialApi, type TutorialView } from './api'
import { openRecordsSidebar } from './commentStore'
import { flash } from './flash'
import { t } from './i18n'
import { qk, queryClient } from './queries'
import { recordOpenKey, setRecordOpen } from './recordFold'
import { ANYWHERE, openChatInSidebar } from './agentPanelOpen'

import { go, useRoute, type Route } from './router'
import { Button, TextButton } from './parts/Button'

export type TutorialStep = 'login' | 'tour' | 'ask'
const STEPS: TutorialStep[] = ['login', 'tour', 'ask']
/** ③의 기다림: 이 맥에서 잰 값(12/2, 같은 질문 다섯 번: git 폴더 12–14초, git이 아닌 폴더 16초)을 넉넉히 */
export const ANSWER_WITHIN_S = 20

// ---------- 지금 실제 화면에서 하고 있는 단계 (이 창에만, 새로 고침에도 남게) ----------
const KEY = 'rw-tutorial-step'
const listeners = new Set<() => void>()
let current: TutorialStep | null = (() => { try { const v = sessionStorage.getItem(KEY); return STEPS.find((s) => s === v) ?? null } catch { return null } })()
function setStep(s: TutorialStep | null): void {
  current = s
  try { if (s) sessionStorage.setItem(KEY, s); else sessionStorage.removeItem(KEY) } catch { /* 기억하지 못해도 이번 화면에서는 이어 간다 */ }
  for (const l of listeners) l()
}
export function useTutorialStep(): TutorialStep | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => current)
}

/** 시작하기의 진행 (서버). 도는 단계가 있으면 자주 다시 받는다 */
export function useTutorial(poll = false) {
  return useQuery({ queryKey: qk.tutorial, queryFn: tutorialApi.get, refetchInterval: poll ? 2000 : false })
}

const tourTurnKey = 'rw-tour-turn'
const visitedKey = 'rw-tour-visited'
export function visitedScreens(): string[] {
  try { return sessionStorage.getItem(visitedKey)?.split(' ') ?? [] } catch { return [] }
}
export function clearTour(reset = true) {
  if (reset) try { sessionStorage.removeItem(visitedKey) } catch { /* storage disabled */ }
  try { sessionStorage.removeItem(tourTurnKey); localStorage.removeItem('rw-tour-v2') } catch { /* storage disabled */ }
}
export function pendingTurn() {
  try { return sessionStorage.getItem(tourTurnKey) } catch { return null }
}

export function saveTourProgress(visited: string[]) {
  try { sessionStorage.setItem(visitedKey, visited.join(' ')) } catch { /* storage disabled */ }
}
export function saveTourTurn(turn: string) {
  try { sessionStorage.setItem(tourTurnKey, turn) } catch { /* current window only */ }
}

export function useTutorialAgents(poll = false) {
  const kinds = useQuery({ queryKey: qk.agentKindsHere, queryFn: () => agentChatsApi.agents(true), staleTime: 0, refetchInterval: poll ? 3000 : false }).data
  return kinds
}

let loginTarget: AgentKind = 'claude-code'
export function openAgentLogin(id: AgentKind) {
  loginTarget = id
  setStep('login')
  go(LOGIN_ROUTE)
}
export const LOGIN_ROUTE: Route = { page: 'settings', part: 'agents', sub: 'accounts' }

export function startTour() {
  setStep('tour')
  go({ page: 'home' })
}

export async function finishTour(create: boolean, id?: string) {
  try {
    queryClient.setQueryData(qk.tutorial, await tutorialApi.state('done'))
    clearTour()
    setStep(null)
    if (create) go({ page: 'home', register: {} })
    else {
      // 마친 화면으로: 「중앙과 이어서 정하기」와 「홈으로」가 거기에만 있다. 홈으로 보내면 그 단추에 갈 길이 없었다
      go({ page: 'start' })
      if (id) openChatInSidebar(ANYWHERE, id)
    }
  } catch (e) { flash(String(e)) }
}

/** 건너뛰기: 시작하기를 끝내고(설정 › 앱 기본정보에서 다시 본다) 지금 화면에 머문다 */
export async function skipTutorial(): Promise<TutorialView> {
  clearTour()
  setStep(null)
  const v = await tutorialApi.state('skipped')
  queryClient.setQueryData(qk.tutorial, v)
  flash(t('시작하기를 건너뛰었습니다. 설정 › 앱 기본정보에서 다시 볼 수 있습니다', 'Skipped First steps. See it again from Settings › About this app'))
  return v
}

/** 다시 보기 (설정 › 앱 기본정보): 진행을 지우고 시작하기 쪽으로 */
export async function replayTutorial(): Promise<TutorialView> {
  setStep(null)
  const v = await tutorialApi.state('open')
  queryClient.setQueryData(qk.tutorial, v)
  go({ page: 'start' })
  return v
}

// ---------- 안내 카드와 「여기」 표시 (디자인 문서 3절) ----------

/** 보이는 첫 요소 (선택자를 차례로) */
function findShown(selectors: string[]): Element | null {
  for (const s of selectors) for (const el of document.querySelectorAll(s)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}
/** 화면이 바뀌어도 따라가게 짧은 간격으로 다시 잰다 (화면 파일을 고치지 않으려고 DOM을 본다) */
function useRect(selectors: string[]): DOMRect | null {
  const [rect, setRect] = useState<DOMRect | null>(null)
  const key = selectors.join('|')
  useEffect(() => {
    const read = () => {
      const r = findShown(selectors)?.getBoundingClientRect() ?? null
      setRect((old) => (old && r && old.x === r.x && old.y === r.y && old.width === r.width && old.height === r.height) || (!old && !r) ? old : r)
    }
    read()
    // 화면이 바뀌면 다음 그리기 때 (창이 열리고 단추가 바뀌는 것), 움직임 · 스크롤은 짧은 간격으로
    let frame = 0
    const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(read) }
    const watch = new MutationObserver(soon)
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled', 'style'] })
    const h = setInterval(read, 300)
    window.addEventListener('resize', soon)
    return () => { clearInterval(h); cancelAnimationFrame(frame); watch.disconnect(); window.removeEventListener('resize', soon) }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return rect
}

/** 누를 곳을 두르는 「여기」 테두리 (입력란 초점 색). 찾지 못하면 그리지 않는다 */
export function GuideMark({ selectors, tip }: { selectors: string[]; tip?: string }) {
  const r = useRect(selectors)
  if (!r) return null
  const pad = 3
  return <div className="guide-mark" data-ui="여기 표시" aria-hidden style={{ left: r.left - pad, top: r.top - pad, width: r.width + 2 * pad, height: r.height + 2 * pad }}>
    {tip && <span className="guide-tip">{tip}</span>}
  </div>
}

/** 겹치는지 (가로 · 세로 모두) */
const overlaps = (a: { left: number; right: number; top: number; bottom: number }, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
const GAP = 16

/**
 * 안내 카드의 자리: 가운데 패널 아래 가운데. 창이 떠 있으면 창 오른쪽(자리가 없으면 아래), 「여기」 표시를 가리게 되면 위로 올린다.
 * 카드는 누를 곳 · 창의 버튼을 가리지 않는다 (12/2 브라우저 검사: 등록 창 아래 「등록」을 가렸다)
 */
function useCardPlace(height: number): CSSProperties {
  const pane = useRect(['.ws-pane.focused', '.ws-pane', '.ws-col', 'main.stage'])
  const dialog = useRect(['.dialog'])
  const mark = useRect(['.guide-mark'])
  const W = window.innerWidth
  const H = window.innerHeight
  if (dialog && W - dialog.right >= 240 + 2 * GAP) return { left: dialog.right + GAP, top: dialog.top, bottom: 'auto', width: Math.min(360, W - dialog.right - 2 * GAP), transform: 'none' }
  const box = dialog ?? pane
  const centre = box ? box.left + box.width / 2 : W / 2
  const width = Math.min(520, W - 2 * GAP)
  const below = { left: centre - width / 2, right: centre + width / 2, top: H - GAP - height, bottom: H - GAP }
  if (mark && overlaps(below, mark)) return { left: centre, top: (box?.top ?? 0) + GAP, bottom: 'auto' }
  return { left: centre }
}

/** 가운데 패널(창이 있으면 그 옆) 아래 가운데에 뜨는 안내 카드 */
export function GuideCard({ at, finished, title, children, actions, onSkip, lead }: { at: number; finished?: boolean; title: string; children: ReactNode; actions?: ReactNode; onSkip?(): void; lead?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const place = useCardPlace(ref.current?.offsetHeight ?? 160)
  return <div ref={ref} className="guide-card" role="dialog" aria-label={t('시작하기 안내', 'First steps guide')} data-ui="안내 카드" data-feedback-ui style={place}>
    <div className="guide-head"><span>{at === 0 ? t('시작하기', 'First steps') : t('첫 프로젝트', 'First project')}</span>{finished && <span className="g solved" />}<span className="sp" />
      {onSkip && <TextButton type="button" data-ui="시작하기 건너뛰기" onClick={onSkip}>{t('건너뛰기', 'Skip')}</TextButton>}</div>
    <div className="guide-title">{lead}{title}</div>
    <p className="guide-text">{children}</p>
    {actions && <div className="guide-acts">{actions}</div>}
  </div>
}

// ---------- 앱 전체에 하나: 저절로 열기, 단계마다의 카드 ----------

/**
 * App 맨 아래에 하나. 새 설치에서 처음 켜면 홈 대신 시작하기 쪽을 열고(이 창에서 한 번),
 * 도는 단계가 있으면 그 화면의 안내 카드 · 「여기」 표시 · (② 프로젝트 등록 창)을 그린다
 */
export function TutorialHost() {
  const route = useRoute()
  const step = useTutorialStep()
  const tut = useTutorial(step === 'ask').data
  const opened = useRef(false)
  useEffect(() => {
    if (!tut || opened.current) return
    opened.current = true
    if (tut.auto && !step && route.page === 'home' && !route.register) go({ page: 'start' })
  }, [tut, route, step])
  // 끝냈거나 건너뛴 뒤 다른 창에서 남은 단계는 거둔다
  useEffect(() => { if (tut && tut.state !== 'open' && step && step !== 'ask') setStep(null) }, [tut, step])
  if (!step || (step !== 'ask' && tut && tut.state !== 'open')) return null
  if (step === 'login') return <LoginGuide route={route} />
  if (step === 'tour') return null
  return tut ? <AskGuide route={route} tut={tut} /> : null
}

const skip = () => void skipTutorial().catch((e: Error) => flash(e.message))
/** 단계를 마치고 시작하기 쪽으로 */
const back = () => { setStep(null); go({ page: 'start' }) }

/** ① Return from account settings when the requested agent signs in. */
function LoginGuide({ route }: { route: Route }) {
  const connected = useTutorialAgents(true)?.some(a => a.id === loginTarget && a.installed && a.login)
  const gemini = loginTarget === 'gemini'
  useEffect(() => { if (connected) back() }, [connected])
  if (!(route.page === 'settings' && route.part === 'agents')) return null
  return <>
    <GuideMark selectors={gemini ? ['[data-ui="맡길 에이전트 줄"][data-ui-item="Gemini"]'] : ['[data-ui="터미널에서 로그인"]', '[data-ui="기기별 계정"]']} tip={t('여기를 누르세요', 'Press here')} />
    <GuideCard at={0} title={gemini ? t('Gemini 로그인', 'Sign in to Gemini') : t('Claude 로그인', 'Sign in to Claude')} onSkip={skip} actions={<Button onClick={back}>{t('시작하기로', 'Back to First steps')}</Button>}>
      {gemini ? t('Gemini CLI를 설치하고 터미널에서 gemini를 실행해 Google 계정으로 로그인하세요.', 'Install Gemini CLI, run gemini in a terminal and sign in with Google.') : t('Claude Code를 설치한 뒤 「터미널에서 로그인」을 누르고 Enter를 누르세요.', 'Install Claude Code, select Sign in in terminal and press Enter.')}
    </GuideCard>
  </>
}

export function FirstQuestion({ rid, close }: { rid: string; close(): void }) {
  const [busy, setBusy] = useState(false)
  const begin = async () => {
    setBusy(true)
    try {
      await tutorialApi.folder(rid)
      const next = await tutorialApi.ask()
      queryClient.setQueryData(qk.tutorial, next)
      void queryClient.invalidateQueries({ queryKey: qk.researches })
      if (!next.note) throw Error(t('노트를 찾지 못했습니다.', 'No note found.'))
      close()
      setStep('ask')
      go({ page: 'part', rid, file: next.note.file })
    } catch (e) { flash(String(e)); setBusy(false) }
  }
  return <GuideCard at={1} title={t('노트에서 첫 질문을 해 볼까요?', 'Ask your first question in a note?')}
    actions={<><Button disabled={busy} onClick={close}>{t('나중에', 'Later')}</Button><Button primary disabled={busy} onClick={() => void begin()}>{t('연습하기', 'Practice')}</Button></>}>
    {t('이 프로젝트의 노트를 엽니다. 노트가 없으면 예제 노트 한 개를 만듭니다.', 'Open a project note. If there are none, create one example note.')}
  </GuideCard>
}

/** ③ 실제 노트 화면: 글 고르기 → 질문 → 보내기 → 에이전트가 받음 → 답 (답은 펼쳐 보인다) */
function AskGuide({ route, tut }: { route: Route; tut: TutorialView }) {
  const client = useQueryClient()
  const ask = tut.ask
  const rid = tut.folder?.rid
  // 답이 오면 그 기록의 딸린 답을 펼친다 (평소에는 「답변 1 ›」로 접혀 온다)
  useEffect(() => { if (rid && ask?.answer) setRecordOpen(recordOpenKey(rid, ask.target, ask.id), true) }, [rid, ask?.target, ask?.id, ask?.answer])
  // 남긴 때부터 센다 (보낸 순간을 이 창이 본 때)
  const [since, setSince] = useState<number | null>(null)
  useEffect(() => { if (ask && !ask.answer && since === null) setSince(Date.now()) }, [ask, since])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!ask || ask.answer) return; const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h) }, [ask])
  // 「기록」 칸이 열렸나, 거기서 「질문」을 골라 에이전트 알약이 붙었나 (12/26)
  const boxed = useRect(['[data-ui="고른 글 기록 칸"]']), called = useRect(['[data-ui="고른 글 기록 칸"] .record-agent-pill'])
  // 남긴 질문과 답은 오른쪽 기록에 보인다
  useEffect(() => { if (rid && ask?.id) openRecordsSidebar() }, [rid, ask?.id])
  if (!rid || !('rid' in route) || route.rid !== rid) return null
  const finish = async () => {
    try { client.setQueryData(qk.tutorial, await tutorialApi.state('done')); setStep(null) } catch (e) { flash(e instanceof Error ? e.message : String(e)) }
  }
  const card = `[data-ui="기록 줄"][data-ui-item="${ask?.id ?? ''}"]`
  if (ask?.answer) return <>
    <GuideMark selectors={[`${card} [data-ui="에이전트 글"]`, card]} />
    <GuideCard at={2} finished title={t('답이 왔습니다', 'The answer is here')} actions={<Button primary data-ui="시작하기 마치기" onClick={() => void finish()}>{t('마치기', 'Finish')}</Button>}>
      {t('에이전트가 노트를 읽고 기록 옆에 답했습니다. 맞으면 ✓ 완료, 더 물으려면 답하기. 노트 어디서든 이렇게 물으면 됩니다.', 'The agent read the note and answered beside the record. Press ✓ Close if it is right, or Reply to ask more. You can ask like this anywhere in a note.')}
    </GuideCard>
  </>
  if (ask) {
    const waited = since ? Math.max(0, Math.round((now - since) / 1000)) : 0
    return <>
      <GuideMark selectors={[card]} />
      <GuideCard at={2} lead={<span className="g in-progress" aria-hidden />} title={t('에이전트가 받았습니다', 'The agent has it')} onSkip={() => setStep(null)}>
        {t(`노트를 읽고 답을 쓰는 중입니다. 보통 ${ANSWER_WITHIN_S}초 안에 이 질문 아래에 답이 붙습니다. (${waited}초째)`, `It is reading the note and writing an answer. It usually appears under this question within ${ANSWER_WITHIN_S} seconds. (${waited}s so far)`)}
      </GuideCard>
    </>
  }
  return <>
    <GuideMark selectors={called ? ['[data-ui="고른 글 기록 칸"] .record-composer-actions .ac-send'] : boxed ? ['[data-ui="기록 종류 고르기 항목"] button:last-child', '[data-ui="고른 글 기록 칸"] [data-ui="기록 종류 고르기"]'] : ['[data-ui="기록 남기기"]']} tip={called ? t('눌러 보내기', 'Press to send') : undefined} />
    <GuideCard at={2} title={t('질문 남기기', 'Leave a question')} onSkip={() => setStep(null)}>
      {called
        ? t('에이전트가 붙었습니다. 물을 것을 적고 보내기를 누르세요. 에이전트가 받아 답합니다.', 'The agent is attached. Write your question and press Send. The agent takes it and answers.')
        : boxed ? t('「메모」를 눌러 「질문」으로 바꾸세요. 부를 에이전트가 글 앞에 붙습니다.', 'Press Memo and change it to Question. The agent to call is attached in front of your text.')
        : t('노트에서 궁금한 글을 끌어 고른 뒤, 뜨는 메뉴의 「기록」을 누르세요.', 'Select some text you are curious about in the note, then press Record in the menu that appears.')}
    </GuideCard>
  </>
}
