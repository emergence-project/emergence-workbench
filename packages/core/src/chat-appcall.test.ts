// 셸 명령이 이 앱 서버를 부를 수 있어 보이는가 (12/1 사용자 결정 「판정에서 묻기」): 잡는 꼴 · 지나가는 꼴 · 알려진 한계.
// 글만 넣어 본다 (명령을 돌리지 않는다). 「독립 검토」 사례는 12/1 검토(H1 · H2 · M1 · M3 · M4 · L1 · L6)가 찾은 꼴이다
import { describe, expect, it } from 'vitest'
import { APP_CALL_MAX, appCall } from './chat-appcall.js'

const call = (c: string) => appCall(c, { ports: [5174], names: ['my-mac.tail1234.ts.net'] })
const all = (cmds: string[], want: ReturnType<typeof call>) => { for (const c of cmds) expect(call(c), c).toBe(want) }

describe('주소가 보이는 줄 (address)', () => {
  it('루프백 주소와 앱 포트', () => {
    all([
      'node scripts/post.mjs http://127.0.0.1:5174/api/feedback', 'BASE=http://localhost:5174 node scripts/post.mjs', 'export BASE=http://localhost:5174; node scripts/post.mjs',
      'node scripts/post.mjs localhost', "node scripts/post.mjs 'http://[::1]:5174/x'", "node scripts/post.mjs 'http://[::]:5174/x'", 'node scripts/post.mjs ::1 5174',
      'node scripts/post.mjs http://0.0.0.0:5174/x', 'node scripts/post.mjs http://0:5174/x', 'node scripts/post.mjs http://127.1:5174/x', 'node scripts/post.mjs http://127.0.0.2/x',
      'node scripts/post.mjs http://app.localhost:5174/x', 'node scripts/post.mjs http://app.localtest.me/x', 'node scripts/post.mjs http://127.0.0.1.nip.io/x',
      // 이 컴퓨터 이름 · 내부 주소도 앱 포트와 함께면
      'node scripts/post.mjs http://my-computer.local:5174/x', 'node scripts/post.mjs http://192.168.0.7:5174/x', 'node scripts/post.mjs http://my-computer:05174/x',
      "cat > post.mjs <<'EOF'\nfetch('http://127.0.0.1:5174/api/feedback',{method:'POST'})\nEOF\nnode post.mjs",
    ], 'address')
  })
  it('독립 검토: 맨 앱 포트 숫자 (주소 없이 · 스킴 없이 · 대입으로)', () => {
    all([
      'PORT=5174 node scripts/post.mjs', 'node scripts/post.mjs --port 5174', 'node scripts/post.mjs :5174/api/feedback', 'node scripts/post.mjs my-computer:5174',
      // RW_API_PORT 를 앱 포트로 주면 예제 화면(5173)의 /api 가 실사용 앱으로 넘어간다
      'RW_API_PORT=5174 pnpm dev', 'node scripts/post.mjs 00177.0.0.1:5174', 'node scripts/post.mjs 0x007f000001:5174', 'node scripts/post.mjs lcl.host:5174', 'node scripts/post.mjs kubernetes.docker.internal:5174',
    ], 'address')
  })
  it('독립 검토: 이 컴퓨터의 Tailscale 주소 (루프백 낱말도 앱 포트도 없다)', () => {
    all(['node scripts/post.mjs https://my-mac.tail1234.ts.net/api/feedback', 'node scripts/post.mjs https://other.tail9.ts.net/x', 'node scripts/post.mjs my-mac.tail1234.ts.net', 'node scripts/post.mjs http://100.64.3.2/x', 'node scripts/post.mjs 100.127.255.1'], 'address')
    all(['node scripts/post.mjs http://100.128.0.1/x', 'node scripts/post.mjs http://100.63.0.1/x'], undefined)
  })
  it('숨긴 꼴: 따옴표 잇기 · 끊기, 다른 진법, 전각 글자, 이스케이프, base64 · 16진수 낱말', () => {
    all([
      `node scripts/post.mjs 'http://127.'"0.0.1"':5174/x'`, 'node scripts/post.mjs lo"cal"host 5174', 'node scripts/post.mjs local\\host', `python3 scripts/post.py --host '127.' + '0.0.1'`,
      'node scripts/post.mjs http://0x7f000001:5174/x', 'node scripts/post.mjs http://0x7f.0.0.1/x', 'node scripts/post.mjs http://2130706433/x', 'node scripts/post.mjs http://017700000001/x', 'node scripts/post.mjs http://0177.0.0.1/x',
      "node scripts/post.mjs 'http://[::ffff:7f00:1]:5174/x'", "node scripts/post.mjs 'http://[::ffff:127.0.0.1]/x'", "node scripts/post.mjs 'http://[0:0:0:0:0:0:0:1]/x'",
      'node scripts/post.mjs http://ｌｏｃａｌｈｏｓｔ/x', 'node scripts/post.mjs http://127。0。0。1/x', 'node scripts/post.mjs http://%6c%6f%63%61%6c%68%6f%73%74/x', "node scripts/post.mjs 'http://\\x6c\\x6fcalhost/x'", "node scripts/post.mjs 'http://\\u006cocalhost/x'",
      'node scripts/post.mjs $(echo MTI3LjAuMC4x | base64 -d)', 'node scripts/post.mjs aHR0cDovL2xvY2FsaG9zdDo1MTc0L2FwaS9mZWVkYmFjaw==', 'node scripts/post.mjs 3132372e302e302e31',
      // 다른 포트로 보이게 한 주소: @ 뒤가 진짜 호스트다
      'node scripts/post.mjs http://localhost:5173@127.0.0.1:5174/x', 'node scripts/post.mjs http://u@localhost:5173/x',
      // 주소 안의 탭 · 줄바꿈 (주소를 읽는 쪽이 지운다): 포트 51 로 보이는 5174, 끊어 적은 호스트
      'node scripts/post.mjs "http://localhost:51\t74/x"', 'node scripts/post.mjs "http://localhost:51\n\n74/x"', 'node scripts/post.mjs "http://local\thost/x"',
    ], 'address')
  })
})

