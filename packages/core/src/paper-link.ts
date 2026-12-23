/**
 * 논문 번호(arXiv 번호 · DOI): 주소에서 읽기와 같은 논문인지 견주기. 대화의 논문 링크(웹)와 논문 찾기 · 추천(서버)이 함께 쓴다.
 */

/** 비교용 열쇠: arXiv 번호는 판 번호를 떼고, DOI는 소문자로 */
export const idKey = (id: string) => (/^10\./.test(id) ? `doi:${id.toLowerCase()}` : `arxiv:${id.replace(/v\d+$/, '')}`)

const ARXIV_PATH = /^\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?\/?$/i
/** arXiv가 붙인 DOI는 arXiv 논문을 가리킨다 */
const ARXIV_DOI = /^10\.48550\/arxiv\.(.+?)(?:v\d+)?$/i

/** arXiv 논문 주소나 doi.org 주소의 번호. 논문이 아닌 주소(arXiv 검색 · 목록, 출판사 사이트, 기사)는 null */
export function paperLinkId(url: string): string | null {
  let at: URL
  try { at = new URL(url) } catch { return null }
  if (at.protocol !== 'https:' && at.protocol !== 'http:') return null
  const host = at.hostname.replace(/^www\./, '')
  if (host === 'arxiv.org' || host === 'export.arxiv.org') return ARXIV_PATH.exec(at.pathname)?.[1] ?? null
  if (host !== 'doi.org' && host !== 'dx.doi.org') return null
  let doi: string
  try { doi = decodeURIComponent(at.pathname.slice(1)) } catch { return null }
  if (!/^10\.\d{4,9}\/\S+$/.test(doi)) return null
  return ARXIV_DOI.exec(doi)?.[1] ?? doi
}
