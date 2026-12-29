/**
 * 토론에서 사회자의 답 읽기 (12/29 명세 168): 까닭 한 줄과 「답 A에게: …」 줄들, 또는 까닭과 「정리」.
 * 서버는 다음 차례를 정하고, 화면은 「정리」로 넘어간 까닭을 한 줄로 보인다. 둘이 같은 답을 다르게 읽지 않게 여기서 함께 쓴다
 */
export type Asks = { kind: 'ask'; to: Map<string, string> } | { kind: 'sum'; why: string } | { kind: 'bad' }

/** 줄 앞의 꾸밈(목록 · 번호 · 인용 · **굵게**)은 넘기고, 물음의 글은 적힌 그대로 둔다 */
const HEAD = '^(?:\\d+[.)]\\s*)?[\\s*_>#•`-]*'
const TO = new RegExp(`${HEAD}(?:답\\s*([A-D])\\s*에게|to\\s+(?:answer|답)\\s*([A-D]))[\\s*_\`]*[:：][*_]*\\s*(.*)$`, 'i')
const SUM = new RegExp(`${HEAD}(?:정리|sum\\s+up)(?:\\s*\\(\\s*(?:정리|sum\\s+up)\\s*\\))?[\\s*_\`]*(?:[:：.。—-]\\s*(.*))?$`, 'i')
const WHY = new RegExp(`${HEAD}(?:까닭|why)[\\s*_\`]*[:：][\\s*_\`]*(\\S.*)$`, 'i')

/** labels = 물을 수 있는 참가자. 까닭이 없거나, 물음과 정리를 섞거나, 없는 참가자나 같은 참가자에게 두 번 물으면 정해진 꼴이 아니다 */
export function readAsks(text: string, labels: readonly string[]): Asks {
  const to = new Map<string, string>()
  let at: string | undefined, why: string | undefined, sum = false
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (!line || line.startsWith('```')) continue
    const ask = TO.exec(line), end = SUM.exec(line), because = WHY.exec(line)
    if (ask) {
      at = (ask[1] ?? ask[2]!).toUpperCase()
      if (!labels.includes(at) || to.has(at)) return { kind: 'bad' }
      to.set(at, ask[3]!)
    } else if (because && !why) why = because[1]!
    // 물음이 시작된 뒤의 「정리」 줄은 그 물음의 글이거나 버릇이다: 물은 것을 버리지 않는다
    else if (end && at === undefined) { sum = true; if (end[1]) why ??= end[1] }
    else if (end && !end[1]) continue
    else if (at !== undefined) to.set(at, `${to.get(at)!}\n${line}`.trim())
  }
  if (!why || sum === to.size > 0 || [...to.values()].some((x) => !x)) return { kind: 'bad' }
  return sum ? { kind: 'sum', why: why.replace(/[\s*_`]+$/, '') } : { kind: 'ask', to }
}
