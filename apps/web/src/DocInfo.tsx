import { useEffect, useState, type ReactNode } from 'react'
import type { FileLastChange } from './api'
import { Icon } from './icons'
import { toggleInfoEditing, useInfoEditing } from './noteScreen'
import { IconButton } from './parts/Button'
import { t } from './i18n'

/**
 * 문서 정보 칸의 공통 절 「기본정보」 (11/30 사용자 결정 「화면 결정 모음」 8f, 댓글 「기본적이고 공통적으로 둘 수 있는 이름을 우선 두고,
 * 해당 문서에 한정적인 것을 이후 섹션에서」): 모든 문서가 같은 이름 · 같은 차례로 쓴다 — 이름 · 종류 · 상태 · 요약 · 파일 · 고친 때.
 * 값이 없는 칸은 숨긴다(이름은 본문에 제목이 크게 없을 때만 넘긴다). 그 문서에만 있는 것은 이 절 아래 문서만의 절에 둔다:
 * 목록이 있으면 접는 절(RightSidebar의 InfoSection), 한 줄 값뿐이면 아래 InfoFacts(보고서 · 논문 · 그림, 8d).
 * 행동 단추는 그 값의 칸 안에 값 뒤로 둔다(8f ④, InfoActs). 고친 때는 마지막 커밋(8e, lastChangeText · useLastChange). 모양은 styles/parts/doc-info.css.
 */
export interface BasicInfoFields {
  /** 본문에 제목이 크게 없을 때만 */
  name?: ReactNode
  kind?: ReactNode
  state?: ReactNode
  summary?: ReactNode
  file?: ReactNode
  /** 쓴 이 (노트와 개념노트, writersText) */
  writers?: ReactNode
  /** 마지막으로 고친 때와 누가 (소개 절은 마지막 업데이트 #번호와 날짜, 그 밖은 lastChangeText) */
  changed?: ReactNode
}

/** 기본정보 칸의 data-ui 이름 (BasicInfo의 wide에 쓴다) */
const BASIC_UI: Record<keyof BasicInfoFields, string> = { name: '이름', kind: '종류', state: '상태', summary: '요약', file: '파일', writers: '쓴 이', changed: '고친 때' }

export function BasicInfo({ wide = [], act, more = [], ...f }: BasicInfoFields & {
  /** 공통 칸 아래에 더하는 줄: 문서가 아닌 앱 화면의 「소개」 (ScreenInfo.tsx). 문서만의 값은 아래 InfoFacts에 둔다 */
  more?: InfoFact[]
  /** 값이 이름 아래 온 폭을 쓰는 칸 (연필을 켠 입력란 · 고르기 등) */
  wide?: (keyof BasicInfoFields)[]
  /** 절 이름 줄 끝의 단추 (보기 단추를 쓰는 노트 문서의 고치기 연필, InfoEditButton) */
  act?: ReactNode
}) {
  return (
    <InfoFacts label={t('기본정보', 'Basic info')} ui="기본정보" act={act} wide={wide.map((k) => BASIC_UI[k])} rows={[
      ['이름', t('이름', 'Name'), f.name],
      ['종류', t('종류', 'Kind'), f.kind],
      ['상태', t('상태', 'Status'), f.state],
      ['요약', t('요약', 'Summary'), f.summary],
      ['파일', t('파일', 'File'), f.file],
      ['쓴 이', t('쓴 이', 'Written by'), f.writers],
      ['고친 때', t('고친 때', 'Last changed'), f.changed],
      ...more,
    ]} />
  )
}

/** 칸 하나: [data-ui 이름, 보이는 이름, 값] */
export type InfoFact = [ui: string, label: string, value: ReactNode]

/**
 * 한 줄 값만 담은 절 (기본정보와 같은 모양, 접지 않음): 문서만의 절 가운데 목록이 없는 것(보고서의 「보고서」, 논문의 「서지」 · 「연결」, 그림의 「그림」, 8d).
 * 값이 없는 칸은 숨기고, 칸이 하나도 없으면 절을 그리지 않는다(8f)
 */
