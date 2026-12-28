import { obj, store } from './store'

/** PDF에서 읽던 쪽과 배율 (PdfView의 remember). 이 브라우저가 최근 200개를 기억한다 */
export type PdfPlaceKept = { page: number; zoom: number }
const PLACE_KEY = 'rw-pdf-place'

/** 읽던 자리들: page · zoom이 수인 것만 */
const readPlaces = () => store.get<Partial<Record<string, PdfPlaceKept>>>(PLACE_KEY, {}, (v) => { const o = obj(v); return o && Object.fromEntries(Object.entries(o).flatMap(([k, x]) => { const p = obj(x); return typeof p?.page === 'number' && typeof p.zoom === 'number' ? [[k, { page: p.page, zoom: p.zoom }]] : [] })) })

export const pdfPlace = (name: string): PdfPlaceKept | undefined => readPlaces()[name]

export function keepPdfPlace(name: string, place: PdfPlaceKept) {
  const all = readPlaces()
  delete all[name]
  store.set(PLACE_KEY, Object.fromEntries([...Object.entries(all).slice(-199), [name, place]]))
}

/** 같은 PDF가 다른 이름으로 열릴 때 읽던 자리를 잇는다 (넣기 전 논문을 라이브러리에 추가할 때, 12/28). 적어 둔 자리가 없으면 그대로 */
export function carryPdfPlace(from: string, to: string) {
  const place = pdfPlace(from)
  if (place) keepPdfPlace(to, place)
}