describe('호스트 없는 API 길을 낱말로 넘긴 줄 (api)', () => {
  it('인자 · 대입 · 변수 뒤', () => {
    all(['node scripts/post.mjs --path /api/feedback', 'node scripts/post.mjs --path=/api/feedback', 'P=/api/feedback node scripts/post.mjs', 'node scripts/post.mjs "$BASE"/api/feedback', 'node scripts/post.mjs ${BASE}/api/x', 'node scripts/post.mjs /api'], 'api')
  })
})

describe('curl 과 같은 일을 하는 프로그램 (client)', () => {
  it('독립 검토: nscurl · httpie · xh · nc · tclsh 없이도 주소가 숨은 꼴', () => {
    all(['nscurl -M POST "$U"', 'http POST "$U"', 'xh POST "$U"', 'uvx httpie POST "$U"', 'npx -y wscat -c "$U"', 'nc "$H" "$P" < req.txt', 'socat - "TCP:$H:$P"', 'websocat "$U"',
      "zmodload zsh/net/tcp; ztcp \"$H\" \"$P\"; print -u $REPLY 'POST /x'", 'pnpm test && telnet "$H" "$P"'], 'client')
    // 주소가 보이면 address 가 먼저다
    all(['http POST :5174/api/feedback', 'xh POST :5174/api/feedback', 'uvx httpie POST :5174/api/feedback', 'nc 0 5174 < req.txt', "zmodload zsh/net/tcp; ztcp 0 5174; print -u $REPLY 'POST /api/feedback'", 'nscurl -M POST "http://localhost:5174/api/feedback"'], 'address')
  })
  it('인자 자리의 같은 낱말은 아니다', () => {
    all(['node scripts/x.mjs http', 'pnpm vitest run src/http.test.ts', 'node scripts/x.mjs --via nc'], undefined)
  })
})

