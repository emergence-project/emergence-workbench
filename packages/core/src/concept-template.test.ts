import { describe, expect, it } from 'vitest'
import { CONCEPT_TEMPLATE, conceptSnippet, conceptTemplateOf } from './concept-template.js'

describe('concept note template (spec 55)', () => {
  it('keeps the text a new note and the "/" command inserted before', () => {
    expect(CONCEPT_TEMPLATE).toBe('## Definition\n\n## Properties\n\n1. \n\n**Proof.** ∎\n\n## Examples\n')
    expect(conceptSnippet(CONCEPT_TEMPLATE)).toBe('## Definition\n\n${}\n\n## Properties\n\n1. \n\n**Proof.** ∎\n\n## Examples\n')
  })

  it('has the same sections in the same order', () => {
    const heads = (s: string) => s.split('\n').filter((l) => l.startsWith('## '))
    expect(heads(conceptSnippet(CONCEPT_TEMPLATE))).toEqual(heads(CONCEPT_TEMPLATE))
  })

  it('uses the library\'s own text, and the built-in one when that is missing or empty (spec 171)', () => {
    expect(conceptTemplateOf('\r\n## Claim\r\n\r\n- \r\n\r\n')).toBe('## Claim\n\n-\n')
    for (const none of [undefined, '', ' \n\n']) expect(conceptTemplateOf(none)).toBe(CONCEPT_TEMPLATE)
  })

  it('puts the cursor under the first heading and keeps braces as text', () => {
    expect(conceptSnippet('## Claim\n\nOne line.\n\n## Formula ${a}$\n')).toBe('## Claim\n\n${}\n\nOne line.\n\n## Formula $\\{a\\}$\n')
    expect(conceptSnippet('Free text\n')).toBe('${}Free text\n')
  })
})
