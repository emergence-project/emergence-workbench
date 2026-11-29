import { go } from './router'

/**
 * 그림 보기(#/figures/open/<그림>)의 아래 목록 줄과 머리줄 목록 단추가 쓰는 거르기: 마지막으로 본 그림 목록의 것.
 * 노트 · 첫 화면처럼 목록 밖에서 열면 모든 그림을 줄에 둔다. (노트 렌더러가 FiguresPage를 불러오지 않게 따로 둔다)
 */
let listFilter: string | undefined
export const figureListFilter = () => listFilter
export const rememberFigureList = (filter: string | undefined) => { listFilter = filter }
/** 고른 그림의 정보 칸을 열어 달라: 그림 보기가 뜬 뒤 한 번 가져간다 (11/29 틀: 정보는 오른쪽 사이드바의 정보 칸) */
let wantInfo = false
export const takeFigureInfo = () => { const want = wantInfo; wantInfo = false; return want }
/** 그림 하나 크게 보기. fromList: 보던 목록의 줄을 그대로. info: 정보 칸도 연다(카드 · 줄을 고를 때. 앞뒤 그림으로 넘길 때는 닫아 둔 채로) */
export function showFigure(id: string, fromList = false, info = true) { if (!fromList) listFilter = undefined; wantInfo = info; go({ page: 'figures', open: id }) }
