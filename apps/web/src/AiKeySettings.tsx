import type { AiKeyBody, AiKeyView, AiUseBody } from '@rw/core/contract/settings'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, type AgentKind } from './api'
import { KindCards, type KindCard } from './AgentAccountAdd'
import { AgentLogo } from './agentLogos'
import { Dialog } from './parts/Dialog'
import { t } from './i18n'
import { askPassword, PasswordField, passwordReady, usePasswordInput } from './appPassword'
import { Icon } from './icons'
import { qk } from './queries'
import { HintBox, SetupRow as Row } from './parts/SetupRow'
import { SegmentedInline } from './parts/Segmented'
import { Button, IconButton, TextButton } from './parts/Button'

type Provider = NonNullable<AiUseBody['provider']>
type KeyProvider = AiKeyBody['provider']
export const AI_NAME: Record<Provider, string> = { claude: 'Claude', gemini: 'Gemini', chatgpt: 'Codex' }
/** 고른 AI의 회사 로고 (11/9 17:15 진행: OpenAI가 나오는 곳에는 로고를 함께) */
const AI_LOGO: Record<Provider, AgentKind> = { chatgpt: 'codex', gemini: 'gemini', claude: 'claude-code' }
const AiName = ({ p }: { p: Provider }) => <span className="ag-name"><AgentLogo agent={AI_LOGO[p]} />{AI_NAME[p]}</span>
const KEY_ORDER: KeyProvider[] = ['gemini', 'claude']
const KEY_PAGE: Record<KeyProvider, string> = { claude: 'https://console.anthropic.com/settings/keys', gemini: 'https://aistudio.google.com/apikey' }
const KEY_UI: Record<KeyProvider, string> = { claude: 'Claude API 키 줄', gemini: 'Gemini API 키 줄' }

const useAiKey = () => useQuery({ queryKey: qk.aiKey, queryFn: api.aiKey })

/**
 * 설정 › 에이전트 › 계정과 기기관리 › API 키 (11/8 "인공지능 에이전트가 없는 친구도 논문을 읽으며 질문". 12/1 이름 「질문 답변용 키」, 같은 날 시안 「에이전트 설정 탭 넷」에서 「API 키」로):
 * 맨 위 「질문에 답할 AI」 고르기(그 전에는 연결 쪽), 그 아래 Gemini · Claude API 키 줄. 키 넣기 · 바꾸기는 창(종류 카드 · 가린 키 칸 · 안내 상자).
 * 처음 넣은 키는 바로 고른다(서버 aiKey.ts). 키는 이 컴퓨터의 설정 폴더 ai-key.json에만 두고 화면에는 끝 네 자만 보인다. ChatGPT는 키 대신 Codex 기기 기본 로그인 줄의 「ChatGPT로 연결」.
 */
export function AiKeyAccounts({ onSaved }: { onSaved(message: string): void }) {
  const key = useAiKey()
  const [open, setOpen] = useState<KeyProvider | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // 앱 비밀번호가 없으면 정하는 창이 먼저 뜬다 (명세 140)
  const openKey = async (p: KeyProvider) => { try { setErr(null); if (await passwordReady()) setOpen(p) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } }
  return (<>
    <h3 className="set-h3">{t('API 키', 'API keys')}</h3>
    <p className="set-desc">{t('이 키는 논문 · 노트의 질문에 앱이 직접 물을 때 씁니다. Gemini 키는 Gemini 에이전트 대화도 돌립니다. Claude 대화를 API 사용량으로 돌리려면 위 표에 Claude 콘솔 계정을 더합니다.', 'The app uses these keys when it asks directly about questions on papers and notes. The Gemini key also runs Gemini agent conversations. To run Claude conversations on API usage, add a Claude Console account in the table above.')}</p>
    <div className="setup set-rows" data-ui="AI API 키">
      <AiPickRow onSaved={onSaved} />
      {key.data ? KEY_ORDER.map((p) => <KeyRow key={p} p={p} v={key.data} onOpen={() => void openKey(p)} onSaved={onSaved} />)
        : <p className="muted setup-row">{key.error?.message ?? t('읽는 중…', 'Reading…')}</p>}
    </div>
    {err && <p className="error-text">{err}</p>}
    {open && <KeyDialog first={open} saved={key.data?.saved} onClose={() => setOpen(null)} onSaved={onSaved} />}
  </>)
}