export function InfoFacts({ label, ui, rows, wide = [], act }: {
  label: string; ui: string; rows: InfoFact[]
  /** 절 이름 줄 끝의 단추 */
  act?: ReactNode
  /** 값이 이름 아래 온 폭을 쓰는 칸의 data-ui 이름 (연필을 켠 입력란 · 고르기 등) */
  wide?: string[]
}) {
  const shown = rows.filter(([, , v]) => v !== undefined && v !== null && v !== false && v !== '')
  if (!shown.length) return null
  return (
    <section className="doc-basic" data-ui={ui}>
      <h3 className="rs-label">{label}{act && <span className="doc-basic-act">{act}</span>}</h3>
      <dl className="doc-basic-list">
        {shown.map(([key, name, v]) => <div key={key} className={`doc-basic-row${wide.includes(key) ? ' wide' : ''}`} data-ui={key}><dt>{name}</dt><dd>{v}</dd></div>)}
      </dl>
    </section>
  )
}

/** 기본정보 줄 끝의 고치기 연필 (명세 70 정보 패널: 노트 문서는 머리줄에 보기 단추가 있어 연필이 이리로 온다). 평소에는 값만, 켜면 고칠 칸이 열린다 */
export function InfoEditButton() {
  const editing = useInfoEditing()
  return <IconButton sm on={editing} data-ui="정보 고치기" aria-pressed={editing} className="tip-end"
    data-tip={infoEditTip(editing)} aria-label={infoEditTip(false)} onClick={() => void toggleInfoEditing()}>{Icon.pencil}</IconButton>
}

/** 정보 고치기 연필의 풍선말 (머리줄 연필과 기본정보 줄 끝 연필이 함께 쓴다) */
export const infoEditTip = (editing: boolean) => (editing ? t('편집 완료', 'Done editing') : t('수정 — 정보', 'Edit info'))

/** 값 뒤의 행동 단추 (8f ④: 「열기」 · 「복사」처럼 그 값에 하는 일은 그 칸 안에) */
export function InfoActs({ children }: { children: ReactNode }) {
  return <span className="doc-acts">{children}</span>
}

/**
 * 「고친 때」의 값 (11/30 「화면 결정 모음」 8e): 그 파일의 마지막 커밋(쓴 날짜 · 누가)과, 커밋하지 않은 고침이 있으면 「올리기 전 고침 있음」.
 * 에이전트는 이름(Claude · Codex …), 사람은 「나」(버전 기록과 같게). 읽지 못했거나 git이 아니면 undefined라 칸이 숨는다
 */
export function lastChangeText(last: FileLastChange | null | undefined): ReactNode {
  if (!last || (!last.commit && !last.uncommitted)) return undefined
  const who = last.commit ? [...new Set(last.commit.authors.map((a) => (a.agent ? a.name : t('나', 'Me'))))].join(', ') : ''
  const pending = last.uncommitted && <span className="muted" title={t('커밋하지 않은 고침이 있습니다. 앞의 날짜에는 들지 않습니다', 'There are uncommitted changes. The date before does not include them')}>{t('올리기 전 고침 있음', 'Changes not yet committed')}</span>
  if (!last.commit) return pending
  return <>
    <span title={fullDate(last.commit.at)}>{monthDay(last.commit.at)}</span>{who && ` · ${who}`}
    {pending && <> · {pending}</>}
  </>
}

/** 「쓴 이」의 값 (명세 156): 이 파일을 고친 모두, 먼저 쓴 이부터. 에이전트는 이름, 사람은 「나」. 기록이 없으면 undefined라 칸이 숨는다 */
export function writersText(last: FileLastChange | null | undefined): string | undefined {
  return [...new Set((last?.writers ?? []).map((a) => (a.agent ? a.name : t('나', 'Me'))))].join(', ') || undefined
}

/**
 * 「고친 때」를 읽는다. key(문서 · 파일과 다시 읽을 때를 담은 글)가 바뀔 때마다 다시 읽고, 실패하면 null(칸을 숨김).
 * key가 null이면 읽지 않는다
 */
export function useLastChange(key: string | null, load: () => Promise<FileLastChange>): FileLastChange | null {
  const [last, setLast] = useState<FileLastChange | null>(null)
  useEffect(() => {
    if (key === null) { setLast(null); return }
    let live = true
    load().then((l) => { if (live) setLast(l) }).catch(() => { if (live) setLast(null) })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return last
}

/** 11/29 */
const monthDay = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.getMonth() + 1}/${d.getDate()}` }
/** 2026-11-29 14:02 */
const fullDate = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return Number.isNaN(d.getTime()) ? iso : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
