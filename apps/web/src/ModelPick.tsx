import type { ChatEffort } from './api'
import type { Settings } from './ChatComposer'
import { AccountChoices, AgentChoices, agentSwitch, effortsOf, familyName, familyOf, fitEffort, modelFamilies, modelName, pickFamily, useComposerAccount, useModels } from './AgentPick'
import { agentOf } from './agentKind'
import { AgentLogo } from './agentLogos'
import { t } from './i18n'
import { Icon } from './icons'
import { PopButton } from './parts/PopButton'

export const EFFORT_NAME: Record<ChatEffort, string> = { low: t('노력 낮음', 'Low effort'), medium: t('노력 보통', 'Medium effort'), high: t('노력 높음', 'High effort'), xhigh: t('노력 더 높음', 'Extra-high effort'), max: t('노력 최대', 'Max effort') }
/** Codex 모델 id 뒤의 깊이 이름 (모르는 깊이는 그대로) */
export const effortLabel = (suffix: string) => Object.entries(EFFORT_NAME).find(([k]) => k === suffix)?.[1] ?? (suffix ? t(`노력 ${suffix}`, `Effort ${suffix}`) : t('노력 기본', 'Default effort'))
/** 생각 깊이: 막대 of개 가운데 level개가 진하다 (글 없이도 깊이가 보이게) */
function EffortGauge({ level, of }: { level: number; of: number }) {
  const w = 14 / of
  return <svg className="ac-gauge" viewBox="0 0 16 16" aria-hidden>{Array.from({ length: of }, (_, i) => { const h = 4 + (9 * (i + 1)) / of; return <rect key={i} className={i < level ? 'on' : ''} x={1 + i * w} y={14.5 - h} width={Math.max(1.4, w - 1.2)} height={h} rx="0.7" /> })}</svg>
}

/**
 * 에이전트 · 모델 · 계정과 생각 깊이 고르기. 대화 입력란(ChatComposer.tsx)과 작업을 새 대화에 맡기는 창(TaskStart.tsx)이 같은 것을 쓴다 (명세 108).
 * fixed = 이미 시작한 대화라 에이전트는 바꾸지 못한다
 */
export function ModelPick({ settings, rid, fixed, onSettings }: { settings: Settings; rid: string; fixed?: boolean; onSettings(s: Partial<Settings>): void }) {
  const models = useModels(settings.agent)
  const account = useComposerAccount(settings, rid)
  const efforts = effortsOf(settings.model, models)
  const fam = familyOf(settings.model, models)
  // 생각 깊이 고르기: Claude는 effort 칸, Codex는 모델 id 뒤의 깊이(gpt-…/high). 기본 모델이면 실제로 도는 모델의 깊이를 고르면 그 모델로 바뀐다
  const variants = (fam.family?.variants.length ? fam.family : fam.real)?.variants ?? []
  const thinking: { key: string; name: string; on: boolean; pick: Partial<Settings> }[] = variants.length > 1
    ? variants.map((v) => ({ key: v.value, name: effortLabel(v.suffix), on: settings.model !== 'default' && v.value === settings.model, pick: { model: v.value } }))
    : efforts.map((m) => ({ key: m, name: EFFORT_NAME[m], on: settings.effort === m, pick: { effort: m } }))
  const thinkingNow = variants.length > 1 ? (settings.model === 'default' ? t(`${effortLabel(fam.suffix)} (기본)`, `${effortLabel(fam.suffix)} (default)`) : effortLabel(fam.suffix)) : EFFORT_NAME[settings.effort]
  return (
    <span className="ac-compose-model">
    <PopButton ui="모델 고르기" tip={t(`에이전트 · 모델: ${familyName(settings.model, models)}`, `Agent · model: ${familyName(settings.model, models)}`) + (account?.tip ?? '')} label={<><AgentLogo agent={agentOf(settings.agent)} /><span className="ac-pop-text">{familyName(settings.model, models)}</span>{account?.name && <span className="ac-pop-acct muted" data-ui="입력란 계정">{account.name}</span>}<span className="ac-pop-text">▾</span></>}>
      {(close) => <>
        <AgentChoices agent={settings.agent} fixed={fixed} onPick={(a) => { close(); if (a !== settings.agent) onSettings(agentSwitch(a, settings.trust)) }} />
        <div className="ac-pop-h">{t('모델', 'Model')}</div>
        {/* 「기본 모델」은 고르지 않는다 (11/20): 정한 모델로 시작해 여기서 바꾼다 */}
        {modelFamilies(models).filter((f) => f.base !== 'default').map((f) => {
          const on = (fam.family?.base ?? '') === f.base
          const value = pickFamily(f, fam.suffix)
          return <button key={f.base} role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { close(); onSettings({ model: value, ...fitEffort(settings.effort, effortsOf(value, models)) }) }}><span className="ac-pop-check" aria-hidden>{on ? Icon.check : null}</span>{f.base === 'default' ? modelName('default', models).replace(/ \(.*\)$/, '') : f.name}</button>
        })}
        {/* 계정 (11/16 "계정 전환을 쉽게", 12/1 설정을 따름 · 직접 고름): 이 대화만 다른 계정으로. 다음 차례부터 */}
        {account && <AccountChoices a={account} onPick={(id) => { close(); if (id) onSettings({ account: id }) }} />}
      </>}
    </PopButton>
    {thinking.length > 0 && (
      <PopButton ui="생각 고르기" tip={t(`노력: ${thinkingNow}`, `Effort: ${thinkingNow}`)} label={<><EffortGauge level={thinking.findIndex((o) => o.on) + 1} of={thinking.length} /><span className="ac-pop-text">{thinkingNow} ▾</span></>}>
        {(close) => thinking.map((o) => <button key={o.key} role="menuitemradio" aria-checked={o.on} className={o.on ? 'on' : ''} onClick={() => { close(); onSettings(o.pick) }}><span className="ac-pop-check" aria-hidden>{o.on ? Icon.check : null}</span>{o.name}</button>)}
      </PopButton>
    )}
    </span>
  )
}