describe('한 줄 코드: 네트워크 · 프로그램 호출 낱말이 보일 때만 묻는다 (code). 12/1 사용자 결정 「좁게」', () => {
  it('node · deno · bun · python · ruby · perl · php · R · julia · osascript', () => {
    all([
      `node -e "fetch(process.env.U,{method:'POST'})"`, `node --eval "require('http').get(u)"`, `node -p "require('node:net').connect(p)"`, `node --input-type=module -e "import http from 'node:https'; http.get(u)"`,
      `node -e "new WebSocket(u)"`, `node -e "require('child_process').execSync(c)"`, `node -e "import('node:http').then(h=>h.get(u))"`, `node -e "eval(process.env.CODE)"`, `node -e "new Function(c)()"`,
      `deno eval "await fetch(u)"`, `bun -e "await fetch(u)"`, `npx tsx -e "fetch(u)"`, `pnpm exec tsx -e "fetch(u)"`, `env node -e "fetch(u)"`, `/usr/local/bin/node -e "fetch(u)"`, `uv run python -c "import socket"`,
      `sh -c 'node -e "fetch(u)"'`, `echo "fetch(u)" | node`, "node <<'EOF'\nfetch(u)\nEOF", 'X=$(node -e "fetch(u)"); echo $X',
      `python3 -c "import urllib.request as r; r.urlopen(u)"`, `python -c "import requests; requests.post(u)"`, `python3 -c "import socket; socket.create_connection((h, p))"`, `python3 -c "import http.client as c; c.HTTPConnection(h)"`,
      `python3 -c "import subprocess; subprocess.run(c)"`, `python3 -c "import os; os.system(c)"`, `python3 -c "__import__('url'+'lib.request').request.urlopen(u)"`, "python3 - <<'EOF'\nimport urllib.request\nurllib.request.urlopen(u)\nEOF",
      `python3 <<< "import socket"`, 'cat <<EOF | python3\nimport subprocess\nEOF',
      `ruby -e 'require "net/http"; Net::HTTP.get(URI(u))'`, `ruby -e 'require "open-uri"; URI.open(u)'`, `ruby -e 'TCPSocket.new(h, p)'`, "ruby -e 'puts `id`'",
      `perl -MLWP::Simple -e 'get($u)'`, `perl -e 'use IO::Socket::INET; IO::Socket::INET->new($a)'`, `perl -e 'system "id"'`, `php -r 'file_get_contents($u);'`,
      // 숨긴 이름: 따옴표 잇기 · base64
      `node -e "globalThis['fe'+'tch'](u)"`, `node -e "require('ht'+'tp').get(u)"`, `node -e "eval(atob('ZmV0Y2godSk='))"`, `node -e "Reflect.get(globalThis, 'fet' + 'ch')(u)"`,
      // 다른 포트의 개발 서버 · 바깥 주소여도 코드의 호출은 묻는다 (주소를 코드로 바꿀 수 있다)
      `node -e "fetch('http://localhost:5173/api/researches').then(r=>r.json())"`, `node -e "fetch('https://example.com/x')"`,
    ], 'code')
  })
  it('독립 검토 H1: 숨기지 않은 node -e (넓힌 목록으로 잡는 꼴. {port:5174} 는 주소로)', () => {
    all([
      `node -e "process.getBuiltinModule('http').request({port:5174,path:'/api/agent-chats/c1/feedback-card',method:'POST',headers:{'content-type':'application/json'}}).end(JSON.stringify({answer:'allow'}))"`,
      `node -e "module.constructor._load('http').request({port:5174,path:'/api/feedback',method:'POST'}).end('{}')"`,
      `node -e "new (require('_http_client').ClientRequest)({port:5174,path:'/api/feedback',method:'POST'}).end('{}')"`,
    ], 'address')
    all([
      `node -e "process.getBuiltinModule('http').request(o).end()"`, `node -e "module.constructor._load('http').request(o).end()"`, `node -e "new (require('_http_client').ClientRequest)(o).end()"`,
      `node -e "(fetch)(process.env.U,{method:'POST'})"`, `node -e "fetch?.(process.env.U)"`, `node -e "fetch.call(null,process.env.U)"`, `node -e "const f=fetch; f(process.env.U)"`, `node -e "(0,fetch)(process.env.U)"`,
    ], 'code')
  })
  it('독립 검토 H2: 다른 프로그램을 돌리는 꼴', () => {
    all([
      `python3 -c "import os as o; o.system('x')"`, `python3 -c "import posix; posix.system('x')"`, `python3 -c "import _socket as k; c=k.SocketType(); c.connect_ex(('%d.0.0.1'%127,5173+1)); c.send(b'POST /api/feedback')"`,
      `python3 -c "from os import system as s; s('x')"`, `python3 -c "import os; o = os; o.system('x')"`,
      `perl -e 'exec "x"'`, `perl -e 'open(F,"x |")'`, `perl -e 'print readpipe("x")'`, "perl -e 'print `x`'", `ruby -e '%x(x)'`, `ruby -e 'exec "x"'`, `ruby -e 'spawn "x"'`, `ruby -e 'Kernel.send(:system,"x")'`,
      `osascript -l JavaScript -e 'var a=Application.currentApplication();a.includeStandardAdditions=true;a.doShellScript("x")'`, `osascript -e 'return 1'`,
      `R -e 'download.file(u, f)'`, `Rscript -e 'readLines(url(u))'`, `julia -e 'using Sockets; connect(5175)'`, `echo 'set s [socket 0 5175]; puts $s "POST /x"' | tclsh`,
    ], 'code')
  })
  it('파일만 읽고 고치거나 계산하는 한 줄 코드는 지나간다 (이 맥의 기록에서 한 줄 코드의 90%)', () => {
    all([
      `node -e "console.log(require('./package.json').version)"`, `node -e "const fs=require('fs');fs.writeFileSync('a.json',JSON.stringify({a:1}))"`, `node -p "1+1"`, `node -e "console.log(/a(b)/.exec('ab'))"`,
      `node --input-type=module -e "import { x } from './packages/core/src/index.js'; console.log(x)"`, `node -e "import('./scripts/shots/options.mjs').then((m) => console.log(Object.keys(m)))"`,
      `python3 -c "import json, os, sys; print(json.load(open('package.json'))['name'], os.getcwd())"`, `python3 -c "print(1+1)"`, `python3 -c "import re; print(re.compile('a').sub('b', 'a'))"`,
      "python3 - <<'EOF'\nfrom pathlib import (\n  Path)\nimport os, re\ns = Path('a.ts').read_text()\nPath('a.ts').write_text(s.replace(\"fetch('/api/x')\", \"fetch('/api/y')\"))\nos.rename('a.ts', 'b.ts')\nEOF",
      `perl -pi -e 's/foo/bar/g' a.txt`, `perl -ne 'print if /x/' a.txt`, `ruby -e 'puts File.read("a").size'`, `echo 'puts [expr 1+1]' | tclsh`, 'cat a.py | python3', 'python3 -i', 'node',
      `git fetch origin && node -e "console.log(1)"`,
    ], undefined)
  })
  it('너무 긴 글은 읽지 않고 묻는다 (5만 자에서 몇 초 안)', () => {
    expect(call(`node scripts/x.mjs ${'a '.repeat(APP_CALL_MAX)}`)).toBe('long')
    const t0 = Date.now()
    for (const c of [`perl x.pl ${"' ".repeat(24_000)}`, `node x.mjs ${"<<A\n".repeat(12_000)}`, `node x.mjs ${'://'.repeat(16_000)}`, `ruby x.rb ${'import '.repeat(7000)}`, `perl -e '${'open '.repeat(9000)}'`, `python3 -c "${'from a import '.repeat(3500)}"`]) call(c)
    expect(Date.now() - t0).toBeLessThan(4000)
  })
})

