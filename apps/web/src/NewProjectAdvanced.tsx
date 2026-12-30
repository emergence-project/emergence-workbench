import { useQuery } from '@tanstack/react-query'
import { MADE_FORMATS, MADE_KEYS, MADE_NAMES, type MadeKey, type ProjectFormats } from '@rw/core'
import { latexApi } from './api'
import { t } from './i18n'
import { MADE_LABEL, madeName } from './madeFormats'
import type { Draft } from './newProject'
import { ListArea } from './parts/ListArea'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { Segmented } from './parts/Segmented'
import { SetRow } from './parts/SetRow'
import { ProjectStartRows } from './StartRows'
import { qk } from './queries'
import { currentUi } from './ui'

/** 알약으로 여는 하나 고르기 */
function Pick({ ui, name, value, list, disabled, onPick }: { ui: string; name: string; value: string; list: { value: string; label: string }[]; disabled: boolean; onPick(v: string): void }) {
  const items: MoreItem[] = list.map((o) => ({ id: o.value, label: o.label, checked: o.value === value, radio: { group: name }, onClick: () => onPick(o.value) }))
  return <MoreMenu pop ui={ui} tip={name} disabled={disabled} chip={{ label: <span className="pop-chip-t">{list.find((o) => o.value === value)?.label ?? list[0]?.label}</span> }} items={items} />
}

/** 새 프로젝트 창의 셋째 화면 「고급 설정」: 들르지 않아도 된다. 고르지 않은 것은 앱 설정을 따른다 */
export function NewProjectAdvanced({ d, disabled, set }: { d: Draft; disabled: boolean; set(patch: Partial<Draft>): void }) {
  const app = currentUi()
  // 슬라이드 서식은 프로젝트의 글에 쓰지 않는다
  const latex = useQuery({ queryKey: qk.latexSetup, queryFn: latexApi.get }).data
  const templates = (latex?.templates ?? []).filter((x) => x.kind === 'document')
  const format = (k: MadeKey, v: string) => { const n = MADE_NAMES[k], { [n]: _, ...rest } = d.formats; const next: ProjectFormats = v ? { ...rest, [n]: v } : rest; set({ formats: next }) }
  return <>
    <label className="td-f np-rules">
      <span className="td-lab"><span>{t('에이전트가 지킬 것 (선택)', 'Rules for the agent (optional)')}</span></span>
      <ListArea className="td-in td-ta" rows={2} maxLength={20_000} value={d.rules} data-ui="에이전트가 지킬 것" placeholder={t('예: 원문의 표기는 고치지 않는다', 'For example: keep the spelling of the sources')} onText={(rules) => set({ rules })} />
    </label>
    <div className="set-rows np-adv">
      <ProjectStartRows value={d.chat} disabled={disabled} onChange={(chat) => set({ chat })} />
      <SetRow ui="결과물 파일 형식" name={t('결과물 파일 형식', 'Output file formats')} desc={t('보고서 · 표 · 그림 · 슬라이드의 파일 종류', 'File types of reports, tables, figures and slides')}>
        <Segmented role="radiogroup" aria-label={t('결과물 파일 형식', 'Output file formats')}>
          {[false, true].map((v) => <button key={String(v)} type="button" role="radio" aria-checked={d.picking === v} className={d.picking === v ? 'on' : ''} onClick={() => set({ picking: v })}>{v ? t('직접 고르기', 'Choose') : t('자동', 'Automatic')}</button>)}
        </Segmented>
      </SetRow>
      {d.picking && <dl className="np-formats" data-ui="결과물 형식 고르기">{MADE_KEYS.map((k) => (
        <div key={k}><dt>{MADE_LABEL[k]}</dt><dd><Pick ui={`${MADE_NAMES[k]} 형식 고르기`} name={t(`${MADE_LABEL[k]} 파일 형식`, `${MADE_LABEL[k]} format`)} disabled={disabled} value={d.formats[MADE_NAMES[k]] ?? ''} onPick={(v) => format(k, v)} list={[
          // 앱 설정이 자동이 아니면 그 값을 함께 보이고, 「자동」을 따로 고를 수 있다
          { value: '', label: app[k] === 'auto' ? t('자동', 'Automatic') : t(`앱 설정 (${madeName(k, app[k])})`, `App setting (${madeName(k, app[k])})`) },
          ...MADE_FORMATS[k].filter((v) => v !== 'auto' || app[k] !== 'auto').map((v) => ({ value: v, label: madeName(k, v) })),
        ]} /></dd></div>
      ))}</dl>}
      <SetRow ui="PDF 서식" name={t('PDF 서식', 'PDF template')} desc={t('LaTeX로 쓴 글의 글꼴 · 여백 · 단 수', 'Font, margins and columns of LaTeX documents')}>
        <Pick ui="PDF 서식 고르기" name={t('PDF 서식', 'PDF template')} disabled={disabled} value={d.template} onPick={(template) => set({ template })} list={[{ value: '', label: t('자동', 'Automatic') }, ...templates.map((x) => ({ value: x.id, label: x.name }))]} />
      </SetRow>
    </div>
  </>
}
