// 설정 › 작업물 (명세 163): 에이전트가 만드는 형식을 고르고, 작업물을 누르면 열리는 곳을 형식의 묶음마다 고른다. 묶음과 값은 @rw/core output-formats.ts, 누르기는 outputOpen.ts
import type { ReactNode } from 'react'
import { APP_ONLY_FORMATS, MADE_FORMATS, MADE_KEYS, type MadeKey, OPEN_GROUPS, OPEN_GROUP_KEYS, type OpenGroup, type UiSettings } from '@rw/core'
import { t } from './i18n'
import { opensOtherApps } from './outputOpen'
import { href } from './router'
import { SecHead } from './parts/PageHead'
import { TextButton } from './parts/Button'
import { madeName } from './madeFormats'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { SetRow } from './parts/SetRow'

const ROWS: Record<OpenGroup, { name: string; desc: ReactNode }> = {
  openText: { name: t('글', 'Text'), desc: t('앱에서 보고 고칩니다.', 'Read and edit in the app.') },
  openLatex: { name: 'LaTeX', desc: <>{t('앱에서 보고 고칩니다. 서식과 명령어는 ', 'Read and edit in the app. Templates and macros are in ')}<TextButton href={href({ page: 'settings', part: 'latex' })}>{t('설정 › 문서', 'Settings › Documents')}</TextButton>{t('에서 정합니다.', '.')}</> },
  openTable: { name: t('표', 'Tables'), desc: t('앱에서 표로 보고 칸을 고칩니다.', 'Shown as a table in the app, with editable cells.') },
  openWeb: { name: t('웹 쪽', 'Web pages'), desc: t('앱은 바깥 연결을 막고 엽니다. 다른 앱(브라우저)은 막지 않습니다.', 'The app blocks outside connections. Another app (the browser) does not.') },
  openImage: { name: t('그림', 'Images'), desc: t('앱에서 봅니다. svg는 글과 레전드도 고칩니다.', 'Shown in the app. Text and legends in svg can be edited.') },
  openPdf: { name: 'PDF', desc: t('앱에서 보고 댓글을 답니다.', 'Read and comment in the app.') },
  openData: { name: t('자료', 'Data'), desc: t('앱에서 글로 봅니다.', 'Shown as text in the app.') },
}
const PLACE = { app: t('앱에서 열기', 'In the app'), system: t('다른 앱으로 열기', 'In another app') }
const named = (name: string, exts: readonly string[]) => (exts.length === 1 && exts[0] === name.toLowerCase() ? name : `${name} · ${exts.join(', ')}`)

const MADE: Record<MadeKey, { name: string; desc: string }> = {
  makeReport: { name: t('보고서', 'Reports'), desc: t('pdf를 고르면 고칠 수 있는 원본도 함께 건넵니다.', 'With pdf, the editable source is handed over too.') },
  makeTable: { name: t('표', 'Tables'), desc: t('계산 결과와 데이터의 표입니다.', 'Tables of computed results and data.') },
  makeFigure: { name: t('그림', 'Figures'), desc: t('맡기면 앱에서 고칠 수 있는 tikz로 건넵니다. png나 pdf를 고르면 원본도 함께 건넵니다.', 'Left to the agent, it is tikz that you can edit in the app. With png or pdf, the source is handed over too.') },
  makeSlides: { name: t('슬라이드', 'Slides'), desc: t('html은 앱에서 글과 배치를 고칩니다.', 'With html, you can edit words and layout in the app.') },
}

