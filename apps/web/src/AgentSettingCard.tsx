/**
 * 설정 제안 카드 「설정을 변경할까요?」 (명세 139, 사용자 승인 시안 setting-propose-card-3, 서버 agentSettingCard.ts).
 * 중앙 대화가 setting_propose로 연다. 변경 대상 · 변경 전 · 변경 후 · 추가 설명을 보이고, 위험은 추가 설명 안에 경고 아이콘과 함께 밝힌다. 에이전트와 중앙은 답하지 못한다.
 * 「승인」은 이 화면이 설정 화면과 같은 요청으로 저장한다(settingCard.ts). 로그인과 앱 비밀번호가 드는 값에는 「설정 열기」만 있다.
 */
import { useState, type ReactNode } from 'react'
import { FOLLOW_DEFAULT, isScreenOnly, settingOf, type SettingNow, type SettingSave } from '@rw/core'
import type { SettingCard as SettingCardItem, SettingValue } from '@rw/core/contract/agentSettingCard'
import { agentChatsApi, type ChatItem } from './api'
import { ASK_FOCUS, AskFrame, Choices } from './AgentAskFrame'
import { AskHead, AskWhy } from './AgentAskParts'
import { useProposal } from './ChangeBox'
import { Limits } from './ClaudeAccountsSettings'
import { SpendBar } from './ConsoleSpend'
import { HERE, say, t } from './i18n'
import { TextButton } from './parts/Button'
import { CardLabel } from './parts/Card'
import type { RowChat } from './rowChat'
import { applySetting, choiceOf } from './settingCard'
import { useSettingSource } from './settingSource'

export type { SettingCardItem }
export const settingCardPending = (it: ChatItem): it is SettingCardItem => it.kind === 'setting' && !it.answer

const asks = (screen: boolean) => screen ? t('설정 화면을 열까요?', 'Open the settings screen?') : t('설정을 변경할까요?', 'Change this setting?')

/** 흐름 속 답할 카드의 자리: 한 줄, 누르면 입력란 위 카드로 */
export function SettingCardSpot({ it }: { it: SettingCardItem }) {
  return (
    <li className="ac-ask-spot" data-ui="답할 카드 자리">
      <button className="ac-bar-line" onClick={() => window.dispatchEvent(new CustomEvent(ASK_FOCUS, { detail: it.id }))}>
        <span className="turn-dot" aria-hidden />
        <span className="ac-bar-text">{asks(!!it.screen)} · {say(it.name)}{it.next && ` · ${say(it.next.label)}`}</span>
        <span className="muted">{t('아래 카드에서 답하기 ↓', 'Answer in the card below ↓')}</span>
      </button>
    </li>
  )
}

function Warn({ children }: { children: ReactNode }) {
  return <span className="ac-set-warn" data-ui="설정 카드 경고"><span aria-hidden="true">⚠</span><span>{children}</span></span>
}

/** 답한 뒤의 한 줄 */
function doneText(it: SettingCardItem): { head: string; line: string } {
  const name = say(it.name), now = it.now && say(it.now.label)
  if (it.answer === 'changed') return { head: t('설정을 변경함', 'Changed the setting'), line: `${name} · ${now} → ${it.next && say(it.next.label)}` }
  if (it.answer === 'opened') return { head: t('설정 화면을 엶', 'Opened the settings screen'), line: name }
  if (it.answer === 'withdrawn') return { head: t('새 카드로 바뀜', 'Replaced by a newer card'), line: name }
  return { head: t('거절함', 'Refused'), line: now ? t(`${name} · ${now} 그대로`, `${name} · still ${now}`) : name }
}

interface CardProps { chat: RowChat; it: SettingCardItem; onError(m: string): void; dock?: boolean; pager?: ReactNode }

export function SettingCard(p: CardProps) {
  const { it, dock } = p
  if (!it.answer) return <OpenCard {...p} />
  const { head, line } = doneText(it)
  return <AskFrame dock={dock} kind="permit" done ui="설정 제안 카드" className="ac-fbcard" top={<>
    <CardLabel>{head}</CardLabel>
    <a className="kcard-m" data-ui="변경한 설정 보기" title={it.why} href={settingOf(it.setting)?.page ?? '#/settings'}>{line}</a>
  </>} />
}

const valueOf = (now: SettingNow): SettingValue => ({ value: now.value, label: choiceOf(now, now.value)?.label ?? { ko: now.value, en: now.value } })

