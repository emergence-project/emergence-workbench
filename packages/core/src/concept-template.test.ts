import { describe, expect, it } from 'vitest'
import { CONCEPT_TEMPLATE, CONCEPT_TEMPLATE_SNIPPET } from './concept-template.js'

describe('concept note template (spec 55)', () => {
  it('keeps the text a new note and the "/" command inserted before', () => {
    expect(CONCEPT_TEMPLATE).toBe('## Definition\n\n## Properties\n\n1. \n\n**Proof.** ∎\n\n## Examples\n')
    expect(CONCEPT_TEMPLATE_SNIPPET).toBe('## Definition\n\n${}\n\n## Properties\n\n1. \n\n**Proof.** ∎\n\n## Examples\n')
  })

  it('has the same sections in the same order', () => {
    const heads = (s: string) => s.split('\n').filter((l) => l.startsWith('## '))
    expect(heads(CONCEPT_TEMPLATE_SNIPPET)).toEqual(heads(CONCEPT_TEMPLATE))
  })
})
