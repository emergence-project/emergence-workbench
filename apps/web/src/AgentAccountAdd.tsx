// 계정 추가 창 (12/1 시안 「에이전트 설정 탭 넷」 1절): 기기별 계정 표 맨 아래 「＋ 계정 추가」가 연다. 종류 카드 셋(Claude 구독 · Claude 콘솔 · Codex) · 이름 · (콘솔이면) 월 한도.
// 더하기는 그 전 줄 안 입력란(AddAccount)과 같은 API(add)이고, 종류 카드는 API 키 창도 쓴다.
// 기기 (12/2 「다른 기기에 로그인하기」): 이 컴퓨터가 기본이고, 서버 · 다른 기기를 고르면 그 기기가 로그인을 열고 주소를 표의 그 줄에 보낸다
import { useState } from 'react'
import type { AccountKind } from './api'
import { AgentLogo } from './agentLogos'
import { Dialog } from './parts/Dialog'
import { t, HERE } from './i18n'
import { Select } from './parts/Select'
import { Button } from './parts/Button'
import { HintBox } from './parts/SetupRow'
import { PasswordField, usePasswordInput } from './appPassword'

/** 종류 카드 하나: 로고 · 이름 · 한 줄. 고른 것은 선택 표시(.on) */
export interface KindCard<K extends string> { id: K; logo: 'claude-code' | 'codex' | 'gemini'; name: string; desc: string; off?: string }

/** 종류 카드 줄 (창 안의 하나 고르기). off = 고를 수 없는 까닭 */
export function KindCards<K extends string>({ cards, on, pick, label }: { cards: KindCard<K>[]; on: K; pick(k: K): void; label: string }) {
  return (
    <div className="ag-kinds" role="radiogroup" aria-label={label} data-ui="종류 카드">
      {cards.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={on === c.id} className={`ag-kind${on === c.id ? ' on' : ''}`} disabled={!!c.off} title={c.off} data-ui-item={c.name} onClick={() => pick(c.id)}>
          <span className="ag-name"><AgentLogo agent={c.logo} /><b>{c.name}</b></span>
          <span className="ag-kind-desc">{c.off ?? c.desc}</span>
        </button>
      ))}
    </div>
  )
}

type AddKind = 'subscription' | 'console' | 'codex'

/** 더할 수 있는 다른 기기 (서버 · 켜진 기기). name = 기기 이름, label = 보일 이름 */
export interface AddTarget { name: string; label: string }

