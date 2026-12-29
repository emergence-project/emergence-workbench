import { useQuery } from '@tanstack/react-query'
import { conceptsApi, papersApi } from '../api'
import { readOpened } from '../conceptRecent'
import { t } from '../i18n'
import { Icon } from '../icons'
import { dayOf, lastSubject, mergeRecent } from '../knowledgeRecent'
import { go } from '../router'
import { PhoneGroup, PhoneLine } from './lines'

const RECENT = 4

/** 폰의 라이브러리 첫 화면 (12/26 승인): 자료 셋(지식 · 논문 · 작업물)과 이어 보기(최근에 보거나 고친 개념노트와 논문) */
export function PhoneShelves() {
  const concepts = useQuery({ queryKey: ['phone-shelves', 'concepts'], queryFn: () => conceptsApi.brief(RECENT), retry: false }).data
  const opened = readOpened()
  const rows = useQuery({ queryKey: ['phone-shelves', 'rows', opened.map((x) => x.id).join()], queryFn: () => conceptsApi.rows(opened.map((x) => x.id)), enabled: opened.length > 0, retry: false }).data
  const papers = useQuery({ queryKey: ['phone-shelves', 'papers'], queryFn: () => papersApi.brief(RECENT), retry: false }).data
  const notes = mergeRecent(concepts?.recent ?? [], rows ?? [], opened, RECENT)
  const read = (papers?.opened ?? []).slice(0, RECENT)
  return (
    <main className="stage full ph-turns" data-ui="폰 라이브러리">
      <PhoneGroup title={t('자료', 'Materials')} ui="라이브러리 자료">
        <PhoneLine ui="자료 줄" item="지식" icon={Icon.library} title={t('지식', 'Knowledge')} sub={t('개념노트와 지도', 'Concept notes and the map')} onClick={() => go({ page: 'library' })} />
        <PhoneLine ui="자료 줄" item="논문" icon={Icon.papers} title={t('논문', 'Papers')} sub={t('모은 논문과 읽을 것', 'Collected papers and what to read')} onClick={() => go({ page: 'shelf' })} />
        <PhoneLine ui="자료 줄" item="작업물" icon={Icon.outputs} title={t('작업물', 'Outputs')} sub={t('그림 · 표 · 파일', 'Figures · tables · files')} onClick={() => go({ page: 'figures' })} />
      </PhoneGroup>
      {(notes.length > 0 || read.length > 0) && <PhoneGroup title={t('이어 보기', 'Continue')} ui="이어 보기">
        {notes.map((n) => <PhoneLine key={`n:${n.id}`} ui="이어 볼 노트" icon={Icon.library} title={n.title} sub={[lastSubject(n.subject), n.at && dayOf(n.at)].filter(Boolean).join(' · ')} onClick={() => go({ page: 'library', topic: n.id })} />)}
        {read.map((p) => <PhoneLine key={`p:${p.key}`} ui="이어 볼 논문" icon={Icon.papers} title={p.title} sub={p.authors.slice(0, 3).join(', ')} onClick={() => go({ page: 'shelf', open: p.key })} />)}
      </PhoneGroup>}
    </main>
  )
}
