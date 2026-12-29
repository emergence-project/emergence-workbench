// 에이전트가 만드는 형식의 이름과, 프로젝트 수정 창의 고르기 (명세 163). 앱 전체의 값은 설정 › 작업물(OutputFormatSettings.tsx)
import { MADE_FORMATS, MADE_KEYS, MADE_NAMES, type MadeKey, type ProjectFormats } from '@rw/core'
import type { InfoBody } from '@rw/core/contract/research'
import { t } from './i18n'
import { Select } from './parts/Select'
import { currentUi } from './ui'

export const madeName = (k: MadeKey, v: string): string => (v === 'auto' ? t('자동', 'Automatic') : k === 'makeSlides' && v === 'tex' ? 'tex (beamer)' : v)
export const MADE_LABEL: Record<MadeKey, string> = {
  makeReport: t('보고서', 'Reports'), makeTable: t('표', 'Tables'), makeFigure: t('그림', 'Figures'), makeSlides: t('슬라이드', 'Slides'),
}

/** 저장할 때 보낼 칸: 바뀐 것만, 지운 것은 null. 바뀐 것이 없으면 undefined */
export function formatsPatch(before: ProjectFormats, now: ProjectFormats): InfoBody['outputFormats'] {
  const out: NonNullable<InfoBody['outputFormats']> = {}
  if (before.report !== now.report) out.report = now.report ?? null
  if (before.table !== now.table) out.table = now.table ?? null
  if (before.figure !== now.figure) out.figure = now.figure ?? null
  if (before.slides !== now.slides) out.slides = now.slides ?? null
  return Object.keys(out).length ? out : undefined
}

/** 만드는 형식 넷. 첫 선택 「앱 설정을 따름」은 지금 앱의 값을 함께 보인다 */
export function ProjectFormatFields({ value, onChange }: { value: ProjectFormats; onChange(next: ProjectFormats): void }) {
  const app = currentUi()
  return <div data-ui="프로젝트 작업물 형식"><span className="td-lab">{t('에이전트가 만드는 형식', 'Formats agents make')}</span><dl className="pp-fields made-fields">
    {MADE_KEYS.map((k) => { const n = MADE_NAMES[k]; return [
      <dt key={k}>{MADE_LABEL[k]}</dt>,
      <dd key={`${k}-pick`}><Select data-ui="만드는 형식 고르기" data-ui-item={n} aria-label={t(`${MADE_LABEL[k]} 형식`, `${MADE_LABEL[k]} format`)} value={value[n] ?? ''}
        onChange={(e) => { const { [n]: _, ...rest } = value; onChange(e.target.value ? { ...rest, [n]: e.target.value } : rest) }}>
        <option value="">{t(`앱 설정을 따름 (${madeName(k, app[k])})`, `As in app settings (${madeName(k, app[k])})`)}</option>
        {MADE_FORMATS[k].map((v) => <option key={v} value={v}>{madeName(k, v)}</option>)}
      </Select></dd>,
    ] })}
  </dl></div>
}
