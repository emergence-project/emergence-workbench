// 그림 검사가 예제 연구를 git 저장소로 만드는 한 곳. 앱 서버가 도는 동안 커밋하므로 서버가 쓰는 중인 임시 파일을 git이 읽지 않게 한다.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** 서버의 안전 저장이 이름을 바꾸기 전에 잠깐 두는 파일 (apps/server/src/fsutil.ts): git add -A가 찾은 뒤 사라지면 add 전체가 실패한다 */
const TEMP = '.*.tmp'

/** 아직 git이 아니면 저장소를 만들고, 임시 파일을 이 저장소의 제외 목록에 적는다. 첫 add보다 먼저 부른다. 새로 만들었으면 true */
export function startGit(repo) {
  const fresh = !fs.existsSync(path.join(repo, '.git'))
  if (fresh) execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { stdio: 'pipe' })
  const file = path.join(repo, '.git/info/exclude')
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  if (!text.split('\n').includes(TEMP)) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}${TEMP}\n`)
  }
  return fresh
}