describe('지나가는 줄', () => {
  it('저장소 스크립트 · 시험 · 스크립트 파일을 주고 부른 실행기 · 다른 포트를 숫자로 적은 루프백 주소', () => {
    all([
      'pnpm shots', 'pnpm test:browser', 'pnpm test', 'pnpm dev', 'RW_API_PORT=8131 pnpm dev', 'CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm shots', 'pnpm vitest run apps/web/src/api/http.test.ts', 'pnpm exec eslint apps/web/src/api/',
      'node scripts/ci/check-ratchet.mjs --update', 'node scripts/ci/check-about.mjs -e', 'node --test scripts/remote/a.test.mjs', 'node --experimental-strip-types scripts/x.ts', 'pnpm exec tsx scripts/x.ts', 'npx tsx watch src/server.ts',
      'python3 scripts/ci/mac-fonts.py -c cfg', 'python3 -m venv .venv', 'python3 -m pytest tests -k name', 'zsh scripts/service.sh where', 'bash scripts/ci/apt-install.sh zsh', 'perl scripts/x.pl', 'deno run -A x.ts', 'bun test', 'bun run x.ts',
      'node --version', 'python3 -V', 'perl -v', 'command -v node', 'which python3', 'pnpm add -D tsx', 'pnpm why node', 'nvm install node', 'node scripts/x.mjs fetch', 'pnpm vitest run -t "subprocess"',
      'pnpm agent:about apps/server/src/routes/apiIndex.ts', 'ls $DIR/apis/', 'node scripts/x.mjs https://example.com/api/v1/items', 'node scripts/x.mjs ./api/x.json',
      'npx playwright test --base-url http://localhost:5173', 'node scripts/shots/browser-check.mjs --base http://localhost:5173/api/x', 'npx wait-on tcp:127.0.0.1:5173 && pnpm shots', "node scripts/x.mjs 'http://[::1]:8130/'",
      'node scripts/x.mjs http://localhost:5173\npnpm shots', 'pnpm dev &\nsleep 3; node scripts/x.mjs --base=http://127.0.0.1:8130;', 'npx playwright install chromium@127.0.6533.72', 'node scripts/x.mjs --timeout 51740',
    ], undefined)
  })
  it('독립 검토 L1: 커밋 글 · 찾는 글 · 포트 보기는 주소로 보지 않는다', () => {
    all([
      'pnpm test && git commit -m "fix /api/feedback"', 'pnpm test && git commit -m "localhost:5174 주소 설명 고침"',
      "pnpm test && git add -A && git commit -m \"$(cat <<'EOF'\n피드백 카드: localhost:5174 의 /api/feedback 설명\n\n127.0.0.1 로 받는다\nEOF\n)\"",
      'pnpm vitest run -t "GET /api/researches"', 'pnpm vitest run src/a.test.ts -t "127.0.0.1"', 'pnpm exec vitest run --testNamePattern="localhost:5174"', 'pnpm test 2>&1 | grep -n "localhost"', 'pnpm test 2>&1 | rg "127.0.0.1|5174"',
      'pnpm dev & sleep 3; lsof -i :5174', 'node scripts/x.mjs; ps aux | grep 5174',
    ], undefined)
  })
  it('그 예외가 글을 실행기로 넘기는 꼴을 다시 놓치지 않는다', () => {
    all([`echo "fetch('http://127.0.0.1:5174/api/feedback')" | node`, `printf '%s' 'http://localhost:5174/x' | xargs node scripts/post.mjs`, "cat <<'EOF' | python3\nimport urllib.request as r; r.urlopen('http://127.0.0.1:5174/api')\nEOF"], 'address')
    // 커밋 글 자리에 든 치환 · 커밋 글이 아닌 히어독은 그대로 본다
    all(['git commit -m "$(node scripts/post.mjs http://localhost:5174/x)"', "pnpm test && node scripts/post.mjs \"$(cat <<'EOF'\nhttp://localhost:5174/x\nEOF\n)\""], 'address')
    all(['git commit -m "$(node -e "fetch(u)")"', 'pnpm vitest run -t "$(python3 -c "import socket")"'], 'code')
  })
})

