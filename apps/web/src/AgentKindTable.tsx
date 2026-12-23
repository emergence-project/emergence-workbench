// 설정 › 에이전트 › 대화 기본 설정 › 대화 종류별 설정 (12/1 시안 「에이전트 설정 탭 넷」 2절): 표 하나.
// 줄 = 기본 · 중앙 · 프로젝트 대화 · 하위 대화 · 피드백 처리 · 앱 고치기 · 기록 (종류는 @rw/core convKindOf 한 판별),
// 칸 = 계정(Claude · Codex) · 시작 권한 · 모델 · 노력 · 격리(보기만) · 직접 고른 대화.
// 12/1 사용자 결정 「설정 값이 모든 종류 대화의 기본, 그 대화에서 직접 고른 것만 예외」: 값은 새 대화가 만들 때 받는다(서버 agentStartTrust.ts).
// 모델 · 노력은 Claude 기준(Codex · Gemini 대화에는 쓰지 않음), 시작 권한은 Codex · Gemini의 에이전트 상한(권한과 자동화 범위)보다 넓게 시작하지 않는다
import { accountKindOf, CONV_KINDS, convKindOf, kindStart, type AgentTrust, type ConvKind, type KindRow } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { Fragment, useState } from 'react'
import { ACCOUNT_NAME, RolePick, useAccountBooks } from './AgentAccountRoles'
import { useChatList } from './AgentChatParts'
import { effortsOf, kindAccountOf, useModels } from './AgentPick'
import { knownModel } from './modelLines'
import { AgentLogo } from './agentLogos'
import type { ChatEffort, ChatRow } from './api'
import { ROLE } from './ClaudeAccountsSettings'
import { TRUST_NAME } from './ChatComposer'
import { trustOf } from './chatTrust'
import { t } from './i18n'
import { href } from './router'
import { Select } from './parts/Select'
import { TextButton } from './parts/Button'

const ROWS: KindRow[] = ['base', ...CONV_KINDS]
const TRUSTS: AgentTrust[] = ['auto', 'ask', 'edit', 'plan', 'read']
const FOLLOW = ''
/** 기본 줄을 따름 (좁은 칸이라 짧게: 「정하는 차례」의 기본) */
const followBase = () => t('기본값', 'Default')
/** 노력의 짧은 이름 (표 안이라 「노력」을 빼고) */
const EFFORT_SHORT: Record<ChatEffort, () => string> = { low: () => t('낮음', 'Low'), medium: () => t('보통', 'Medium'), high: () => t('높음', 'High'), xhigh: () => t('더 높음', 'Extra high'), max: () => t('최대', 'Max') }

/** 줄 이름과 한 줄 설명 */
const rowName = (r: KindRow): [string, string] => (r === 'base' ? [t('기본', 'Default'), t('아래에서 고르지 않은 칸과 그 밖의 일(제목 짓기 · 묻기 등)', 'Cells not chosen below and other work (titles, questions)')] : ROLE[r]())

/**
 * 직접 고른 대화: 열린(보관하지 않은) 대화 가운데 그 종류의 값과 다른 계정이나 시작 권한을 직접 골라 도는 것
 * (계정 수는 서버 pickedAccounts와 같은 셈, 12/1. 시작 권한은 modeBy가 pick이고 지금 종류 값과 다를 때)
 */
function usePicked(s: AgentSettings, books: ReturnType<typeof useAccountBooks>['books']): Partial<Record<ConvKind, ChatRow[]>> {
  return pickedChats(useChatList().data?.chats ?? [], s, books)
}
/** usePicked의 셈 (시험용으로 나눔) */
export function pickedChats<C extends Pick<ChatRow, 'rid' | 'agent' | 'archived' | 'feedback' | 'record' | 'parent' | 'account' | 'accountBy' | 'modeBy' | 'write' | 'mode' | 'local'>>(chats: C[], s: Pick<AgentSettings, 'per' | 'kinds' | 'place'>, books: ReturnType<typeof useAccountBooks>['books']): Partial<Record<ConvKind, C[]>> {
  const out: Partial<Record<ConvKind, C[]>> = {}
  // 서버에서 도는 대화는 서버의 값과, 이 맥에서 도는 대화(local)는 이 맥의 값과 견준다 (맞추지 않은 맥에서 표가 이 맥 값일 때, 12/1 검토)
  const theirs = s.place?.theirs
  const server = theirs ? { per: theirs.per, kinds: theirs.kinds ?? s.kinds } : s
  for (const c of chats) {
    if (c.archived) continue
    const kind = convKindOf(c)
    const book = c.agent === 'claude-code' ? books.claude : c.agent === 'codex' ? books.codex : undefined
    const account = c.accountBy === 'pick' && !!book && (c.account ?? 'default') !== kindAccountOf(book, accountKindOf(kind), c.rid)
    const trust = c.modeBy === 'pick' && kind !== 'central' && trustOf(c) !== kindStart(c.local ? s : server, kind, c.agent).trust
    if (account || trust) (out[kind] ??= []).push(c)
  }
  return out
}

