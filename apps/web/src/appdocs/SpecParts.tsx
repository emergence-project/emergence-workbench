import { useState, type ReactNode } from 'react'
import { BRIEF_COUNT, writtenUnits, type SpecDoc } from '@rw/core'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Fold } from './docParts'
import { firstLine, type ReportName, type SpecReport } from './text'

export const PART_NAMES: Record<ReportName, string> = {
  목표: t('목표', 'Goal'), 배경: t('배경', 'Background'), 변경: t('변경', 'Change'), '정할 것': t('정할 것', 'To decide'), 위험: t('위험', 'Risk'), '확인할 것': t('확인할 것', 'To check'),
  '작업 계획': t('작업 계획', 'Work plan'), '완료 조건': t('완료 조건', 'Done when'), '하지 않을 것': t('하지 않을 것', 'Not doing'), '건드릴 영역': t('건드릴 영역', 'Areas touched'), 참고: t('참고', 'Notes'), 승인: t('승인', 'Approval'),
}

/** 명세를 보고서처럼 보인다 (12/26 사용자 결정): 「승인할 내용」 여섯 칸은 펼치고, 「자세한 내용」 여섯 칸은 한 줄씩 두고 누르면 편다. 번호와 차례는 모든 명세에서 같다 */
export function SpecParts({ report, spec, risk, opts, facts }: { report: SpecReport; spec: SpecDoc; risk: string[]; opts: RenderOptions; /** 앱이 적는 것: 고위험 파일 · 견준 결과 */ facts: ReactNode }) {
  const brief = report.parts.slice(0, BRIEF_COUNT), detail = report.parts.slice(BRIEF_COUNT).filter((p) => p.text !== null)
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set()), all = detail.every((p) => open.has(p.n))
  const flip = (n: number) => setOpen((was) => { const now = new Set(was); if (!now.delete(n)) now.add(n); return now })
  const hint = (name: ReportName, text: string): string => {
    if (name === '작업 계획') { const units = writtenUnits(text); if (units.length) return units.map((u) => `PR ${u.id}${u.name ? ` ${u.name}` : ''}`).join(' · ') }
    if (name === '완료 조건' && spec.conditions.countable && spec.conditions.total) return `${spec.conditions.done}/${spec.conditions.total}`
    if (name === '건드릴 영역' && spec.paths.length) return [t(`파일 ${spec.paths.length}`, `Files: ${spec.paths.length}`), ...(risk.length ? [t(`고위험 · 잠긴 파일 ${risk.length}`, `High-risk or locked: ${risk.length}`)] : [])].join(' · ')
    return name === '참고' && report.extra.length ? report.extra.join(' · ') : firstLine(text)
  }
  return <>
    <section className="ad-parts" data-ui="승인할 내용">
      <p className="ad-parts-name">{t('승인할 내용', 'What you approve')}{spec.approved && <span data-ui="승인할 내용의 승인">{t('승인함', 'Approved')}</span>}</p>
      {brief.map((p) => <div key={p.n} className="ad-part" data-ui="명세의 칸" data-ui-item={p.name}>
        <h2><span className="ad-part-n">{p.n}</span>{PART_NAMES[p.name]}</h2>
        <div className="ad-part-text">{p.text === null ? <p className="muted">{t('적혀 있지 않음', 'Not written')}</p> : <ObsidianMarkdown text={p.text} options={opts} />}</div>
      </div>)}
      {facts}
    </section>
    {detail.length > 0 && <section className="ad-parts" data-ui="자세한 내용">
      <p className="ad-parts-name">{t('자세한 내용', 'Details')}<Fold on={all} set={(on) => setOpen(new Set(on ? detail.map((p) => p.n) : []))} /></p>
      {detail.map((p) => <div key={p.n} className="ad-part-fold" data-ui="명세의 칸" data-ui-item={p.name}>
        <button className="ad-part-row" data-ui="칸 펼치기" aria-expanded={open.has(p.n)} onClick={() => flip(p.n)}>
          <span className="ad-part-title"><span className="ad-part-n">{p.n}</span>{PART_NAMES[p.name]}</span><span className="ad-part-hint">{!open.has(p.n) && hint(p.name, p.text!)}</span><span className="muted" aria-hidden>{open.has(p.n) ? '▴' : '▾'}</span>
        </button>
        {open.has(p.n) && <div className="ad-part-text"><ObsidianMarkdown text={p.text!} options={opts} /></div>}
      </div>)}
    </section>}
  </>
}
