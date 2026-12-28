/**
 * 앱이 남긴 한 줄(「답에 고침이 없어 노트를 고치지 않았습니다」 등)을 바로 위 에이전트의 답에 붙인다 (12/28).
 * 답에 덧붙인 설명이라 따로 「ㄴ」을 받지 않고 그 답의 말풍선 안 맨 아래에 놓인다. 위에 에이전트의 답이 없으면 전처럼 제 줄이다
 */
export function withAppNotes<T>(items: readonly T[], isApp: (x: T) => boolean, isAgent: (x: T) => boolean): { item: T; notes: T[] }[] {
  const out: { item: T; notes: T[] }[] = []
  for (const item of items) {
    const above = out.at(-1)
    if (isApp(item) && above && isAgent(above.item)) above.notes.push(item)
    else out.push({ item, notes: [] })
  }
  return out
}
