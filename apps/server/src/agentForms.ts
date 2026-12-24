// 양식의 정본 .agents/forms.md를 읽는 곳 (명세 133 PR 6c). 부를 때마다 읽어, 글을 고치면 다음 대화가 고친 칸을 받는다
import fs from 'node:fs'
import path from 'node:path'
import { formsForChat, FORMS_FILE, readForms, stripFrontMatter, type FormField, type GuideFile } from '@rw/core'
import { appFile } from './agentPaths.js'

/** 양식 글 (머리말을 뺀 본문). 없으면 빈 글 */
export function formsText(root = appFile('')): string {
  try { return stripFrontMatter(fs.readFileSync(path.join(root, FORMS_FILE), 'utf8')) } catch { return '' }
}

/** 대화가 늘 받는 양식 (답 · 물음). 글이 없으면 없음 */
export function chatForms(root?: string): GuideFile | undefined {
  const text = formsForChat(formsText(root))
  return text ? { file: FORMS_FILE, text } : undefined
}

export const formFields = (name: string, root?: string): FormField[] => readForms(formsText(root)).find((f) => f.name === name)?.fields ?? []
