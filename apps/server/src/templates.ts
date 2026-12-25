// 앱에 실린 서식 폴더(templates/). 설치판은 서버를 한 파일로 묶어 이 폴더(src)와 같은 깊이에 두므로, 자리는 여기서만 셈한다
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const TEMPLATES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../templates')
