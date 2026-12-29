import fs from 'node:fs'
import path from 'node:path'

/** 앱이 저절로 쓰고 다시 만드는 것: workbench/를 올릴 때 .gitignore로 뺀다 (STATUS.md, 컴파일 폴더) */
export const WORKBENCH_IGNORE = ['.build/', 'STATUS.md']

/** workbench/.gitignore에 WORKBENCH_IGNORE가 모두 있게 한다 (없는 줄만 더한다) */
export function ensureWorkbenchIgnore(root: string): void {
  const ignore = path.join(root, 'workbench', '.gitignore')
  if (!fs.existsSync(path.dirname(ignore))) return
  const have = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : ''
  const missing = WORKBENCH_IGNORE.filter((l) => !have.split('\n').some((x) => x.trim() === l))
  if (missing.length) fs.writeFileSync(ignore, `${have}${have && !have.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`)
}
