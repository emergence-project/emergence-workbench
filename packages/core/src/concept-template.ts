/**
 * The concept note template (spec 55): the one source for a new concept note (server)
 * and for the "/" command "Concept note template" (editor).
 * A place for the summary → Definition → Examples → Applications (2026-12-30, spec 171).
 * Sections that only some concepts need (Properties, Steps, ...) are chosen by the library's concept note rules.
 */
const SECTIONS = '## Definition\n\n## Examples\n\n## Applications\n'

/** The empty lines at the start are the place for the summary. The text goes on the middle line, so blank lines stay around it */
export const CONCEPT_TEMPLATE = `\n\n${SECTIONS}`

/** The same template for the editor command, with the cursor (`${}`) in the place for the summary */
export const CONCEPT_TEMPLATE_SNIPPET = `\${}\n\n${SECTIONS}`

/** Where the summary goes in a concept note that has none yet: the middle of three empty lines between the title and the first section. -1 when there is no such place */
export function summaryPlace(body: string): number {
  const m = /^(?:# [^\n]*\n)?[ \t]*\n(?=[ \t]*\n[ \t]*\n## )/.exec(body)
  return m ? m[0].length : -1
}
