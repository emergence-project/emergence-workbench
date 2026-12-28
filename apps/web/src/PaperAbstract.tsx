import { useEffect, useRef, useState } from 'react'
import { papersApi, type PaperRow } from './api'
import { t } from './i18n'
import { useAbstract } from './abstractPeek'
import { PaperTitle } from './PaperTitle'
import { openPdf } from './PaperTable'
import { Button } from './parts/Button'
import { Clamp } from './parts/Clamp'
import { EmptyBox } from './parts/Empty'
import { go } from './router'

/** 정보 칸 맨 위: 초록 여섯 줄과 그 아래 「본문 보기」 하나 (명세 153). 초록이 없으면 버튼만, 이미 연 논문(opened)은 초록만 */
export function PaperAbstract({ paper, opened, onSaved, onFetched }: { paper: PaperRow; opened?: boolean; onSaved(m: string): void; /** PDF를 받은 뒤: 목록을 다시 읽는다 */ onFetched(): void }) {
  const text = useAbstract(paper)
  const act = opened ? null : readAct(paper)
  if (!text && !act) return null
  return (
    <section className="doc-basic pl-abs" data-ui="초록">
      {text && <>
        <h3 className="rs-label">{t('초록', 'Abstract')}</h3>
        <div className="pl-abs-text"><Clamp key={paper.key} lines={6} ui="초록 더 보기"><PaperTitle title={text} /></Clamp></div>
      </>}
      {act && <ReadButton key={paper.key} act={act} paper={paper} onSaved={onSaved} onFetched={onFetched} />}
    </section>
  )
}

/** 본문 버튼이 할 일: PDF가 있으면 열기, 없고 arXiv 번호가 있으면 받아서 열기, 둘 다 없으면 버튼 없음 */
export const readAct = (p: Pick<PaperRow, 'pdf' | 'eprint'>): 'open' | 'fetch' | null => (p.pdf.where !== 'none' ? 'open' : p.eprint ? 'fetch' : null)

/** 연 논문에 PDF가 없을 때 PDF 자리 (12/28): 정보 칸과 같은 「받아서 보기」. arXiv 번호가 없으면 PDF를 넣는 길을 알린다 */
export function PaperNoPdf({ paper, onSaved, onFetched }: { paper: PaperRow; onSaved(m: string): void; onFetched(): void }) {
  const act = readAct(paper)
  return (
    <EmptyBox center className="pdf-empty" data-ui="논문 PDF 없음">
      <p>{t('이 논문의 PDF가 아직 없습니다.', 'There is no PDF of this paper yet.')}</p>
      {act ? <ReadButton key={paper.key} act={act} paper={paper} onSaved={onSaved} onFetched={onFetched} />
        : <p>{paper.kind === 'paper' && t('정보의 「arXiv 찾기」로 arXiv 번호를 적으면 여기서 받을 수 있습니다. ', 'Add its arXiv number with "Find on arXiv" in Info to download it here. ')}
          {t('PDF 폴더에 ', 'You can also put ')}<code>{paper.key}.pdf</code>{t('를 넣어도 열립니다.', ' in the PDF folder.')}</p>}
    </EmptyBox>
  )
}

/** 다른 논문을 고르거나 칸을 떠나면 사라진다(key): 그동안 받은 PDF는 열지 않고 받았다고만 알린다 */
function ReadButton({ act, paper, onSaved, onFetched }: { act: 'open' | 'fetch'; paper: PaperRow; onSaved(m: string): void; onFetched(): void }) {
  const [busy, setBusy] = useState(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  if (act === 'open') return (
    <Button primary data-ui="본문 보기" title={paper.pdf.where === 'cloud' ? t('클라우드에만 있으면 여는 동안 이 컴퓨터가 받아 옵니다', 'If it is only in the cloud, this computer downloads it while opening') : undefined}
      onClick={() => openPdf(paper)}>{t('본문 보기', 'Read paper')}</Button>
  )
  const run = async () => {
    setBusy(true)
    await fetchAndRead(paper, { add: papersApi.add, here: () => here.current, open: (key) => go({ page: 'shelf', open: key }), onSaved, onFetched })
    setBusy(false)
  }
  return <Button primary disabled={busy} data-ui="본문 보기" title={t(`arXiv ${paper.eprint}에서 PDF를 받아 논문 PDF 폴더에 두고 엽니다`, `Download the PDF from arXiv ${paper.eprint} into the paper PDF folder and open it`)}
    onClick={() => void run()}>{busy ? t('받는 중…', 'Downloading…') : t('받아서 보기', 'Download and read')}</Button>
}

/** arXiv에서 PDF를 첫 논문 PDF 폴더에 받고 바로 연다 (10/7 19:12 "논문 추가 요청"의 받기). 받지 못하면 까닭을 알리고 그대로 있는다 */
export async function fetchAndRead(paper: Pick<PaperRow, 'key' | 'title' | 'eprint'>, io: {
  add(id: string): Promise<{ pdf?: string; pdfError?: string }>; here(): boolean; open(key: string): void; onSaved(m: string): void; onFetched(): void
}): Promise<void> {
  const failed = (why: string) => io.onSaved(t(`PDF를 받지 못했습니다 — ${why}`, `Could not download the PDF: ${why}`))
  try {
    const r = await io.add(paper.eprint!)
    if (r.pdf) {
      io.onFetched()
      if (io.here()) io.open(paper.key)
      else io.onSaved(t(`PDF를 받았습니다 — ${paper.title}`, `Downloaded the PDF: ${paper.title}`))
    } else if (r.pdfError) failed(r.pdfError)
    else io.onSaved(t('먼저 설정 › 논문 PDF 폴더를 정해 주세요', 'First set Settings › Paper PDF folder'))
  } catch (e) { failed(e instanceof Error ? e.message : String(e)) }
}
