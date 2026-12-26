import type { FigureOutput, FigureRow } from './api'

/** 카드의 차례: 그림 뒤에 작업물. 「최근 더한 순」이면 둘을 시각으로 섞는다 (12/26: 방금 만든 작업물이 옛 그림 뒤 맨 끝에 놓였다) */
export function cardOrder(figs: FigureRow[], outs: FigureOutput[], sort: { col: string; dir: 1 | -1 }): ({ fig: FigureRow } | { out: FigureOutput })[] {
  const list = [...figs.map((fig) => ({ fig })), ...outs.map((out) => ({ out }))]
  if (sort.col !== 'added') return list
  const at = (x: (typeof list)[number]) => ('fig' in x ? x.fig.mtime : Date.parse(x.out.updated) || 0)
  return list.sort((a, b) => (at(a) - at(b)) * sort.dir)
}
