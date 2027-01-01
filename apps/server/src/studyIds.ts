import fs from 'node:fs'
import path from 'node:path'

/** 공부 주제의 id와 파일 (study/<id>.yaml). study.ts와 개념노트 읽기(conceptNotes · conceptIndex)가 함께 쓰므로 떼어 둔다 */
export const STUDY_ID = /^[a-z0-9][a-z0-9-]{0,80}$/
export const studyDir = (lib: string) => path.join(lib, 'study')

/** 지금 있는 주제들 */
export function studyIds(lib: string): Set<string> {
  const d = studyDir(lib)
  return new Set((fs.existsSync(d) ? fs.readdirSync(d) : []).filter((f) => f.endsWith('.yaml')).map((f) => f.slice(0, -5)).filter((id) => STUDY_ID.test(id)))
}
/** 공부 노트(명세 175)의 주제가 있는가. 지운 주제의 공부 노트는 지식에 보인다: 그러지 않으면 어느 화면에도 없다 */
export const hasStudy = (lib: string, id: string): boolean => STUDY_ID.test(id) && fs.existsSync(path.join(studyDir(lib), `${id}.yaml`))