function KeyRow({ p, v, onOpen, onSaved }: { p: KeyProvider; v: AiKeyView; onOpen(): void; onSaved(message: string): void }) {
  const client = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const remove = async () => {
    setErr(null)
    try {
      if (await askPassword({
        title: t(`${AI_NAME[p]} API 키를 지울까요?`, `Remove the ${AI_NAME[p]} API key?`), danger: true, ok: t('제거', 'Remove'), kept: t('키는 그대로입니다.', 'The key is unchanged.'),
        hint: t('이 컴퓨터에 저장한 키를 지웁니다. 다시 쓰려면 키를 다시 넣습니다.', 'This removes the key saved on this computer. To use it again, add it again.'),
        run: async (password) => { client.setQueryData(qk.aiKey, await api.removeAiKey(p, password)); void client.invalidateQueries({ queryKey: qk.agentKinds }) },
      })) onSaved(t(`${AI_NAME[p]} 키를 지웠습니다`, `Removed the ${AI_NAME[p]} key`))
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const hint = v.saved[p]
  const using = v.key?.provider === p
  const edit = t('바꾸기', 'Change')
  const del = t('지우기', 'Remove')
  return (
    <Row ok={!!hint} optional name={`${AI_NAME[p]} API`} sub={hint ? undefined : t('없음', 'None')} ui={KEY_UI[p]}
      action={hint ? <span className="setup-acts">
        <IconButton data-tip={edit} aria-label={edit} onClick={onOpen}>{Icon.pencil}</IconButton>
        <IconButton data-tip={del} aria-label={del} onClick={() => void remove()}>{Icon.trash}</IconButton>
      </span> : <Button data-ui="키 넣기" onClick={onOpen}>{t('＋ 키 넣기', '＋ Add key')}</Button>}>
      {hint
        ? <>{t(`끝 네 자 …${hint}`, `Ends in …${hint}`)}<span className="muted">{using ? t(' · 질문에 답하는 중', ' · Answering questions') : t(' · 질문에는 안 씀', ' · Not used for questions')}{p === 'gemini' && t(' · Gemini 대화에 씀', ' · Used by Gemini conversations')}</span></>
        : p === 'gemini'
          ? t('Google AI Studio에서 받습니다. 질문과 Gemini 에이전트 대화가 이 키로 돕니다. 구글 계정 로그인은 쓰지 않습니다.', 'Get one in Google AI Studio. Questions and Gemini agent conversations run on this key. Google account sign-in is not used.')
          : t('Anthropic 콘솔에서 받습니다. Claude 구독(Pro · Max)과는 따로 냅니다.', 'Get one in the Anthropic Console. It is billed separately from a Claude subscription (Pro · Max).')}
      {err && <span className="error-text"> {err}</span>}
    </Row>
  )
}

/** 키 넣기 · 바꾸기 창 (12/1 시안): 종류 카드(Gemini API · Claude API) · 가린 키 칸 · 안내 상자 */
function KeyDialog({ first, saved, onClose, onSaved }: { first: KeyProvider; saved?: AiKeyView['saved']; onClose(): void; onSaved(message: string): void }) {
  const client = useQueryClient()
  const [p, setP] = useState<KeyProvider>(first)
  const [value, setValue] = useState('')
  const change = !!saved?.[p]
  const pw = usePasswordInput(change ? t('키는 바꾸지 않았습니다.', 'The key was not changed.') : t('키는 저장하지 않았습니다.', 'The key was not saved.'))
  const save = useMutation({
    mutationFn: () => api.saveAiKey({ provider: p, key: value.trim() }, pw.value),
    onError: pw.failed,
    onSuccess: (k) => { client.setQueryData(qk.aiKey, k); void client.invalidateQueries({ queryKey: qk.agentKinds }); onClose(); onSaved(t(`${AI_NAME[p]} 키를 저장했습니다`, `Saved the ${AI_NAME[p]} key`)) },
  })
  const cards: KindCard<KeyProvider>[] = [
    { id: 'gemini', logo: 'gemini', name: 'Gemini API', desc: t('Google AI Studio에서 받음', 'From Google AI Studio') },
    { id: 'claude', logo: 'claude-code', name: 'Claude API', desc: t('Anthropic 콘솔에서 받음', 'From the Anthropic Console') },
  ]
  const ok = !save.isPending && value.trim().length >= 8 && pw.ready
  return (
    <Dialog title={change ? t('API 키 바꾸기', 'Change an API key') : t('API 키 넣기', 'Add an API key')} ui="AI 키 넣기" onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ok} onClick={() => save.mutate()}>{change ? t('키 바꾸기', 'Change key') : t('저장', 'Save')}</Button>
    </>}>
      <p className="set-desc">{p === 'gemini'
        ? t('논문 · 노트에 남긴 질문과 Gemini 에이전트 대화가 이 키로 돕니다.', 'Questions left on papers and notes, and Gemini agent conversations, run on this key.')
        : t('논문 · 노트에 남긴 질문에 앱이 이 키로 직접 묻습니다.', 'The app asks this AI directly about questions left on papers and notes.')}</p>
      <KindCards<KeyProvider> cards={cards} on={p} pick={(k) => setP(k)} label={t('키 종류', 'Key kind')} />
      <label className="field"><span>{t('키', 'Key')} · <TextButton href={KEY_PAGE[p]} target="_blank" rel="noreferrer">{t('키 만드는 곳', 'Get a key')}</TextButton></span>
        <input type="password" autoFocus placeholder={p === 'gemini' ? 'AIza…' : 'sk-ant-…'} aria-label={t(`${AI_NAME[p]} API 키`, `${AI_NAME[p]} API key`)} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && ok) save.mutate() }} />
      </label>
      <HintBox>{t('키는 이 컴퓨터에만 두고 화면에는 끝 네 자만 보입니다. 대화(앱 고치기 등)를 API로 돌리려면 키 대신 계정 표에서 「Claude 콘솔」 계정을 더합니다.', 'The key stays on this computer and only its last four characters are shown. To run conversations (app fixes and so on) on the API, add a "Claude Console" account in the account table instead.')}</HintBox>
      <PasswordField input={pw} onEnter={() => { if (ok) save.mutate() }} />
    </Dialog>
  )
}

