import { useEffect, useState } from 'react'
import { papersApi, type PaperPeek } from './api'
import { t } from './i18n'
import { InfoOrAgent } from './AgentSide'
import { outItems, PaperOutLinks } from './PdfElsewhere'
import { usePhone } from './phoneLayout'
import { BarAct } from './phone/BarAct'
import { useScreenBar } from './phone/screen'
import { PdfView } from './PdfView'
import { carryPdfPlace } from './pdfPlace'
import { PAPERS_CHANGED } from './papersChanged'
import { go } from './router'
import { Empty } from './parts/Empty'
import { MemoText } from './memo'
import { Button, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { PillOff } from './parts/PillBar'
import { Icon } from './icons'
import { PaneHead } from './parts/PageHead'
import { LibraryAgent } from './LibraryAgent'

/**
 * 라이브러리에 넣기 전에 읽기 (11/5 피드백 "곧바로 추가 말고 읽다가 추가할 수 있게", 「진행」):
 * 추천 논문 · 찾기의 인터넷 결과 줄이나 대화의 논문 링크(12/23)를 누르면 넣지 않고 연다. arXiv면 PDF, 아니면 초록. 외부로 가는 버튼은 머리줄에.
 * 머리줄 오른쪽 「＋ 추가」로 넣으면 보통 논문 화면으로 바뀌어 하이라이트 · 메모를 쓴다 (넣기 전에는 둘 곳이 없어 읽기만).
 */

/** 줄에서 이미 아는 제목 · 저자 (정보를 받기 전에도 머리줄에 보이게) */
const known = new Map<string, { title: string; authors: string[] }>()
export function readPaper(p: { id: string; title: string; authors: string[] }) {
  known.set(p.id, { title: p.title, authors: p.authors })
  go({ page: 'shelf', read: p.id })
}

export function PaperRead({ id, rightOpen, onSaved }: { id: string; rightOpen: boolean; onSaved(m: string): void }) {
  const [peek, setPeek] = useState<PaperPeek | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setPeek(null); setErr('')
    papersApi.peek(id).then((p) => { if (live) setPeek(p) }).catch((e: Error) => { if (live) setErr(e.message) })
    return () => { live = false }
  }, [id])
  const was = known.get(id)
  const title = peek?.title ?? was?.title ?? id
  const authors = peek?.authors.length ? peek.authors : was?.authors ?? []
  const arxiv = peek?.arxiv ?? (/^10\./.test(id) ? undefined : id)
  const add = async () => {
    setBusy(true)
    try {
      const r = await papersApi.add(id)
      if (arxiv) carryPdfPlace(`read:${arxiv}`, r.key) // 추가한 논문을 읽던 쪽에서 잇는다 (12/28)
      window.dispatchEvent(new Event(PAPERS_CHANGED))
      onSaved(r.pdfError ? t(`더했습니다: ${r.key} (PDF는 받지 못했습니다: ${r.pdfError})`, `Added: ${r.key} (PDF not downloaded: ${r.pdfError})`)
        : r.existed ? t(`이미 있는 논문입니다: ${r.key}`, `Paper already exists: ${r.key}`) : t(`더했습니다: ${r.key}`, `Added: ${r.key}`))
      go({ page: 'shelf', open: r.key })
    } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  // 넣기 전에는 기록을 둘 곳이 없다: 도구를 옅게 보이고 까닭은 가리킬 때 (12/28 피드백)
  const addFirst = t('추가하면 기록 · 댓글을 씁니다', 'Add it to use Record and Ask')
  const phone = usePhone(), out = { eprint: arxiv, doi: peek?.doi ?? (/^10\./.test(id) ? id : undefined) }
  useScreenBar(phone ? { title, items: outItems(out) } : null)
  const addButton = <Button primary sm disabled={busy} onClick={() => void add()}>{busy ? t('추가 중…', 'Adding…') : t('＋ 추가', '＋ Add')}</Button>
  return (
    <main className={`stage full pl pl-open${rightOpen ? ' with-side' : ''}`} data-ui="넣기 전 논문">
      <section className="pane">
        {phone ? <BarAct>{addButton}</BarAct> : <PaneHead ui="머리줄">
          <span className="crumb"><TextButton onClick={() => go({ page: 'shelf' })}>{t('논문', 'Papers')}</TextButton> › <b title={title}>{title}</b></span>
          <span className="sp" />
          <span className="muted">{t('라이브러리에 없음', 'Not in the library')}</span>
          <PaperOutLinks {...out} />
          {addButton}
        </PaneHead>}
        {arxiv
          ? <PdfView reader={{ find: 'more' }} url={papersApi.peekPdfUrl(arxiv)} highlight={NO_BOXES} onPick={() => undefined} remember={`read:${arxiv}`} sideToc={`read:${arxiv}`}
            askOff={addFirst} tools={() => <>
              <PillOff ui="형광펜 단추" name={t('하이라이트', 'Highlight')} tip={addFirst}><span className="ico">{Icon.highlight}</span> <span className="pdf-tool-label">{t('하이라이트', 'Highlight')}</span></PillOff>
              <PillOff ui="코멘트 단추" name={t('기록', 'Record')} tip={addFirst}><span className="ico">{Icon.comment}</span> <span className="pdf-tool-label">{t('기록', 'Record')}</span></PillOff>
            </>} />
          : <div className="scroll pr-none"><Empty>{t('arXiv 논문이 아니어서 넣기 전에는 PDF를 받지 않습니다.', 'Not an arXiv paper, so no PDF before adding.')}</Empty></div>}
      </section>
      {/* 정보 칸은 오른쪽 사이드바의 정보 갈래 (11/24): 상단바 단추로 여닫고, 맨 위 아이콘 줄로 에이전트와 오간다 */}
      {rightOpen && <InfoOrAgent ui="넣기 전 논문 정보" infoClass="pl-rs" onSaved={onSaved} agent={<LibraryAgent onSaved={onSaved} />}>
        <div className="rs-head rs-name kh-info-head" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{t('정보', 'Info')}</span></div>
        <div className="scroll pr-info">
          <h2 className="pr-title">{title}</h2>
          {authors.length > 0 && <p className="muted">{authors.join(', ')}</p>}
          {err && <Banner danger>{err}</Banner>}
          {!peek && !err && <p className="muted">{t('정보를 받는 중…', 'Getting details…')}</p>}
          {peek?.offline && <p className="muted">{t('인터넷에서 정보를 받지 못했습니다.', 'Could not get details from the internet.')}</p>}
          {peek?.abstract ? <div className="pr-abstract"><MemoText text={peek.abstract} /></div> : peek && !peek.offline && <p className="muted">{t('초록이 없습니다.', 'No abstract.')}</p>}
          <p className="muted">{[arxiv && `arXiv:${arxiv}`, peek?.doi && `doi:${peek.doi}`].filter(Boolean).join(' · ')}</p>        </div>
      </InfoOrAgent>}
    </main>
  )
}
const NO_BOXES: never[] = []