/** 에이전트가 만드는 형식 (명세 163 PR 2). 고를 것이 넷 이상이면 고르기 상자, 셋 이하면 버튼 묶음 (화면 규칙) */
function MadeFormatSettings({ ui, onChange }: { ui: UiSettings; onChange(patch: Partial<UiSettings>): void }) {
  return <section data-ui="에이전트가 만드는 형식">
    <SecHead><h2>{t('에이전트가 만드는 형식', 'Formats agents make')}</h2></SecHead>
    <p className="set-desc">{t('에이전트가 작업물을 만들 때 쓰는 형식입니다. 대화에서 다르게 말하면 그 말이 먼저입니다. 프로젝트마다 다르게 하려면 프로젝트 수정에서 고릅니다.', 'The format agents use when they make an output. What you say in a conversation comes first. To choose differently for one project, use Edit project.')}</p>
    <div className="set-rows">
      {MADE_KEYS.map((k) => { const pick = (v: string) => onChange({ [k]: v }); return <SetRow key={k} ui="만드는 형식 줄" item={k} name={MADE[k].name} desc={MADE[k].desc}>
        {MADE_FORMATS[k].length > 3
          ? <Select className="set-select" data-ui="고르기" aria-label={MADE[k].name} value={ui[k]} onChange={(e) => pick(e.target.value)}>{MADE_FORMATS[k].map((v) => <option key={v} value={v}>{madeName(k, v)}</option>)}</Select>
          : <Segmented small role="radiogroup" aria-label={MADE[k].name} data-ui="고르기">
            {MADE_FORMATS[k].map((v) => <button key={v} role="radio" aria-checked={ui[k] === v} className={ui[k] === v ? 'on' : ''} onClick={() => pick(v)}>{madeName(k, v)}</button>)}
          </Segmented>}
      </SetRow> })}
    </div>
  </section>
}

export function OutputFormatSettings(props: { ui: UiSettings; onChange(patch: Partial<UiSettings>): void }) {
  return <><MadeFormatSettings {...props} /><OpenPlaceSettings {...props} /></>
}

function OpenPlaceSettings({ ui, onChange }: { ui: UiSettings; onChange(patch: Partial<UiSettings>): void }) {
  const can = opensOtherApps()
  return <section data-ui="작업물 여는 곳">
    <SecHead><h2>{t('여는 곳', 'Where outputs open')}</h2></SecHead>
    <p className="set-desc">{can
      ? t('작업물을 누르면 열리는 곳입니다. 폰과 다른 기기에서는 늘 앱에서 엽니다.', 'Where an output opens when you press it. On a phone or another device it always opens in the app.')
      : t('작업물을 누르면 앱에서 열립니다. 다른 앱은 맥과 윈도우에서만 고릅니다.', 'Outputs open in the app when you press them. Other apps can be chosen only on a Mac or Windows.')}</p>
    <div className="set-rows">
      {OPEN_GROUP_KEYS.map((k) => <SetRow key={k} ui="작업물 여는 곳 줄" item={k} name={named(ROWS[k].name, OPEN_GROUPS[k])} desc={ROWS[k].desc}>
        {can ? <Segmented small role="radiogroup" aria-label={named(ROWS[k].name, OPEN_GROUPS[k])} data-ui="고르기">
          {(['app', 'system'] as const).map((v) => <button key={v} role="radio" aria-checked={ui[k] === v} className={ui[k] === v ? 'on' : ''} onClick={() => onChange({ [k]: v })}>{PLACE[v]}</button>)}
        </Segmented> : <span className="muted">{PLACE.app}</span>}
      </SetRow>)}
      <SetRow ui="작업물 여는 곳 줄" item="code" name={named(t('코드와 기록', 'Code and logs'), APP_ONLY_FORMATS)} desc={t('앱에서 글로 봅니다. 다른 앱으로 열면 실행될 수 있습니다.', 'Shown as text in the app. Another app might run them.')}><span className="muted">{PLACE.app}</span></SetRow>
      <SetRow ui="작업물 여는 곳 줄" item="other" name={t('나머지 · xlsx, docx, ipynb, h5 등', 'Others · xlsx, docx, ipynb, h5 …')} desc={t('앱이 그리지 못합니다. 탭의 단추로 엽니다.', 'The app cannot show them. Open them with the button in the tab.')}><span className="muted">{PLACE.system}</span></SetRow>
    </div>
  </section>
}
