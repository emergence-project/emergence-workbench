// 설정 › 에이전트 › 대화 기본 설정의 「계정 · 모델 · 노력」 (명세 138 「에이전트 설정을 줄이는 표」): 모든 대화가 쓰는 기본값 하나.
// 12/1의 대화 종류별 설정 표를 이것으로 바꿨다. 다른 값은 그 대화의 입력란에서 고른다. 중앙이 쓸 계정만 계정과 기기관리에서 따로 고른다 (NextAccounts.tsx, 명세 137).
// 계정은 에이전트마다(Claude · Codex), 모델 · 노력은 Claude 기준이다 (Codex · Gemini 대화에는 쓰지 않음)
import { accountKindOf, convKindOf } from '@rw/core'
import type { AgentSettings, AgentSettingsBody } from '@rw/core/contract/settings'
import { useState } from 'react'
import { ACCOUNT_NAME, BasePick, useAccountBooks } from './AgentAccountRoles'
import { useChatList } from './AgentChatParts'
import { AgentMergeNotice } from './AgentMergeNotice'
import { effortName } from './effortName'
import { effortsOf, kindAccountOf, useModels } from './AgentPick'
import { knownModel } from './modelLines'
import { AgentLogo } from './agentLogos'
import { CLAUDE_START_MODEL, type ChatRow } from './api'
import { t } from './i18n'
import { href } from './router'
import { Select } from './parts/Select'
import { SetRow } from './parts/SetRow'
import { TextButton } from './parts/Button'

/** 직접 고른 대화: 열린(보관하지 않은) 대화 가운데 따를 계정과 다른 계정을 직접 골라 도는 것 (서버 pickedAccounts와 같은 셈, 12/1) */
export function pickedChats<C extends Pick<ChatRow, 'rid' | 'agent' | 'archived' | 'feedback' | 'record' | 'parent' | 'account' | 'accountBy'>>(chats: C[], books: ReturnType<typeof useAccountBooks>['books']): C[] {
  return chats.filter((c) => {
    const book = c.agent === 'claude-code' ? books.claude : c.agent === 'codex' ? books.codex : undefined
    return !c.archived && c.accountBy === 'pick' && !!book && (c.account ?? 'default') !== kindAccountOf(book, accountKindOf(convKindOf(c)), c.rid)
  })
}

export function AgentDefaults({ s, save, locked }: { s: AgentSettings; save(p: AgentSettingsBody): void; locked: boolean }) {
  const acc = useAccountBooks()
  const picked = pickedChats(useChatList().data?.chats ?? [], acc.books)
  const [open, setOpen] = useState(false)
  const models = useModels('claude-code').filter((m) => m.value !== 'default')
  const base = s.kinds.base
  // 전에 고른 버전 id(claude-fable-5-2)가 지금 목록의 최신 줄이면 그 줄로 보인다
  const model = knownModel(base.model ?? CLAUDE_START_MODEL, models)
  const efforts = effortsOf(model, models)
  const modelName = t('모델', 'Model'), effort = t('노력', 'Effort')
  return (<>
    <AgentMergeNotice s={s} save={save} locked={locked} books={acc.books} pick={acc.pick} />
    <div className="set-rows" data-ui="대화 기본값">
      {acc.kinds.map((k) => {
        const name = t(`${ACCOUNT_NAME[k]} 계정`, `${ACCOUNT_NAME[k]} account`)
        return <SetRow key={k} ui="기본 계정 줄" item={ACCOUNT_NAME[k]} name={<span className="ag-name"><AgentLogo agent={k === 'claude' ? 'claude-code' : 'codex'} />{name}</span>}
          desc={k === 'claude' ? t('대화와 제목 짓기 · 묻기 등이 씁니다.', 'Used by conversations and by other work (titles, questions).') : undefined}>
          <BasePick s={acc.books[k]!} name={name} pick={(id) => acc.pick(k, 'base', id)} />
        </SetRow>
      })}
      <SetRow ui="기본 모델 줄" name={modelName} desc={t('Claude 대화가 씁니다. Codex · Gemini는 그 에이전트의 모델과 노력을 씁니다.', 'Used by Claude conversations. Codex and Gemini use their own model and effort.')}>
        <Select className="set-select" data-ui="모델 고르기" disabled={locked} value={model} aria-label={modelName} onChange={(e) => save({ kinds: { base: { model: e.target.value, effort: null } } })}>
          {!models.some((m) => m.value === model) && <option value={model}>{model}</option>}
          {models.map((m) => <option key={m.value} value={m.value}>{m.name}</option>)}
        </Select>
      </SetRow>
      {efforts.length > 0 && <SetRow ui="기본 노력 줄" name={effort}>
        <Select className="set-select" data-ui="노력 고르기" disabled={locked} value={base.effort ?? 'medium'} aria-label={effort} onChange={(e) => { const v = efforts.find((x) => x === e.target.value); if (v) save({ kinds: { base: { effort: v } } }) }}>
          {efforts.map((v) => <option key={v} value={v}>{effortName(v)}</option>)}
        </Select>
      </SetRow>}
      {picked.length > 0 && <SetRow ui="직접 고른 대화" name={t('다른 계정을 직접 고른 대화', 'Conversations with another account picked')}
        note={open && <ul className="ag-picked" data-ui="직접 고른 대화 목록">{picked.map((c) => <li key={c.id}><TextButton href={href({ page: 'agent', id: c.id })}>{c.title}</TextButton></li>)}</ul>}>
        <TextButton data-ui="직접 고른 대화 수" aria-expanded={open} onClick={() => setOpen(!open)}>{t(`${picked.length}개 ›`, `${picked.length} ›`)}</TextButton>
      </SetRow>}
    </div>
    {acc.err && <p className="error-text">{acc.err}</p>}
  </>)
}
