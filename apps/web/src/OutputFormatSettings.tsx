// 설정 › 작업물 (명세 163): 에이전트가 만드는 형식을 고른다. 고를 수 있는 값은 @rw/core output-formats.ts, 프로젝트마다의 값은 프로젝트 수정 창(madeFormats.tsx)
import { MADE_FORMATS, MADE_KEYS, type MadeKey, type UiSettings } from '@rw/core'
import { t } from './i18n'
import { madeName } from './madeFormats'
import { SecHead } from './parts/PageHead'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { SetRow } from './parts/SetRow'

const MADE: Record<MadeKey, { name: string; desc: string }> = {
  makeReport: { name: t('보고서', 'Reports'), desc: t('자동은 앱에서 고칠 수 있는 md로 만들고, 배치가 중요하면 html로 만듭니다.', 'Automatic makes md that you can edit in the app, or html when layout matters.') },
  makeTable: { name: t('표', 'Tables'), desc: t('자동은 앱에서 칸을 고칠 수 있는 csv로 만듭니다.', 'Automatic makes csv, whose cells you can edit in the app.') },
  makeFigure: { name: t('그림', 'Figures'), desc: t('자동은 그래프를 svg로, 설명 그림과 원고용 그림을 tikz로, 점이 아주 많은 그래프를 png로 만듭니다.', 'Automatic makes svg for plots, tikz for diagrams and manuscript figures, and png for plots with very many points.') },
  makeSlides: { name: t('슬라이드', 'Slides'), desc: t('자동은 앱에서 글과 배치를 고칠 수 있는 html로 만듭니다. tex를 고르면 고칠 html과 tex를 함께 건넵니다.', 'Automatic makes html, whose words and layout you can edit in the app. With tex, you get the html to edit and the tex.') },
}

/** 고를 것이 넷 이상이면 고르기 상자, 셋 이하면 버튼 묶음 (화면 규칙) */
export function OutputFormatSettings({ ui, onChange }: { ui: UiSettings; onChange(patch: Partial<UiSettings>): void }) {
  return <section data-ui="에이전트가 만드는 형식">
    <SecHead><h2>{t('에이전트가 만드는 형식', 'Formats agents make')}</h2></SecHead>
    <p className="set-desc">{t('에이전트가 작업물을 만들 때 쓰는 형식입니다. 자동이면 에이전트가 앱에서 보이는지, 수정하기 쉬운지, 용량, 관리하기 쉬운지를 보고 고릅니다. 대화에서 다르게 말하면 그 말이 먼저입니다. 프로젝트마다 다르게 하려면 프로젝트 수정에서 고릅니다.', 'The format agents use when they make an output. With Automatic, the agent weighs whether the app shows it, how easy it is to edit, its size and how easy it is to manage. What you say in a conversation comes first. To choose differently for one project, use Edit project.')}</p>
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
