// 공부 주제가 직접 가진 작업물 (2027-01-01 사용자 결정): 공부하며 만들거나 올린 파일은 라이브러리의 study/<주제>/outputs/<날짜>-<이름>/에 둔다.
// 폴더의 모양 · 판 · 열기 · 고치기는 프로젝트의 작업물(outputs.ts)과 같다. 작업물 API의 rid 자리에 `_study:<주제>`를 넣는다.
import fs from 'node:fs'
import path from 'node:path'
import { studyOfPlace, studyOutputUrl, studyPlaceOf } from '@rw/core'
import type { OutputRow } from '@rw/core/contract/outputs'
import { uploadOutput } from './outputs.js'
import { checkSpot, linkOutput, type StudySpot } from './study.js'
import { hasStudy, studyDir } from './studyIds.js'
import { t } from './i18n.js'
import { Workbench, WorkbenchError } from './workbench.js'

/** rid가 공부 주제의 곳이면 그 폴더. 프로젝트면 undefined, 없는 주제면 404 */
export function studyPlace(lib: string | undefined, rid: string): Workbench | undefined {
  const topic = studyOfPlace(rid)
  if (!topic) return undefined
  if (!lib || !hasStudy(lib, topic)) throw new WorkbenchError(404, t('없는 주제입니다', 'No such topic'))
  const root = path.join(studyDir(lib), topic)
  // 받은 라이브러리가 링크로 밖의 폴더를 가리켜도 그 안을 읽거나 쓰지 않는다
  for (const dir of [root, path.join(root, 'outputs')]) if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new WorkbenchError(403, t('작업물 폴더가 아닙니다', 'Not an output folder'))
  return new Workbench(root, { repo: fs.realpathSync(lib) })
}

/** 올린 파일을 주제에 두고 그 장에 잇는다. 장을 먼저 본다: 거절하면 파일도 남지 않는다 */
export function uploadToStudy(lib: string | undefined, id: string, at: StudySpot, name: string, data: Buffer): OutputRow {
  checkSpot(lib, id, at)
  const rid = studyPlaceOf(id), output = uploadOutput(studyPlace(lib, rid)!, name, data)
  linkOutput(lib, id, at, { text: output.name, url: studyOutputUrl(rid, output.id) })
  return output
}
