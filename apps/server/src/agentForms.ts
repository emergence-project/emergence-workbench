// 양식의 정본 .agents/forms/를 읽는 곳 (명세 133). 부를 때마다 읽어, 글을 고치면 다음 대화가 고친 칸을 받는다
import fs from 'node:fs'
import path from 'node:path'
import { formEntries, formsForChat, FORMS_DIR, FORMS_INDEX, isAlwaysForm, joinForms, readForms, type FormField, type GuideFile } from '@rw/core'
import { appFile } from './agentPaths.js'

const readIn = (root: string) => (file: string): string | undefined => { try { return fs.readFileSync(path.join(root, file), 'utf8') } catch { return undefined } }

/** 모든 양식을 차례대로 이은 글 (머리말을 뺀 본문). 없으면 빈 글 */
export function formsText(root = appFile('')): string {
  const read = readIn(root), index = read(FORMS_INDEX)
  return index === undefined ? '' : joinForms(index, read)
}

/** 양식의 글들, 화면에 보이는 차례로. 첫째는 모든 양식의 규칙이다. always = 앱 안 대화가 늘 받는 글 */
export function formDocs(root = appFile('')): { path: string; group: string | null; always: boolean }[] {
  const index = readIn(root)(FORMS_INDEX)
  if (index === undefined) return []
  return [{ path: FORMS_INDEX, group: null, always: true }, ...formEntries(index).map(({ path: p, name, group }) => ({ path: p, group, always: isAlwaysForm(name) }))]
}

/** 대화가 늘 받는 양식 (답 · 물음). 글이 없으면 없음 */
export function chatForms(root?: string): GuideFile | undefined {
  const text = formsForChat(formsText(root))
  return text ? { file: FORMS_DIR, text } : undefined
}

export const formFields = (name: string, root?: string): FormField[] => readForms(formsText(root)).find((f) => f.name === name)?.fields ?? []