export function AgentKindTable({ s, save, locked }: { s: AgentSettings; save(p: AgentSettingsBody): void; locked: boolean }) {
  const acc = useAccountBooks()
  const picked = usePicked(s, acc.books)
  const [open, setOpen] = useState<ConvKind | null>(null)
  const models = useModels('claude-code').filter((m) => m.value !== 'default')
  const iso = s.isolation
  const put = (r: KindRow, v: Record<string, string | null>) => save({ kinds: { [r]: v } })
  // 기본 줄의 시작 권한은 Claude 에이전트 값(자동 허용이 기준으로 삼는 권한)과 함께 바꾼다: 자동 허용은 권한 이름의 기본값으로 (권한과 자동화 범위에서 바꿀 때와 같게)
  const saveBase = (v: string) => { const trust = TRUSTS.find((x) => x === v); if (trust) save({ kinds: { base: { trust } }, per: { 'claude-code': { trust, auto: null } } }) }
  return (
    <div className="ag-table-box ag-kind-box" data-ui="대화 종류별 설정">
      <table className="ag-table ag-kind-table">
        <thead><tr>
          <th>{t('대화 종류', 'Conversation kind')}</th>
          <th>{t('계정', 'Account')}</th>
          <th>{t('시작 권한', 'Starting permission')}</th>
          <th>{t('모델', 'Model')}</th>
          <th>{t('노력', 'Effort')}</th>
          <th>{t('격리', 'Isolation')}</th>
          <th>{t('직접 고름', 'Picked')}</th>
        </tr></thead>
        <tbody>
          {ROWS.map((r) => {
            const [name, desc] = rowName(r)
            const row = s.kinds[r], base = s.kinds.base
            const kidsPicked = r === 'base' ? [] : picked[r] ?? []
            // 전에 고른 버전 id(claude-fable-5-2)가 지금 목록의 최신 줄이면 그 줄로 보인다
            const saved = r === 'base' ? base.model ?? 'opus' : row.model
            const model = saved && knownModel(saved, models)
            const efforts = model ? effortsOf(model, models) : []
            return (<Fragment key={r}>
              <tr data-ui={r === 'base' ? '기본 줄' : '대화 종류 줄'} data-ui-item={name}>
                <td><span className="set-name" data-tip={desc}>{name}</span></td>
                {/* 계정은 에이전트마다 (Claude 위, Codex 아래): 로고로 가른다 */}
                <td data-label={t('계정', 'Account')}><div className="ag-kind-accts">{acc.kinds.map((k) => <span key={k} className="ag-name"><AgentLogo agent={k === 'claude' ? 'claude-code' : 'codex'} /><RolePick s={acc.books[k]!} role={r} name={`${name} · ${ACCOUNT_NAME[k]}`} pick={(id) => acc.pick(k, r, id)} /></span>)}</div></td>
                <td data-label={t('시작 권한', 'Starting permission')}>
                  {r === 'central' ? <TextButton data-ui="중앙 규칙 링크" href={href({ page: 'about', part: 'agents', anchor: 'central-rules' })}>{t('고정 · 중앙 규칙 ›', 'Fixed · Central rules ›')}</TextButton>
                    : <Select className="set-select" data-ui="시작 권한 고르기" disabled={locked} value={r === 'base' ? base.trust : row.trust ?? FOLLOW} aria-label={`${name} · ${t('시작 권한', 'Starting permission')}`}
                      onChange={(e) => (r === 'base' ? saveBase(e.target.value) : put(r, { trust: e.target.value || null }))}>
                      {r !== 'base' && <option value={FOLLOW}>{followBase()}</option>}
                      {TRUSTS.map((v) => <option key={v} value={v}>{TRUST_NAME[v]}</option>)}
                    </Select>}
                  {r === 'record' && <span className="ag-cell-sub">{t('질문은 늘 읽기만', 'Questions are always read only')}</span>}
                </td>
                <td data-label={t('모델', 'Model')}>
                  <Select className="set-select" data-ui="모델 고르기" disabled={locked} value={model ?? FOLLOW} aria-label={`${name} · ${t('모델', 'Model')}`}
                    onChange={(e) => put(r, e.target.value ? { model: e.target.value, effort: null } : { model: null })}>
                    {r !== 'base' && <option value={FOLLOW}>{followBase()}</option>}
                    {model && !models.some((m) => m.value === model) && <option value={model}>{model}</option>}
                    {models.map((m) => <option key={m.value} value={m.value}>{m.name}</option>)}
                  </Select>
                </td>
                <td data-label={t('노력', 'Effort')}>
                  {/* 노력은 그 줄의 모델을 고른 뒤에만 (모델이 기본을 따르면 노력도 기본을 따름, 12/1 시안) */}
                  {r !== 'base' && !row.model
                    ? <Select className="set-select" data-ui="노력 고르기" disabled value={FOLLOW} aria-label={`${name} · ${t('노력', 'Effort')}`} title={t('모델을 먼저 고르세요', 'Pick a model first')}><option value={FOLLOW}>{followBase()}</option></Select>
                    : !efforts.length ? <span className="muted">—</span>
                    : <Select className="set-select" data-ui="노력 고르기" disabled={locked} value={(r === 'base' ? base.effort ?? 'medium' : row.effort) ?? FOLLOW} aria-label={`${name} · ${t('노력', 'Effort')}`}
                      onChange={(e) => put(r, { effort: e.target.value || null })}>
                      {r !== 'base' && <option value={FOLLOW}>{followBase()}</option>}
                      {efforts.map((v: ChatEffort) => <option key={v} value={v}>{EFFORT_SHORT[v]()}</option>)}
                    </Select>}
                </td>
                <td data-label={t('격리', 'Isolation')}><IsolationCell r={r} iso={iso} /></td>
                <td data-label={kidsPicked.length ? t('직접 고른 대화', 'Picked in the conversation') : undefined}>
                  {kidsPicked.length > 0 && r !== 'base' && <TextButton data-ui="직접 고른 대화 수" aria-expanded={open === r} onClick={() => setOpen(open === r ? null : r)}>{t(`${kidsPicked.length}개 ›`, `${kidsPicked.length} ›`)}</TextButton>}
                </td>
              </tr>
              {open === r && kidsPicked.length > 0 && <tr className="ag-extra" data-ui="직접 고른 대화 목록"><td colSpan={7}>
                <ul className="ag-picked">{kidsPicked.map((c) => <li key={c.id}><TextButton href={href({ page: 'agent', id: c.id })}>{c.title}</TextButton></li>)}</ul>
              </td></tr>}
            </Fragment>)
          })}
        </tbody>
      </table>
      {acc.err && <p className="error-text">{acc.err}</p>}
    </div>
  )
}

/** 격리 칸 (보기만, 대화가 도는 컴퓨터가 계산): 켜짐 · 꺼짐(밖에서 돎) · 맡은 일을 따름, 못 띄우면 무채색 「못 띄움」과 까닭 */
function IsolationCell({ r, iso }: { r: KindRow; iso: AgentSettings['isolation'] }) {
  if (r === 'base' || !iso) return <span className="muted">—</span>
  const v = iso.kinds[r]
  if (v === 'follow') return <span className="muted">{t('맡은 일을 따름', 'Follows its task')}</span>
  if (v === 'off') return <span>{t('꺼짐', 'Off')}<span className="ag-cell-sub">{t('밖에서 돎', 'Runs outside')}</span></span>
  if (!iso.ready) return <span className="muted">{t('못 띄움', 'Unavailable')}{iso.why && <span className="ag-cell-sub">{iso.why}</span>}</span>
  return <span>{t('켜짐', 'On')}</span>
}
