import { t } from './i18n'
import { Icon } from './icons'
import { Button, TextButton } from './parts/Button'
import type { MoreItem } from './parts/MoreMenu'

/** 논문이 있는 바깥 주소: arXiv와 출판사. arXiv가 붙인 DOI는 arXiv로 가므로 출판사로 보지 않는다 */
const outUrls = ({ eprint, doi }: { eprint?: string; doi?: string }) => ({
  arxiv: eprint ? `https://arxiv.org/abs/${eprint}` : undefined,
  publisher: doi && !/^10\.48550\/arxiv\./i.test(doi) ? `https://doi.org/${encodeURI(doi)}` : undefined,
})

/** 폰에서는 같은 두 곳이 머리줄 ⋯의 줄이다 (2027-01-02 사용자 승인 시안 phone-pdf-menu) */
export function outItems(paper: { eprint?: string; doi?: string }): MoreItem[] {
  const { arxiv, publisher } = outUrls(paper)
  const row = (label: string, ui: string, url?: string): MoreItem[] => url ? [{ label, ui, lead: Icon.external, onClick: () => { window.open(url, '_blank', 'noreferrer') } }] : []
  return [...row(t('arXiv에서 열기', 'Open on arXiv'), 'arXiv에서 열기', arxiv), ...row(t('출판사에서 열기', 'Open at the publisher'), '출판사에서 열기', publisher)]
}

/** 논문 화면 머리줄에서 외부로 가는 버튼 (12/23 시안 A안): arXiv와 출판사 가운데 있는 것을 모두 */
export function PaperOutLinks(paper: { eprint?: string; doi?: string }) {
  const { arxiv, publisher } = outUrls(paper)
  return <>
    {arxiv && <Button sm href={arxiv} target="_blank" rel="noreferrer" data-tip={t('arXiv에서 열기', 'Open on arXiv')}>arXiv<span className="ico" aria-hidden>{Icon.external}</span></Button>}
    {publisher && <Button sm href={publisher}target="_blank" rel="noreferrer" data-tip={t('출판사에서 열기', 'Open at the publisher')}>{t('출판사', 'Publisher')}<span className="ico" aria-hidden>{Icon.external}</span></Button>}
  </>
}

/** PDF가 없는 논문을 찾아갈 링크: DOI → 출판사 페이지, 없으면 Google Scholar에서 제목으로 찾기 */
export function PdfElsewhere({ doi, title }: { doi?: string; title: string }) {
  return doi
    ? <TextButton href={`https://doi.org/${doi}`} target="_blank" rel="noreferrer" title={`doi.org/${doi}`}>{t('출판사에서 보기', 'View at publisher')}</TextButton>
    : <TextButton href={`https://scholar.google.com/scholar?q=${encodeURIComponent(title.replace(/[{}]/g, ''))}`} target="_blank" rel="noreferrer">{t('Scholar에서 찾기', 'Find on Scholar')}</TextButton>
}
