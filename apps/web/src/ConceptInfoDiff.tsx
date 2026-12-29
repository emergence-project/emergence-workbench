import { changedFields, infoText, INFO_FIELDS, parseInfo, type InfoField } from '@rw/core/contract/conceptInfo'
import { useState } from 'react'
import { t } from './i18n'
import { ScopePick, scopeName } from './ScopePick'
import { useSubjects } from './SubjectPicker'

/**
 * 수정 검토의 「정보」 변경사항 (12/23): 에이전트가 고친 개념노트 머리말의 칸들. 문단과 같은 줄 · 카드에 그 글 대신 들어간다
 * (수정 검토 화면 · 좁은 칸의 작은 검토 · 제안 카드). 바뀐 칸만 보이고, 한쪽에만 있는 값을 칠한다
 */
const LABEL: Record<InfoField, () => string> = {
  subjects: () => t('분류', 'Subjects'), aliases: () => t('다른 이름', 'Other names'), related: () => t('관련 개념', 'Related concepts'), sources: () => t('출처', 'Sources'), scope: () => t('지식 종류', 'Kind of knowledge'),
}
/** 한 줄에 하나씩 적는 칸들. 지식 종류는 둘 중 하나를 고른다 */
const LISTS = INFO_FIELDS.filter((f) => f !== 'scope')

/** text를 보인다. other = 맞은편 글, side = 이 글이 전인가 후인가(칠의 색) */
export function InfoText({ text, other, side }: { text: string; other: string; side: 'del' | 'add' }) {
  const { tree } = useSubjects()
  const info = parseInfo(text), against = parseInfo(other)
  if (!info) return <pre className="ae-text">{text}</pre>
  const name = (f: InfoField, v: string) => (f === 'subjects' ? tree?.items.find((s) => s.id === v)?.name ?? v : f === 'scope' ? scopeName(true) : v)
  return (
    <dl className="ci-info" data-ui="정보 변경사항">
      {(against ? changedFields(info, against) : INFO_FIELDS).map((f) => (
        <div key={f}>
          <dt>{LABEL[f]()}</dt>
          <dd>{info[f].length
            ? info[f].map((v) => <span key={v} className={against && !against[f].includes(v) ? side : ''} title={f === 'subjects' ? v : undefined}>{name(f, v)}</span>)
            : <span className={f === 'scope' ? (against ? side : '') : 'ci-none'}>{f === 'scope' ? scopeName(false) : t('없음', 'None')}</span>}</dd>
        </div>
      ))}
    </dl>
  )
}

/** 정보를 직접 고치기: 칸마다 한 줄에 값 하나. 고친 글은 정보 조각 그대로 돌려준다 */
export function InfoEdit({ value, onChange }: { value: string; onChange(text: string): void }) {
  const [lines, setLines] = useState<Record<InfoField, string>>(() => {
    const v = parseInfo(value), of = (f: InfoField) => v?.[f].join('\n') ?? ''
    return { subjects: of('subjects'), aliases: of('aliases'), related: of('related'), sources: of('sources'), scope: of('scope') }
  })
  const write = (f: InfoField, s: string) => {
    const next = { ...lines, [f]: s }
    setLines(next)
    const of = (x: InfoField) => next[x].split('\n').map((v) => v.trim()).filter(Boolean)
    onChange(infoText({ subjects: of('subjects'), aliases: of('aliases'), related: of('related'), sources: of('sources'), scope: of('scope') }))
  }
  return (
    <div className="ci-edit" data-ui="정보 고치기 칸">
      <p className="muted">{t('한 줄에 하나씩 적습니다. 분류는 분류 ID로 적습니다.', 'One value per line. Write subjects as subject IDs.')}</p>
      {LISTS.map((f) => (
        <label key={f}>{LABEL[f]()}
          <textarea className="ae-edit" value={lines[f]} rows={Math.min(6, Math.max(1, lines[f].split('\n').length))} onChange={(e) => write(f, e.target.value)} />
        </label>
      ))}
      <div>{LABEL.scope()}<ScopePick shared={!!lines.scope} onChange={(on) => write('scope', on ? 'shared' : '')} /></div>
    </div>
  )
}
