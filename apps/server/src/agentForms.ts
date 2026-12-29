// 양식의 정본 .agents/forms/를 읽는 곳 (명세 133). 부를 때마다 읽어, 글을 고치면 다음 대화가 고친 칸을 받는다
import fs from 'node:fs'
import path from 'node:path'
import { formEntries, formsForChat, FORMS_DIR, FORMS_INDEX, isAlwaysForm, joinForms, readForms, type FormField, type GuideFile } from '@rw/core'
import { appFile } from './agentPaths.js'
import { pickGuide } from './myGuides.js'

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

/** 앱을 쓰는 대화가 받는 모든 양식: 사용자가 바꿨으면 내 글 (명세 157) */
export const myFormsText = (configDir: string | undefined, root?: string): string => pickGuide(configDir, 'forms', formsText(root)).text

/** 대화가 늘 받는 양식 (답 · 물음). 글이 없으면 없음. configDir는 앱을 쓰는 대화만 준다. 내 글에 답과 물음의 제목이 없으면 고를 수 없으니 통째로 준다 */
export function chatForms(root?: string, configDir?: string): GuideFile | undefined {
  const app = formsText(root), all = pickGuide(configDir, 'forms', app)
  const text = formsForChat(all.text) || (all.state?.using === 'mine' ? all.text : '')
  return text ? { file: FORMS_DIR, text } : undefined
}

const fieldsIn = (text: string, name: string): FormField[] => readForms(text).find((f) => f.name === name)?.fields ?? []
/** 그 양식의 칸. 내 양식에 그 칸이 없으면 앱의 양식에서 읽는다 */
export function formFields(name: string, root?: string, configDir?: string): FormField[] {
  const mine = configDir ? fieldsIn(myFormsText(configDir, root), name) : []
  return mine.length ? mine : fieldsIn(formsText(root), name)
}