/** cli = 그 에이전트가 이 컴퓨터에 있나 (없으면 이 컴퓨터에는 그 카드를 고르지 못함). targets = 다른 기기, 고르면 onAdd의 device */
export function AddAccountDialog({ cli, busy, targets = [], at: fixed, onAdd, onClose }: { cli: Record<AccountKind, boolean>; busy: boolean; targets?: AddTarget[]
  /** 기기를 정해 둠 (12/8 기기별 계정 표: 표에서 고른 기기에 더한다). 주면 기기 고르기 칸이 없다 */
  at?: AddTarget
  onAdd(kind: AccountKind, name: string, type: 'subscription' | 'console' | undefined, limit: number | undefined, device: string | undefined, password: string): Promise<unknown>; onClose(): void }) {
  const [device, setDevice] = useState('')
  const there = fixed ?? targets.find((x) => x.name === device)
  // 다른 기기에 그 에이전트가 있는지는 모른다: 없으면 그 기기가 받은 뒤 표에 까닭이 보인다
  const has = there ? { claude: true, codex: true } : cli
  const first: AddKind = has.claude ? 'subscription' : 'codex'
  const [kind, setKind] = useState<AddKind>(first)
  const [name, setName] = useState('')
  const [limit, setLimit] = useState('')
  const noClaude = has.claude ? undefined : t(`${HERE.ko}에 Claude Code가 없습니다`, `Claude Code is not on ${HERE.en}`)
  const cards: KindCard<AddKind>[] = [
    { id: 'subscription', logo: 'claude-code', name: t('Claude 구독', 'Claude subscription'), desc: t('Pro · Max 요금제', 'Pro · Max plans'), off: noClaude },
    { id: 'console', logo: 'claude-code', name: t('Claude 콘솔', 'Claude Console'), desc: t('API 사용량 청구', 'API usage billing'), off: noClaude },
    { id: 'codex', logo: 'codex', name: 'Codex', desc: t('ChatGPT 요금제', 'ChatGPT plans'), off: has.codex ? undefined : t('먼저 기기 기본 로그인 줄에서 ChatGPT로 연결하세요', 'Connect ChatGPT in the default sign-in row first') },
  ]
  const pw = usePasswordInput(t('계정은 추가하지 않았습니다.', 'The account was not added.'))
  const n = Number(limit)
  const limitOk = kind !== 'console' || limit.trim() === '' || (Number.isFinite(n) && n > 0 && n <= 1_000_000)
  const ok = !!name.trim() && limitOk && !busy && pw.ready && !cards.find((c) => c.id === kind)?.off
  const add = () => {
    if (!ok) return
    const at = there?.name
    const type = kind === 'console' ? 'console' : undefined
    void onAdd(kind === 'codex' ? 'codex' : 'claude', name.trim(), type, type && limit.trim() && !at ? n : undefined, at, pw.value).catch(pw.failed)
  }
  return (
    <Dialog title={t('계정 추가', 'Add account')} onClose={onClose} footer={<>
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={!ok} onClick={add}>{t('추가하고 로그인', 'Add and sign in')}</Button>
    </>}>
      {!fixed && targets.length > 0 && <label className="field"><span>{t('기기', 'Device')}</span>
        <Select className="set-select" data-ui="계정 추가 기기" value={device} onChange={(e) => setDevice(e.target.value)}>
          <option value="">{t(HERE.ko, HERE.En)}</option>
          {targets.map((x) => <option key={x.name} value={x.name}>{x.label}</option>)}
        </Select>
      </label>}
      <p className="set-desc">{there
        ? t(`${there.label}에 로그인합니다. 그 기기가 받으면(켜져 있으면 1분 안) 표의 그 줄에 로그인 주소가 보이고, 이 브라우저에서 그 주소로 로그인합니다.`, `Signs in on ${there.label}. Once that device takes it (within a minute when on), a sign-in link shows in its row; sign in with it in this browser.`)
        : t(`${HERE.ko}에 로그인합니다. 브라우저가 열리면 그 계정으로 한 번 로그인하세요.`, `Signs in on ${HERE.en}. When the browser opens, sign in once with that account.`)}</p>
      <KindCards<AddKind> cards={cards} on={kind} pick={(k) => setKind(k)} label={t('계정 종류', 'Account kind')} />
      <label className="field"><span>{t('이름', 'Name')}</span>
        <input autoFocus value={name} maxLength={30} placeholder={kind === 'codex' ? t('예: Plus', 'e.g. Plus') : kind === 'console' ? t('예: 콘솔', 'e.g. Console') : t('예: Pro', 'e.g. Pro')} aria-label={t('계정 이름', 'Account name')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
      </label>
      {kind === 'console' && !there && <label className="field"><span>{t('월 한도 (달러, 콘솔에 건 한도와 같게)', 'Monthly limit (USD, same as on the Console)')}</span>
        <input inputMode="decimal" value={limit} placeholder="500" onChange={(e) => setLimit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
      </label>}
      <HintBox>{t('로그인은 계정마다 따로 된 폴더에 두어 터미널의 로그인과 섞이지 않습니다. 앱은 그 계정의 비밀번호 · 토큰을 받지 않습니다.', 'Each sign-in is kept in a folder of its own, apart from the terminal\'s sign-in. The app never receives that account\'s password or tokens.')}</HintBox>
      <PasswordField input={pw} onEnter={add} />
    </Dialog>
  )
}
