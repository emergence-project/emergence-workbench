import { describe, expect, it } from 'vitest'
import { CONCEPT_TEMPLATE, CONCEPT_TEMPLATE_SNIPPET, summaryPlace } from './concept-template.js'

describe('concept note template (spec 55)', () => {
  it('starts with a place for the summary, then the sections every concept has', () => {
    expect(CONCEPT_TEMPLATE).toBe('\n\n## Definition\n\n## Examples\n\n## Applications\n')
    expect(CONCEPT_TEMPLATE_SNIPPET).toBe('${}\n\n## Definition\n\n## Examples\n\n## Applications\n')
  })

  it('has the same sections in the same order', () => {
    const heads = (s: string) => s.split('\n').filter((l) => l.startsWith('## '))
    expect(heads(CONCEPT_TEMPLATE_SNIPPET)).toEqual(heads(CONCEPT_TEMPLATE))
  })

  it('finds the empty place for the summary, and none once it is written', () => {
    const body = `# Half-life\n\n${CONCEPT_TEMPLATE}`, at = summaryPlace(body)
    expect(`${body.slice(0, at)}How long.${body.slice(at)}`).toBe('# Half-life\n\nHow long.\n\n## Definition\n\n## Examples\n\n## Applications\n')
    for (const none of ['', '# A\n\n## Definition\n', '# A\n\nText.\n\n## Definition\n', 'Text\n\n\n\n## Definition\n', '# A\n\n\n\nText.\n']) expect(summaryPlace(none)).toBe(-1)
  })
})
