/**
 * The concept note template (spec 55): the one source for a new concept note (server)
 * and for the "/" command "Concept note template" (editor).
 * Definition (required) → Properties (numbered, each followed by a folding Proof) → Examples.
 * Remarks is added only when needed (from the "/" menu).
 * A library can have its own template in CONCEPT_TEMPLATE_FILE (spec 171); this one is used when it has none.
 */
export const CONCEPT_TEMPLATE = ['## Definition', '', '## Properties', '', '1. ', '', '**Proof.** ∎', '', '## Examples', ''].join('\n')

/** The library's own template, relative to the library folder */
export const CONCEPT_TEMPLATE_FILE = '.workbench/concept-template.md'

/** The template to use: the library's own text, or the built-in one when there is none */
export function conceptTemplateOf(own: string | undefined): string {
  const text = (own ?? '').replace(/\r\n/g, '\n').replace(/^\s*\n/, '').trimEnd()
  return text ? `${text}\n` : CONCEPT_TEMPLATE
}

/** A template for the editor command: braces are kept as text, and the cursor (`${}`) goes under the first heading */
export function conceptSnippet(template: string): string {
  const text = template.replace(/[{}]/g, '\\$&')
  const head = /^#{1,6} .*$\n*/m.exec(text)
  if (!head) return `\${}${text}`
  const at = head.index + head[0].length
  return `${text.slice(0, at).trimEnd()}\n\n\${}\n\n${text.slice(at)}`
}
