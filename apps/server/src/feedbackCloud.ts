/**
 * 피드백 폴더의 cloud.yaml에 적힌 시간대. 클라우드 정기 작업의 스위치가 이 파일에 적던 값이고, 스위치는 없앴다 (12/27 사용자 결정, 명세 154).
 * 파일은 남아 있을 수 있다: UTC로 도는 곳이 처리 기록의 날짜 · 시각을 앱의 시간대로 맞출 때 읽기만 한다. 앱은 이 파일을 쓰지 않는다.
 */
import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

/** cloud.yaml에 적힌 시간대 (없거나 못 읽으면 undefined) */
export function feedbackCloudTimezone(dir: string): string | undefined {
  try {
    const doc: unknown = YAML.parse(fs.readFileSync(path.join(dir, 'cloud.yaml'), 'utf8'))
    return doc && typeof doc === 'object' && 'timezone' in doc && typeof doc.timezone === 'string' && doc.timezone ? doc.timezone : undefined
  } catch { return undefined }
}
