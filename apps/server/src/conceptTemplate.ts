// 개념노트의 틀 (명세 171): 라이브러리에 제 틀(.workbench/concept-template.md)이 있으면 그것, 없거나 비었으면 앱의 기본 틀
import fs from 'node:fs'
import path from 'node:path'
import { CONCEPT_TEMPLATE_FILE, conceptTemplateOf, frontMatter } from '@rw/core'
import { splitBlocks } from './agentEditsDiff.js'

export function readConceptTemplate(lib: string | undefined): string {
  let own: string | undefined
  try { own = lib && fs.readFileSync(path.join(lib, CONCEPT_TEMPLATE_FILE), 'utf8') } catch { /* 제 틀이 없는 라이브러리 */ }
  // 머리말은 노트마다 앱이 적으므로 틀의 것은 쓰지 않는다
  return conceptTemplateOf(own && (frontMatter(own)?.body ?? own))
}

/** 틀에 적힌 글 가운데 제목이 아닌 문단: 노트에 그대로 남아 있으면 아직 채우지 않은 자리다 */
export const conceptSlots = (lib: string | undefined): Set<string> =>
  new Set(splitBlocks(readConceptTemplate(lib)).map((b) => b.trim()).filter((b) => b && !/^#{1,6}\s/.test(b)))
