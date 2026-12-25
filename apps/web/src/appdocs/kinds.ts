import { TODO_FILE } from '@rw/core'
import { ABOUT_TAB, STATUS_TAB, type DocsModel } from './model'

/** 글의 종류: 경로 대신 이름 아래에 적는다 */
export function kindOf(model: DocsModel, path: string): string {
  const tab = path === TODO_FILE ? STATUS_TAB : model.placeOf(path)?.tab ?? ABOUT_TAB
  return model.tab(tab)?.name ?? ''
}