function OpenCard({ chat, it, onError, dock, pager }: CardProps) {
  const setting = settingOf(it.setting)
  const live = setting && !isScreenOnly(setting) ? setting : undefined
  const from = useSettingSource(live, !!chat.local), { kind, accounts } = from
  const now = live && from.got && live.read(from.got)
  // 「변경 전」에 보인 값. 제안한 뒤 바뀐 것은 승인을 눌렀을 때 알리고, 다시 누르면 이 값과 견준다. 화면마다 다른 값은 카드에 없어 이 화면의 것을 보인다
  const [moved, setMoved] = useState<SettingValue>()
  const seen = moved ?? it.now ?? (now && it.next && valueOf(now))
  const { busy, warn, setWarn, run, tell: answer } = useProposal<'changed' | 'opened' | 'drop'>(chat, it.id, (a) => agentChatsApi.settingCard(chat.id, it.id, a, a === 'changed' ? seen : undefined), onError)
  const [password, setPassword] = useState(false)
  const choice = choiceOf(now, it.next?.value)
  // 이 화면이 모르는 설정(서버가 더 새 버전)도 저장하지 못하니 설정 화면만 연다
  const screen = !live || !!(choice ? choice.screen : it.screen) || password

  const approve = () => run(async () => {
    if (!live || !it.next) return
    const unread = () => new Error(t('설정을 읽지 못했습니다', 'Could not read the setting'))
    if (!seen) throw unread()
    let saved: SettingSave | undefined
    const got = await applySetting(live, it.next.value, seen.value, {
      read: async () => {
        const v = live.read(await from.read())
        if (!v) throw unread()
        return v
      },
      save: async (s) => { await from.save(s); saved = s },
    })
    if (got.kind === 'done') {
      // 답을 알리지 못했어도 저장한 값은 화면에 입힌다
      try { await answer('changed') } finally { if (saved) from.saved(saved) }
      return
    }
    if (got.kind === 'screen') { setPassword(true); return }
    if (got.kind === 'gone') { setWarn(t('제안한 값을 이제 고를 수 없어 저장하지 않았습니다.', 'The proposed value is no longer available, so nothing was saved.')); return }
    const [was, is, next] = [say(seen.label), say(got.now.label), say(it.next.label)]
    setMoved(got.now)
    setWarn(t(`제안한 뒤 「${was}」에서 「${is}」(으)로 바뀌어 저장하지 않았습니다. 「${next}」(으)로 변경하려면 다시 승인해 주세요.`, `Not saved: after the proposal this changed from "${was}" to "${is}". To change it to "${next}", approve again.`))
  })
  const open = () => {
    window.location.hash = setting?.page ?? '#/settings'
    run(() => answer('opened'))
  }

  /** 계정이면 남은 한도나 이번 달 지출 */
  const usage = (value: string) => {
    const row = accounts?.accounts.find((a) => a.id === (value === FOLLOW_DEFAULT ? accounts.base : value))
    if (!row || !kind) return null
    return row.spend ? <SpendBar s={row.spend} /> : <Limits l={row.limits} kind={kind} />
  }
  const warns = choice?.warns ?? it.warns, effect = now?.effect ?? setting?.effect
  return (
    <AskFrame dock={dock} kind="permit" done={false} ui="설정 제안 카드" className="ac-fbcard ac-infocard" top={<AskHead kind="offer" q={asks(screen)} pager={pager} />}>
      <AskWhy>{it.why}</AskWhy>
      <div className="ac-well" data-ui="변경할 설정">
        {/* 서버의 값이면 이 컴퓨터의 설정 화면에는 그 값이 없으니 자리만 적는다 */}
        {setting && <div className="muted ac-well-label">{from.far ?say(setting.place) : <TextButton data-ui="설정 자리 열기" href={setting.page}>{say(setting.place)}</TextButton>}</div>}
        <dl className="pp-fields">
          <dt>{t('변경 대상', 'Setting')}</dt><dd className="ac-info-value"><b>{say(it.name)}</b></dd>
          {seen && <><dt>{t('변경 전', 'Before')}</dt><dd className="ac-info-value" data-ui="설정 변경 전"><span>{say(seen.label)}</span>
            {it.now && seen.value !== it.now.value && <span className="muted">{t(`제안할 때는 ${say(it.now.label)}`, `${say(it.now.label)} when proposed`)}</span>}
            {usage(seen.value)}</dd></>}
          {it.next && <><dt>{t('변경 후', 'After')}</dt><dd className="ac-info-value" data-ui="설정 변경 후"><b>{say(it.next.label)}</b>{usage(it.next.value)}</dd></>}
          <dt>{t('추가 설명', 'Details')}</dt>
          <dd className="ac-info-value" role={warn ? 'alert' : undefined}>
            <span>{effect && say(effect)}{choice?.fine && ` ${say(choice.fine)}`}</span>
            {from.got && (from.place?.error ? <Warn>{from.place.error}</Warn> : <span data-ui="설정 값의 컴퓨터">{from.place ? t(`서버(${from.place.server})의 값입니다.`, `The server's (${from.place.server}) value.`) : from.browser ? t('이 브라우저의 값입니다.', 'The value of this browser.') : t(`${HERE.ko}의 값입니다.`, `The value of ${HERE.en}.`)}</span>)}
            {warns.map((w) => <Warn key={w.en}>{say(w)}</Warn>)}
            {choice?.screen === 'setup' && <span>{t('그 컴퓨터의 설정 화면에서 설치한 뒤 켭니다.', 'You install it on that computer\'s settings screen, then turn it on.')}</span>}
            {(kind ? screen : password || choice?.screen === 'password') && it.next &&<span>{t('이 값은 설정 화면에서 앱 비밀번호를 넣어 변경합니다.', 'You change to this value on the settings screen with the app password.')}</span>}
            {warn && <Warn>{warn}</Warn>}
          </dd>
        </dl>
      </div>
      <Choices busy={busy}
        choices={[
          screen ? { label: t('설정 열기', 'Open settings'), ui: '설정 열기 버튼', run: open } : { label: t('승인', 'Approve'), ui: '설정 승인 버튼', run: approve },
          { label: t('거절', 'Refuse'), ui: '설정 거절 버튼', run: () => run(() => answer('drop')) },
        ]} />
    </AskFrame>
  )
}