/**
 * 질문에 답할 AI (11/20 사용자 "옮기자": 등록된 것 가운데 고르기만, 12/1 시안에서 API 키 절 맨 위로):
 * 이 컴퓨터의 Claude(claude 명령) · Codex(ChatGPT로 로그인했을 때) · Gemini · Claude API(키를 넣었을 때) 중 하나.
 */
export function AiPickRow({ onSaved }: { onSaved(message: string): void }) {
  const client = useQueryClient()
  const key = useAiKey()
  const codex = useQuery({ queryKey: qk.codex, queryFn: api.codexStatus })
  const [err, setErr] = useState<string | null>(null)
  const pick = useMutation({
    mutationFn: (p: Provider | null) => api.useAi(p),
    onSuccess: (k) => { setErr(null); client.setQueryData(qk.aiKey, k); onSaved(t(`질문에 ${k.key ? AI_NAME[k.key.provider] : t('이 컴퓨터의 Claude', 'Claude on this computer')}가 답합니다`, `${k.key ? AI_NAME[k.key.provider] : 'Claude on this computer'} now answers questions`)) },
    onError: (e: Error) => setErr(e.message),
  })
  /** 쓴 만큼 돈을 내는 키를 고를 때만 앱 비밀번호를 묻는다 */
  const choosePaid = async (p: Provider | null) => {
    if (p === null || p === 'chatgpt') { pick.mutate(p); return }
    setErr(null)
    try {
      if (await askPassword({
        title: t(`질문에 ${AI_NAME[p]} API로 답할까요?`, `Answer questions with the ${AI_NAME[p]} API?`), ok: t('바꾸기', 'Change'), kept: t('질문에 답할 AI는 그대로입니다.', 'The AI for questions is unchanged.'),
        hint: t('이 키로 물은 만큼 돈을 냅니다.', 'You pay for what is asked with this key.'),
        run: async (password) => { client.setQueryData(qk.aiKey, await api.useAi(p, password)) },
      })) onSaved(t(`질문에 ${AI_NAME[p]}가 답합니다`, `${AI_NAME[p]} now answers questions`))
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const v = key.data
  const chatgpt: Provider[] = codex.data?.installed && codex.data.login ? ['chatgpt'] : []
  const choices: Provider[] = [...chatgpt, ...KEY_ORDER.filter((p) => v?.saved[p])]
  const options: (Provider | null)[] = [null, ...choices]
  const now = v?.key?.provider ?? null
  // 고르기는 줄 오른쪽, 설명은 한 줄 (11/29 결정 안 A. 그 전에는 이름 아래에 고르기와 두 줄 설명)
  const choose = v && choices.length > 0 && <SegmentedInline small role="radiogroup" data-ui="고르기">
    {options.map((p) => (
      <button key={p ?? 'here'} role="radio" aria-checked={now === p} className={now === p ? 'on' : ''} disabled={pick.isPending} onClick={() => { if (now !== p) void choosePaid(p) }}>
        {p ? <AiName p={p} /> : <span className="ag-name"><AgentLogo agent="claude-code" />{t('이 컴퓨터의 Claude', 'Claude on this computer')}</span>}
      </button>
    ))}
  </SegmentedInline>
  return (
    <Row ok={!!now} optional name={t('질문에 답할 AI', 'AI for questions')} ui="질문에 답할 AI" action={choose || null}
      sub={now ? <span className="ag-name"><AgentLogo agent={AI_LOGO[now]} />{now === 'chatgpt' ? t('Codex · ChatGPT 계정', 'Codex · ChatGPT account') : `${AI_NAME[now]} · ${v?.key?.model}`}</span> : t('이 컴퓨터의 Claude', 'Claude on this computer')}>
      {!v ? (key.error?.message ?? t('읽는 중…', 'Reading…'))
        : choices.length === 0
          ? t('논문 · 노트의 질문에 이 컴퓨터의 Claude가 답합니다. 아래에 키를 넣거나 Codex를 ChatGPT로 연결하면 고를 수 있습니다.', 'Claude on this computer answers questions on papers and notes. Add a key below or connect Codex with ChatGPT to choose another.')
          : t('논문 · 노트의 질문에 고른 AI가 답합니다.', 'The chosen AI answers questions on papers and notes.')}
      {err && <span className="error-text"> {err}</span>}
    </Row>
  )
}