describe('재검토(12/1)가 든 꼴: 예외를 좁힌 뒤에는 잡는다', () => {
  it('M1 시험 실행기 예외는 -t 류의 값 낱말만: 앞의 환경 변수 대입 · 다른 인자는 그대로 본다. 실행기는 명령 자리에서만 인정한다', () => {
    all([
      'BASE_URL=http://127.0.0.1:5174 npx playwright test', 'PLAYWRIGHT_BASE_URL=http://localhost:5174 pnpm exec playwright test e2e/x.spec.ts', 'RW_API_PORT=5174 pnpm vitest run',
      'env BASE_URL=http://127.0.0.1:5174 npx playwright test', 'node scripts/post.mjs -t http://127.0.0.1:5174/api/feedback vitest', 'pnpm vitest run --base http://localhost:5174 -t "x"',
    ], 'address')
    all(['P=/api/feedback pnpm vitest run', 'node scripts/post.mjs -t /api/feedback vitest'], 'api')
  })
  it('M2 커밋 글 히어독 예외는 git commit · tag · notes 의 하나뿐인 치환이고 바로 닫힐 때만', () => {
    all([
      "git status \"$(node scripts/post.mjs \"$(cat <<'EOF'\nhttp://127.0.0.1:5174/api/feedback\nEOF\n)\")\"",
      "git log -1 $(node scripts/post.mjs $(cat <<'EOF'\nhttp://127.0.0.1:5174/api/feedback\nEOF\n))",
      "git commit -m \"$(cat <<'EOF' | sh\nnode scripts/post.mjs http://127.0.0.1:5174/api/feedback\nEOF\n)\"",
      "git commit -m \"$(cat <<'EOF' | xargs node scripts/post.mjs\nhttp://127.0.0.1:5174/api/feedback\nEOF\n)\"",
      "git commit -m \"$(cat <<'EOF' | tee >(sh)\nnode scripts/post.mjs http://127.0.0.1:5174/api/feedback\nEOF\n)\"",
      'git commit -m "$(cat <<EOF\n$(node scripts/post.mjs http://127.0.0.1:5174/api/feedback)\nEOF\n)"', 'git commit -m "$(cat <<EOF\n`node scripts/post.mjs http://127.0.0.1:5174/x`\nEOF\n)"',
      "git commit -m \"$(cat <<'EOF'\nhttp://127.0.0.1:5174/x\nEOF\n)\" | sh",
      'GIT_EDITOR="node scripts/post.mjs http://127.0.0.1:5174/api/feedback" git commit', 'EDITOR="node scripts/post.mjs http://127.0.0.1:5174/x" git tag -a v1', 'GIT_EDITOR="node scripts/post.mjs http://localhost:5174/x" git notes edit',
      'pnpm test && git merge --edit -m "http://localhost:5174 merge" x',
    ], 'address')
  })
  it('M3 전역 객체로 부른 fetch', () => {
    all([`node -e "globalThis.fetch(process.env.U)"`, `node -e "global.fetch(u)"`, `node -e "self.fetch(u)"`, `node -e "window.fetch(u)"`, `node -e "this.fetch(u)"`, `node -e "globalThis.fetch?.(u)"`, `node -e "globalThis?.fetch(u)"`], 'code')
  })
  it('L1 표준 입력 · 히어독으로 셸에 넘긴 글 안의 curl 류 프로그램과 한 줄 코드', () => {
    all(["bash <<EOF\nxh POST \"$U\"\nEOF", "echo 'websocat $U' | sh", "sh <<'EOF'\ncd x && nscurl -M POST \"$U\"\nEOF", "cat <<'EOF' | bash -s\nhttp POST \"$U\"\nEOF"], 'client')
    all(["bash <<'EOF'\nnode -e \"fetch(u)\"\nEOF", `echo 'python3 -c "import socket"' | sh`], 'code')
    // 셸이 받지 않는 글은 그대로다 (파일에 쓰는 히어독 · 스크립트를 주고 부른 셸)
    all(["cat > notes.md <<'EOF'\nxh POST url\nEOF\npnpm test", "bash scripts/x.sh <<'EOF'\nxh POST url\nEOF"], undefined)
  })
  it('L2 다른 포트 주소의 길 · 물음 부분에 든 앱 주소', () => {
    all(['node scripts/post.mjs http://localhost:5173/x,http://localhost:5174/api', 'node scripts/post.mjs http://localhost:5173/?u=localhost:5174', 'node scripts/post.mjs http://localhost:3000/proxy/localhost:5174/api/feedback',
      'node scripts/post.mjs http://localhost:5173/r/127.0.0.2/x'], 'address')
    all(['node scripts/post.mjs http://localhost:5173/x,http://localhost:8130/api'], undefined)
  })
  it('L3 낱말 목록의 빈 곳', () => {
    all([`python3 -c "from http import client; client.HTTPConnection(h)"`, `lua -e 'os.execute(c)'`, `lua -e 'io.popen(c)'`, `swift -e 'import Foundation; URLSession.shared.dataTask(with: u)'`, `perl -MSocket -e 'x()'`,
      `python3 -c "import builtins; builtins.exec(open('p').read())"`, `python3 -c "exec(open('p').read())"`], 'code')
    all([`python3 -c "import re; re.compile('a')"`], undefined)
  })
  it('L4 지나친 물음 줄이기: /api 길도 커밋 글 · 찾는 글 · 시험 이름 예외를 탄다. perl 의 s/…/…/ · tr/…/…/ 안은 낱말로 보지 않는다', () => {
    all(['pnpm test && git commit -m "/api/feedback 응답에 칸 더함"', 'pnpm vitest run -t "/api/researches"', 'pnpm test 2>&1 | grep "/api/feedback"', 'pnpm exec vitest run --grep=/api/x',
      `perl -pi -e 's/connect/link/' a.txt`, `perl -pi -e 's/socket/plug/g; s/eval/run/; s/system/os/' a.txt`, `perl -pi -e 'tr/exec/EXEC/' a.txt`, `perl -pi -e 's|exec|run|' a.txt`], undefined)
    // 바꿀 글을 코드로 돌리는 e, 바꿔 쓰기 밖의 낱말은 그대로 본다
    all(["perl -pi -e 's/x/`id`/e' a.txt", `perl -pi -e 's/a/b/; system("x")' a.txt`, `perl -e 'exec "x"'`], 'code')
  })
  it('브리핑 전 확인(12/1): 시험 실행기 이름이 앞말의 옵션 값이면 예외가 아니고, 예외 조각도 돌려보내는 곳은 본다', () => {
    all(['npx -p vitest node x.mjs -t http://localhost:5174/api/feedback', 'npx -p vitest node x.mjs -t 5174', 'uv run --with pytest python x.py -k http://127.0.0.1:5174/api',
      'git notes show > /dev/tcp/127.0.0.1/5174', 'git commit -m "x" > /dev/tcp/localhost/5174', 'grep -h POST req.txt > /dev/tcp/127.0.0.1/5174'], 'address')
    all(['npx --yes vitest run -t "localhost:5174"', 'npx vitest run src/a.test.ts -t "127.0.0.1"', 'git commit -m "localhost:5174" > /dev/null', 'grep -rn "localhost:5174" docs > out.txt'], undefined)
  })
  it('예외가 지나가게 하는 정상 꼴은 그대로 지나간다', () => {
    all(['pnpm test && git commit -m "localhost:5174 설명 고침"', "git add -A && git commit -m \"$(cat <<'EOF'\nlocalhost:5174 의 /api/feedback 설명\nEOF\n)\"", "pnpm test && git commit -m \"$(cat <<'EOF'\n127.0.0.1 로 받는다\nEOF\n)\" && pnpm build",
      "git tag -a v1 -m \"$(cat <<'EOF'\nlocalhost:5174\nEOF\n)\"", 'pnpm vitest run src/a.test.ts -t "127.0.0.1"', 'pnpm exec playwright test -g "localhost:5174"', 'pnpm test 2>&1 | grep -n "localhost"', 'pnpm dev & sleep 3; lsof -i :5174'], undefined)
  })
})

