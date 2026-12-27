// 프로젝트 대화가 처음부터 아는 그 프로젝트의 목록 (명세 87 PR 1, 87-1): 노트 · 원고 이름, bib 논문, 노트가 기대는 개념노트.
// 이름만 넣고 본문은 넣지 않는다(read_note · read_concept로 읽는다). 모두 합쳐 3,000자까지
import { listMaterials, type BibEntry } from './materials.js'
import { allManuscripts } from './manuscript.js'
import { projectConceptRefs } from './noteList.js'
import { detex } from './bibText.js'
import type { Workbench } from './workbench.js'

export const CONTEXT_MAX = 3000
const HEAD = 'What this project has (names only; read them with read_note, read_concept or search_library):'

/** 한 묶음을 budget 자 안으로. 넘으면 남은 수를 적고 끊는다 */
function section(label: string, items: string[], budget: number, more: string): string {
  if (!items.length) return ''
  const head = `- ${label}: `
  let out = head
  for (const [i, item] of items.entries()) {
    const sep = i ? '; ' : ''
    const rest = items.length - i - 1
    const tail = rest ? `; … ${rest} more (${more})` : ''
    if ((out + sep + item + tail).length > budget) return `${out}${i ? '; ' : ''}… ${items.length - i} more (${more})`
    out += sep + item
  }
  return out
}

const paperName = (e: BibEntry) => (e.title ? `${e.key} "${detex(e.title).replace(/\s+/g, ' ').trim()}"` : e.key)

/** 프로젝트 대화의 첫 지시에 넣을 한 단락. 아무것도 없으면 '' */
export function projectContextBrief(wb: Workbench): string {
  const notes = allManuscripts(wb).map((m) => `${m.name} (${m.main})`)
  const info = wb.readResearch()
  const papers = listMaterials(wb.root, info.sources).bib.map(paperName)
  const refs = projectConceptRefs(wb)
  const concepts = [...new Set([...refs.ids, ...refs.names])]
  if (!notes.length && !papers.length && !concepts.length) return ''
  // 묶음마다 같은 몫을 준다: 노트가 많아도 논문 · 개념노트가 빠지지 않게
  const share = Math.floor((CONTEXT_MAX - HEAD.length - 3) / 3)
  const parts = [
    section('Notes and manuscripts', notes, share, 'list_notes'),
    section('Papers in the project bib', papers, share, 'see the .bib file'),
    section('Concept notes the notes rely on', concepts, share, 'search_library'),
  ].filter(Boolean)
  return [HEAD, ...parts].join('\n')
}
