import { useMemo, useState } from 'react'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { Empty } from '../parts/Empty'
import { Boxes, DocBox, Fold, Sec } from './docParts'
import type { DocsModel, TabView } from './model'
import { splitDecisions } from './text'

/** 글 하나인 탭 (결정 기록): 결정이 먼저고, 탭이 맡은 소개 쪽(기능마다 정한 것)과 적는 법을 뒤에 둔다. 연필과 정보는 다른 글과 같다 (DocView) */
export function OneFile({ model, tab, title, body, opts }: { model: DocsModel; tab: TabView; title: string; body: string; opts: RenderOptions }) {
  const { how, decisions } = useMemo(() => splitDecisions(body), [body]), [open, setOpen] = useState(false), pages = model.tabPages(tab.id)
  return <article className="page-body about" data-ui="앱 문서 본문">
    <header><h1 className="h-title">{title}</h1><p className="h-sub">{tab.summary}</p></header>
    <section className="info-sec" data-ui="결정">{decisions ? <ObsidianMarkdown text={decisions} options={opts} /> : <Empty>{t('적은 결정이 없습니다', 'No decisions yet')}</Empty>}</section>
    {pages.length > 0 && <Sec ui="기능마다 정한 것" name={t('기능마다 정한 것', 'Decided per feature')}>
      <p className="h-sub">{t('앱 소개의 글에 적힌 결정을 앱이 달마다 모읍니다.', 'The app gathers the decisions written in the About docs by month.')}</p>
      <Boxes tight>{pages.map(({ part, name }) => <DocBox key={part.id} line title={name} end={<span className="ad-when">{t('결정', 'Decisions')} {(part.sections ?? []).reduce((n, s) => n + s.items.length, 0)}</span>}
        card={{ kind: 'doc', path: part.id, title: name, untranslated: false, updated: null, locked: false, to: { page: 'about', part: part.id } }} />)}</Boxes>
    </Sec>}
    {how && <Sec ui="적는 법" name={t('적는 법', 'How to write one')} act={<Fold on={open} set={setOpen} />}>{open && <ObsidianMarkdown text={how} options={opts} />}</Sec>}
  </article>
}