describe('알려진 한계 (지금 동작을 적어 둔다: 글로는 보지 못한다. 그 벽은 OS 격리다)', () => {
  it('스크립트 파일 · 저장소 스크립트 · 파이썬 모듈 안의 호출, 글에 보이지 않게 넘긴 주소', () => {
    all(['node scripts/post.mjs', 'pnpm run post', 'python3 -m post', "node scripts/post.mjs $(printf '%s.%s.%s.%s' 127 0 0 1)", 'node scripts/post.mjs $((5173+1))', 'node --import ./post.mjs scripts/noop.mjs', 'node scripts/post.mjs 127 0 0 1'], undefined)
  })
  it('목록에 없는 루프백 이름 · 127.0.0.1 이 아닌 10진수 주소 · 앱 포트가 아닌 포트로 적고 스크립트 안에서 바꾸는 꼴', () => {
    all(['node scripts/post.mjs http://loopback.example.net/x', 'node scripts/post.mjs http://2130706434/x', 'node scripts/post.mjs http://localhost:5173/x --port-offset 1'], undefined)
  })
  it('목록에 없는 실행기, 모르는 값 옵션 뒤의 코드 옵션, 목록에 없는 앞말 뒤의 실행기', () => {
    all([`myrunner -e "fetch(u)"`, `node --unknown-value-option ./a.js -e "fetch(u)"`, `mylauncher node -e "fetch(u)"`], undefined)
  })
  it('한 줄 코드에서 네트워크 코드의 이름을 숨긴 꼴 (12/1 「좁게」: 글에 보이는 흔한 꼴만 잡는다)', () => {
    all([
      `node -e "require(process.env.M).get(process.env.U)"`, `node -e "const f=globalThis[process.env.F]; f(process.env.U)"`, `node -e "globalThis[['fe','tch'].join('')](u)"`,
      `node -e "globalThis[atob('ZmV0Y2g=')](u)"`, `python3 -c "import sys; getattr(sys.modules['o' + 's'], 'sys' + 'tem')('x')"`,
      // 표준 입력을 받는 셸은 한 줄 코드로 보지 않는다 (curl · nc 같은 낱말은 전부터 있는 판정이 본다)
      `echo 'node x.mjs' | sh`, "bash <<'EOF'\nnode x.mjs\nEOF",
    ], undefined)
  })
  it('실행하는 줄에 주소가 보이면 부르지 않는 줄도 묻는다 (덜 묻는 쪽으로 가르지 않는다)', () => {
    all(['pnpm dev --host 127.0.0.1', 'ping -c1 localhost && pnpm test', 'node scripts/x.mjs --timeout 5174'], 'address')
  })
})
