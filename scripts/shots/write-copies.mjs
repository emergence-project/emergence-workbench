// 예제의 「덮어쓴 파일」 (12/26): 에이전트가 덮어쓰기 전의 사본 둘과 덮어쓴 지금 파일. 모양은 서버 agentWriteCopies.ts와 같다
import fs from 'node:fs'
import path from 'node:path'

const FILES = [
  { file: 'data/degree-runs.csv', id: '0000000b', ago: 4, old: 'n,degree,ok\n20,5,1\n40,5,1\n', now: 'n,degree,ok\n20,5,1\n' },
  { file: 'code/draw_kempe.py', id: '0000000a', ago: 26, old: 'print("chains, two colours")\n', now: 'print("chains")\n' },
]
const store = (sandbox, r) => path.join(sandbox, 'config', 'agent-chats', 'write-copies', r.id.replace(/[^\w.-]/g, '_'))

export function seedWriteCopies(sandbox, research, chat) {
  for (const f of FILES) {
    const at = new Date(Date.now() - f.ago * 60_000).toISOString()
    const id = `${at.replace(/[-:]/g, '').replace(/\.\d+Z$/, '')}-${f.id}`
    const dir = path.join(store(sandbox, research), id), to = path.join(research.path, f.file)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'copy'), f.old)
    fs.writeFileSync(path.join(dir, 'info.json'), `${JSON.stringify({ id, file: f.file, at, size: f.old.length, chat })}\n`)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.writeFileSync(to, f.now)
  }
}

/** 뒤 화면의 예제가 그대로이게 */
export function dropWriteCopies(sandbox, research) {
  fs.rmSync(store(sandbox, research), { recursive: true, force: true })
  for (const f of FILES) fs.rmSync(path.join(research.path, f.file), { force: true })
}
