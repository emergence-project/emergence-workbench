/**
 * The concept note template (spec 55): the one source for a new concept note (server)
 * and for the "/" command "Concept note template" (editor).
 * Definition (required) → Properties (numbered, each followed by a folding Proof) → Examples.
 * Remarks is added only when needed (from the "/" menu).
 */
export const CONCEPT_TEMPLATE = ['## Definition', '', '## Properties', '', '1. ', '', '**Proof.** ∎', '', '## Examples', ''].join('\n')

/** The same template for the editor command, with the cursor (`${}`) under Definition */
export const CONCEPT_TEMPLATE_SNIPPET = CONCEPT_TEMPLATE.replace('## Definition\n\n', '## Definition\n\n${}\n\n')
