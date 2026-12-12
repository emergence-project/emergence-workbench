// 화면 문구 검사(check-wording.mjs)의 순수 함수: 이름 사전에서 셀 말을 고르고, 말마다 수를 견준다. 시험은 check-wording.test.mjs.

/** 사전의 풀어 쓴 말(wording)에 wording.json terms의 남은 수를 붙인다. stale은 terms에만 있고 사전에 없는 말 */
export function wordingTerms(dict, maxes) {
  const list = Array.isArray(dict?.wording) ? dict.wording : []
  return {
    terms: list.map((w) => ({ avoid: w.avoid, use: w.use, ...(w.whole && { whole: true }), max: maxes[w.avoid] })),
    stale: Object.keys(maxes).filter((w) => !list.some((x) => x.avoid === w)),
  }
}

/** 사전에서 셀 말과 건너뛸 말을 고른다. 셀 말의 use는 그 말을 avoid에 둔 이름이다(여럿이면 · 로 잇는다).
 *  화면 요소 이름(kind: screen)의 쓰지 않을 말은 세지 않는다: 그 일부를 디자인 검사(check-design.mjs OLD_TERMS)가 막는다 */
export function nameTerms(dict, terms, maxes) {
  if (!Array.isArray(dict?.names)) throw new Error('docs/names.yaml: names 목록이 없다')
  const names = new Set(dict.names.map((n) => n.name))
  const owned = new Set(terms.map((t) => t.avoid))
  const uses = new Map()
  const skipped = new Map()
  for (const n of dict.names) {
    if (n.kind === 'screen') continue
    for (const avoid of n.avoid.ko) {
      const why = /[(（]/.test(avoid) ? '괄호' : [...avoid].length < 2 ? '한 글자' : names.has(avoid) ? '사전의 이름' : owned.has(avoid) ? '풀어 쓴 말이 맡음' : undefined
      if (why) skipped.set(avoid, why)
      else uses.set(avoid, [...(uses.get(avoid) ?? []), n.name])
    }
  }
  return {
    terms: [...uses].map(([avoid, use]) => ({ avoid, use: use.join(' · '), max: maxes[avoid] })),
    skipped: [...skipped].map(([avoid, why]) => `${avoid} [${why}]`),
    stale: Object.keys(maxes).filter((w) => !uses.has(w)),
  }
}

/** 말마다 센다. max가 없는 말(사전에 새로 든 말)은 실패로 알려 wording.json names에 넣게 한다 */
export function compareTerms(terms, texts) {
  const problems = []
  const lower = []
  for (const term of terms) {
    const hits = texts.filter(({ text }) => (term.whole ? text === term.avoid : text.includes(term.avoid)))
    if (term.max === undefined) problems.push(`"${term.avoid}" → "${term.use}" ${hits.length}곳 (scripts/ci/wording.json terms · names에 max가 없다. 지금 수로 넣는다)`)
    else if (hits.length > term.max) problems.push(`"${term.avoid}" → "${term.use}" ${hits.length}곳 (남은 수 ${term.max}보다 많다)\n` + hits.map((h) => `    ${h.where}  ${h.text.slice(0, 120)}`).join('\n'))
    else if (hits.length < term.max) lower.push(`"${term.avoid}" ${term.max} → ${hits.length}`)
  }
  return { problems, lower }
}
