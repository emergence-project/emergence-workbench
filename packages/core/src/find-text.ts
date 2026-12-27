/**
 * 찾기의 글 맞추기: 전역 검색(서버 · 웹)과 논문 화면의 찾기가 함께 쓴다. 찾는 말과 찾을 글을 같은 규칙으로 접어야 두 찾기의 답이 같다.
 */

/** 대소문자와 악센트를 가리지 않게 접는다 (Schrödinger → schrodinger) */
export const foldText = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** 제목의 수식을 기호 없이 적은 글 ($\alpha$-RuCl$_3$ → alpha-RuCl3): 찾을 때는 $와 _를 적지 않는다. 수식이 없으면 빈 글 */
export const mathless = (title: string): string => (title.includes('$') ? title.replace(/\\[,;:! ]/g, ' ').replace(/[$_^{}\\]/g, '') : '')

/** 붙여 넣은 arXiv · DOI 주소와 앞말(arXiv: · doi:)을 bib에 적힌 꼴인 번호만으로. arXiv 번호의 판(v2)과 .pdf도 뗀다 */
export const barePaperIds = (q: string): string => q
  .replace(/(?:https?:\/\/)?(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\//gi, '')
  .replace(/(?:https?:\/\/)?(?:dx\.)?doi\.org\/|\bdoi:\s*/gi, '')
  .replace(/\barxiv[:\s]\s*(?=\d{4}\.\d|[a-z-]+(?:\.[a-z]{2})?\/\d{7})/gi, '')
  .replace(/(?<=^|\s)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})(?:v\d+)?(?:\.pdf)?(?=\s|$)/gi, '$1')
