import type { ReactNode } from 'react'
import { t } from './i18n'

/**
 * 문서 정보 칸의 공통 절 「기본정보」 (11/30 사용자 결정 「화면 결정 모음」 8f, 댓글 「기본적이고 공통적으로 둘 수 있는 이름을 우선 두고,
 * 해당 문서에 한정적인 것을 이후 섹션에서」): 모든 문서가 같은 이름 · 같은 차례로 쓴다 — 이름 · 종류 · 상태 · 요약 · 파일 · 고친 때.
 * 값이 없는 칸은 숨긴다(이름은 본문에 제목이 크게 없을 때만 넘긴다). 그 문서에만 있는 것은 이 절 아래 문서만의 절에 둔다:
 * 목록이 있으면 접는 절(RightSidebar의 InfoSection), 한 줄 값뿐이면 아래 InfoFacts(맡긴 일 보고서의 TaskInfo.tsx).
 * 한 줄 값만 담아 접지 않는다(8d: 목록이 있는 절만 접음). 모양은 styles/parts/doc-info.css.
 */
export interface BasicInfoFields {
  /** 본문에 제목이 크게 없을 때만 */
  name?: ReactNode
  kind?: ReactNode
  state?: ReactNode
  summary?: ReactNode
  file?: ReactNode
  /** 마지막으로 고친 때와 누가 (소개 절은 마지막 업데이트 #번호와 날짜) */
  changed?: ReactNode
}

export function BasicInfo(f: BasicInfoFields) {
  return (
    <InfoFacts label={t('기본정보', 'Basic info')} ui="기본정보" rows={[
      ['이름', t('이름', 'Name'), f.name],
      ['종류', t('종류', 'Kind'), f.kind],
      ['상태', t('상태', 'Status'), f.state],
      ['요약', t('요약', 'Summary'), f.summary],
      ['파일', t('파일', 'File'), f.file],
      ['고친 때', t('고친 때', 'Last changed'), f.changed],
    ]} />
  )
}

/** 칸 하나: [data-ui 이름, 보이는 이름, 값] */
export type InfoFact = [ui: string, label: string, value: ReactNode]

/**
 * 한 줄 값만 담은 절 (기본정보와 같은 모양, 접지 않음): 문서만의 절 가운데 목록이 없는 것(맡긴 일 보고서의 「보고서」 등, 8d).
 * 값이 없는 칸은 숨기고, 칸이 하나도 없으면 절을 그리지 않는다(8f)
 */
export function InfoFacts({ label, ui, rows }: { label: string; ui: string; rows: InfoFact[] }) {
  const shown = rows.filter(([, , v]) => v !== undefined && v !== null && v !== false && v !== '')
  if (!shown.length) return null
  return (
    <section className="doc-basic" data-ui={ui}>
      <h3 className="rs-label">{label}</h3>
      <dl className="doc-basic-list">
        {shown.map(([key, name, v]) => <div key={key} className="doc-basic-row" data-ui={key}><dt>{name}</dt><dd>{v}</dd></div>)}
      </dl>
    </section>
  )
}
