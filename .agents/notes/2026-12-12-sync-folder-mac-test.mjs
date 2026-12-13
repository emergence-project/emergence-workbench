// 명세 91 PR 1 맥 시험 도구 (2026-12-12): 동기화 폴더(iCloud Drive 등)에서 파일이 어떻게 보이고 읽히고 쓰이는지 적는다.
// 앱 코드를 부르지 않는다. 의존성 없음. Node 18 이상.
// 실행: node .agents/notes/2026-12-12-sync-folder-mac-test.mjs <명령> <경로> [글]
//   info <파일>          크기 · 블록 수 · 받지 않은 파일인지 (size > 0 이고 blocks === 0)
//   read <파일>          내용을 읽는 데 걸린 시간과 오류 (60초가 넘으면 「기다림」으로 적는다)
//   write <파일> <글>    조율 없이 바로 쓴다 (writeFileSync)
//   atomic <파일> <글>   앱의 writeAtomic처럼 같은 폴더의 .이름.xxxx.tmp에 쓰고 이름을 바꾼다
//   ls <폴더>            숨은 파일까지 나열하고, 충돌 사본 · 임시 파일로 보이는 이름에 표시를 단다
//   download <파일>      brctl download를 부르고 블록 수가 0이 아니게 될 때까지 1초마다 본다 (최대 120초)
// 실제 라이브러리 말고 iCloud Drive/rw-sync-test/ 같은 시험 폴더에서만 쓴다.
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [cmd, target, ...rest] = process.argv.slice(2)
const now = () => new Date().toISOString()

function info(file) {
  const st = fs.statSync(file)
  return { size: st.size, blocks: st.blocks, dataless: st.size > 0 && st.blocks === 0, mtime: st.mtime.toISOString() }
}

function mark(name) {
  if (/\.tmp$/.test(name)) return '임시 파일'
  if (/ \d+(\.[^.]+)?$/.test(name)) return 'iCloud 충돌 사본으로 보임 (이름 2)'
  if (/conflicted copy/i.test(name)) return 'Dropbox 충돌 사본'
  if (/\.sync-conflict-/.test(name)) return 'Syncthing 충돌 사본'
  if (/^\..*\.icloud$/.test(name)) return 'iCloud 자리표시 (.icloud)'
  return ''
}

async function main() {
  if (!cmd || !target) { console.log('쓰는 법은 이 파일 머리의 주석을 보세요.'); process.exit(1) }
  const file = path.resolve(target)
  switch (cmd) {
    case 'info':
      console.log(JSON.stringify({ at: now(), file, ...info(file) }, null, 2))
      break
    case 'read': {
      const before = info(file)
      const t0 = Date.now()
      const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 60_000))
      const reading = fs.promises.readFile(file).then((b) => ({ ok: true, bytes: b.length }), (e) => ({ ok: false, code: e.code, message: e.message }))
      const r = await Promise.race([reading, timeout])
      const ms = Date.now() - t0
      console.log(JSON.stringify({ at: now(), file, before, result: r === 'timeout' ? '60초 넘게 기다림' : r, ms, after: info(file) }, null, 2))
      process.exit(0)
    }
    case 'write':
      fs.writeFileSync(file, `${rest.join(' ')}\n`)
      console.log(JSON.stringify({ at: now(), file, how: 'write', ...info(file) }, null, 2))
      break
    case 'atomic': {
      const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${randomBytes(4).toString('hex')}.tmp`)
      fs.writeFileSync(tmp, `${rest.join(' ')}\n`)
      fs.renameSync(tmp, file)
      console.log(JSON.stringify({ at: now(), file, how: 'atomic', tmp: path.basename(tmp), ...info(file) }, null, 2))
      break
    }
    case 'ls':
      for (const name of fs.readdirSync(file).sort()) {
        const full = path.join(file, name)
        let st
        try { st = fs.statSync(full) } catch { console.log(`${name}\t(읽지 못함)`); continue }
        console.log([name, st.size, st.blocks, mark(name)].join('\t'))
      }
      break
    case 'download': {
      const t0 = Date.now()
      const out = await new Promise((resolve) => execFile('brctl', ['download', file], (err, stdout, stderr) => resolve({ err: err?.message, stdout, stderr })))
      let st = info(file)
      while (st.dataless && Date.now() - t0 < 120_000) { await new Promise((r) => setTimeout(r, 1000)); st = info(file) }
      console.log(JSON.stringify({ at: now(), file, brctl: out, ms: Date.now() - t0, ...st }, null, 2))
      break
    }
    default:
      console.log(`모르는 명령: ${cmd}`)
      process.exit(1)
  }
}

await main()
