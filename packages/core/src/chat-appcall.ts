/**
 * 셸 명령이 이 앱 서버(이 컴퓨터의 루프백)를 부를 수 있어 보이는가 (2026-12-01 사용자 결정 「판정에서 묻기」).
 * 서버는 화면의 누름과 에이전트의 요청을 MCP 입구가 붙이는 머리로만 가른다. OS 격리 밖에서 도는 대화(앱 고치기 · 중앙)가 curl 이 아닌
 * 프로그램(node -e · python -c …)으로 앱 API 를 부르면 사용자의 누름으로 읽힌다. 그래서 그런 줄은 curl 처럼 사용자에게 묻는다(agentLoopback.ts appCallAsk).
 * 글만 본다: 걸러 내는 것이지 벽이 아니다. 무엇이 걸리나:
 * - code: 실행기(node · python · perl · ruby · deno · bun · php · R · julia · osascript · tclsh …)에 넘긴 한 줄 코드(-e · -c · -p · -r · eval 류,
 *   표준 입력 · 히어독으로 넘긴 코드)에 네트워크를 부르거나 다른 프로그램 · 글을 돌리는 낱말(NET)이 보일 때. 파일만 읽고 고치는 한 줄 코드는 묻지 않는다
 *   (12/1 사용자 결정 「좁게」: 이 맥의 기록에서 한 줄 코드의 90%가 그런 코드였고, 모두 물으면 대화마다 8번씩 물었다).
 *   낱말 목록이라 이름을 숨긴 코드는 지나간다: 글에 보이는 흔한 꼴만 잡는다
 * - address: 루프백 주소(localhost · *.localhost · 127.x · 0.0.0.0 · [::1] · [::] · ::ffff:127.… · 16진수 · 10진수 · 8진수로 적은 127.0.0.1 ·
 *   //0 · localtest.me 같은 루프백 이름), 이 컴퓨터의 Tailscale 주소(*.ts.net · 100.64.0.0/10 · 서버가 아는 이름), 맨 앱 포트 숫자
 *   ({port:5174} · PORT=5174 · :5174/… · 호스트:5174 · RW_API_PORT=5174)
 * - api: 셸 낱말로 넘긴 호스트 없는 앱 API 길(--path /api/… · P=/api/… · "$BASE"/api/…)
 * - client: curl 과 같은 일을 하는 프로그램(nscurl · http · xh · httpie · nc · socat · telnet · websocat · zsh 의 ztcp …)
 * - long: 너무 긴 글(5만 자 넘음)은 읽지 않고 묻는다
 * 주소는 숨긴 꼴도 본다: 따옴표를 잇거나 끊은 글('127.'+'0.0.1' · lo"cal"host), 전각 글자, %xx · \xNN · \uNNNN, base64 · 16진수로 적은 낱말, 주소 안의 탭 · 줄바꿈.
 * 주소 · /api 길로 보지 않는 글: 커밋 글(앞말 없는 git commit -m … · $(cat <<'EOF' … EOF)), 찾는 글(grep 조각), 명령 자리에 선 시험 실행기의 -t "…" 값,
 * 포트 보기(lsof · ps). 주소로 보지 않는 글: 앱 포트가 아닌 포트를 숫자로 적은
 * 루프백 주소(localhost:5173/… 개발 서버).
 * 보지 못하는 것: 스크립트 파일 안의 호출(node x.mjs · pnpm <스크립트> · python -m <모듈>: 인자 · 환경 변수로 넘긴 주소가 글에 보이지 않으면),
 * 계산으로 만든 주소, 이름을 숨긴 한 줄 코드, 목록에 없는 루프백 이름 · 실행기 · 값을 받는 옵션, 읽기 프로그램이 명령을 돌리는 꼴(sed 의 e · less 의 +!).
 * 그 벽은 OS 격리가 선다
 */
import { leading } from './chat-auto.js'
import { redirects, segments, unmask, words } from './chat-shell.js'
import { wrappedTexts } from './chat-unwrap.js'

export type AppCall = 'address' | 'api' | 'client' | 'code' | 'long'
export interface AppCallOpts {
  /** 이 앱 서버가 듣는 포트들 */
  ports: number[]
  /** 이 컴퓨터를 가리키는 이름 (서버가 아는 Tailscale 이름 등) */
  names?: string[]
}

/** 이보다 긴 글은 읽지 않고 묻는다 (정규식 · 낱말 나누기가 길이만큼 걸리게 두고, 그래도 긴 글은 보지 않는다) */
export const APP_CALL_MAX = 50_000

const HOST = new RegExp([
  String.raw`(?<![a-z0-9_-])localhost(?![a-z0-9_-])`,
  String.raw`(?<![\w.])0*127(?:\.\d{1,3}){1,3}(?!\w|\.\d)`,
  String.raw`(?<![\w.-])0\.0\.0\.0(?!\w|\.\d)`,
  // [::1] · [::] · [0:0:0:0:0:0:0:1]. 파이썬의 x[::1] 은 아니다
  String.raw`(?<![\w\])])\[[0:]*:[0:]*:(?:0{0,3}1)?\]`,
  String.raw`(?<![\w:.[])::1(?![\w:.\]])`,
  String.raw`::ffff:(?:7f[0-9a-f]{2}:|127\.|0:)`,
  String.raw`(?<![\w.])0x0*7f(?:[0-9a-f]{6}(?![0-9a-f])|\.)`,
  String.raw`(?<![\w.])2130706433(?![\w.])`,
  String.raw`(?<![\w.])0+177(?:\.|0{7}1(?!\d))`,
  String.raw`:\/\/0(?=[:\/?#'"\x60\s)]|$)`,
  String.raw`(?<![a-z0-9-])(?:localtest\.me|lvh\.me|vcap\.me|localho\.st|lacolhost\.com|nip\.io|sslip\.io|xip\.io|lcl\.host|docker\.internal)(?![a-z0-9-])`,
  // Tailscale: 「폰에서 보기」가 켜진 컴퓨터는 https://<맥>.<tailnet>.ts.net 이 이 앱 서버다
  String.raw`\.ts\.net(?![a-z0-9-])`, String.raw`(?<![\w.])100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}(?!\w|\.\d)`,
].join('|'))
/** 호스트 없이 적은 앱 API 길로 시작하는 셸 낱말 (따옴표를 벗긴 낱말: /api/x · --path=/api/x · P=/api/x · $BASE/api/x · ${BASE}/api/x) */
const API_WORD = /^(?:[\w-]+=)?(?:\$\{?\w+\}?)?\/api(?:[/?#;|&)]|$)/
/**
 * 포트를 숫자로 적은 맨 루프백 주소와 그 길: 앱 포트가 아니면 뺀다. 앞에 @ 가 있거나(user@host) 뒤가 끝 · 빈칸 · 따옴표 · 구분 글자가 아니면
 * (host:port@다른 호스트 · 주소 안의 탭 · 줄바꿈 뒤에 숫자가 이어지는 꼴: 주소를 읽는 쪽이 탭 · 줄바꿈을 지워 포트가 이어진다) 빼지 않는다.
 * 길 · 물음 부분에 또 주소 · 앱 포트가 들어 있어도 빼지 않는다 (…:5173/x,http://localhost:5174/api · …:3000/proxy/localhost:5174)
 */
const LITERAL = /(?<![\w@.-])(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|\[::1\]):(\d{1,5})(?!\d)((?:\/[^\s'"`<>|;&()\\]*)?)(?=$|[ '"`);|&<>,]|[\t\r\n]+(?![\t\r\n\d]))/

type Lang = 'js' | 'py' | 'perl' | 'ruby' | 'php' | 'r' | 'julia' | 'osa' | 'other'
const any = (...parts: string[]) => new RegExp(parts.join('|'))
const BT = '\\x60'
/**
 * 한 줄 코드에서 네트워크를 부르거나 다른 프로그램 · 글을 돌리는 낱말 (소문자로 고친 글에서, 그 언어의 실행기가 한 줄 코드를 받을 때만 본다).
 * 걸러 내는 목록이다: 여기 없는 이름 · 숨긴 이름은 지나간다 (시험 「알려진 한계」)
 */
const NET: Record<Lang, RegExp> = {
  js: any(
    // fetch 를 이름으로 쓰는 꼴: fetch( · (fetch)( · fetch?.( · fetch.call · f = fetch · (0,fetch). 따옴표 안의 낱말 · .fetch · git fetch 는 아니다
    String.raw`(?<!\bgit\s+)(?<![\w.'"${BT}-])fetch(?![\w'"${BT}-])`, String.raw`\[\s*fetch\s*\]`, String.raw`\b(?:globalthis|global|self|window|this)\s*\??\.\s*fetch\b`, 'xmlhttprequest', 'websocket', 'eventsource', 'sendbeacon',
    String.raw`\b(?:require|import|from)\b[\s('"${BT}]*(?:node:)?(?:https?|http2|net|tls|dgram|dns|undici|axios|got|node-fetch|superagent|ws|child_process|worker_threads|cluster|vm|module|repl|inspector)\b(?![\w.\/-])`,
    'getbuiltinmodule', String.raw`\b_load\b`, String.raw`_http_\w+`, '_tls_wrap', String.raw`process\s*\.\s*binding`, 'internalbinding',
    String.raw`\b(?:https?|http2|net|tls)\s*\.\s*(?:request|get|connect|createconnection)\b`, 'createconnection', String.raw`\.connect\s*\(`,
    String.raw`\b(?:deno|bun)\s*\.\s*(?:connect|run|command|spawn|\$)`, String.raw`\beval\s*\(`, String.raw`new\s+function\b`, String.raw`\bimport\s*\(\s*(?!['"${BT}]?\.{0,2}\/)`,
    'child_process', 'execsync', 'spawnsync', 'execfile', String.raw`(?<![.\w])(?:exec|spawn|fork)\s*\(`,
  ),
  py: any(
    'urllib', 'urlopen', String.raw`\b(?:requests|httpx|aiohttp|httplib2?|pycurl|ftplib|smtplib|telnetlib|xmlrpc|socketserver|asyncio|socket|_socket|subprocess|posix|pty|ctypes|pexpect|webbrowser|importlib|multiprocessing)\b`,
    String.raw`http\s*\.\s*client`, String.raw`\bfrom\s+http\s+import\b`, 'connect_ex', String.raw`\.connect\s*\(`, '__import__', String.raw`(?<!\w)(?:eval|exec)\s*\(`, String.raw`(?<![.\w])compile\s*\(`,
    // os 로 프로그램을 돌리는 꼴과 os 에 다른 이름을 붙이는 꼴 (import os as o · from os import system · getattr(os, …) · o = os)
    String.raw`\.\s*(?:system|popen|exec[lv]\w*|spawn[lv]\w*|posix_spawn\w*|startfile)\s*\(`, String.raw`\bimport\s+os\s+as\b`, String.raw`\bfrom\s+os\s+import\b`, String.raw`getattr\s*\(\s*\(?\s*os\b`, String.raw`=\s*os\s*(?:[;\n]|$)`,
  ),
  perl: any(String.raw`\b(?:exec|system|readpipe|qx|fork|connect)\b`, 'socket', BT, String.raw`\bopen\b[^;\n]*\|`, 'lwp', 'http::', 'net::', 'io::socket', String.raw`\beval\b`),
  ruby: any('%x', String.raw`\b(?:exec|spawn|system|fork|popen|open3|eval|instance_eval|tcpsocket|udpsocket|socket|httparty|faraday)\b`, BT, String.raw`send\s*\(\s*:`, 'net::', String.raw`net\/http`, 'open-uri', String.raw`uri\s*\.\s*open`),
  php: any('curl_', 'fsockopen', 'file_get_contents', 'stream_socket', 'shell_exec', 'passthru', 'proc_open', String.raw`\b(?:exec|system|popen|eval)\b`, BT),
  r: any(String.raw`download\.file`, String.raw`\burl\s*\(`, String.raw`\bsystem2?\s*\(`, 'socketconnection', 'curl', 'httr', String.raw`\beval\s*\(`),
  julia: any('sockets', String.raw`\brun\s*\(`, 'download', String.raw`\bhttp\b`, String.raw`\bconnect\s*\(`, String.raw`\beval\b`),
  // osascript 는 다른 프로그램을 부리는 것이 일이다: 한 줄 코드는 모두 묻는다
  osa: /[\s\S]?/,
  other: any('socket', String.raw`os\s*\.\s*execute`, String.raw`io\s*\.\s*popen`, 'urlsession', String.raw`\b(?:exec|spawn|system|eval|connect|http|url|download)\b`, String.raw`open\s*[("' ]*\|`),
}

/** curl 과 같은 일을 하는 프로그램 (명령 자리에서). curl · wget · nc · telnet · ssh 는 전부터 「외부」지만 줄 처음의 nc 가 크리티컬로 읽히지 않던 것도 여기서 잡는다 */
const CLIENTS = new Set(['nscurl', 'http', 'https', 'xh', 'xhs', 'httpie', 'curlie', 'wget', 'aria2c', 'lynx', 'w3m', 'links', 'telnet', 'nc', 'ncat', 'netcat', 'socat', 'websocat', 'wscat', 'grpcurl', 'hey', 'ab', 'wrk', 'siege', 'ztcp', 'zsocket'])
/** 다른 프로그램을 받아 돌리는 앞말: 그 뒤 낱말들도 명령 자리로 본다 (npx · uvx httpie …) */
const LAUNCH = /^(npx|bunx|uvx|pipx|pnpm|yarn|npm|uv|env|sudo|doas|xargs|arch|caffeinate|timeout|stdbuf|watch|parallel|setsid|script|unbuffer|flock|taskset|mise|asdf|conda|poetry|pipenv|hatch|pdm|rye|direnv|dotenv|dotenvx|cross-env|op|exec|dlx|run|tool|x)$/
const ZSH_NET = /zsh\/net\/|\bztcp\b|\bzsocket\b/

interface Runner { lang: Lang; flags: string; words?: string[]; value?: string[] }
const JS: Runner = { lang: 'js', flags: 'ep', words: ['eval', 'repl'], value: ['-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file', '--title'] }
const PY: Runner = { lang: 'py', flags: 'c', value: ['-W', '-X'] }
const E: Runner = { lang: 'other', flags: 'e' }
const IN: Runner = { lang: 'other', flags: '' }
const R: Runner = { lang: 'r', flags: 'e' }
/** 코드를 받아 돌리는 프로그램과 그 한 줄 코드 옵션의 글자 (flags: -e · -pe 처럼 묶여도), 코드를 받는 낱말(words), 값을 받는 옵션(value) */
const RUNNERS: Record<string, Runner> = {
  node: JS, nodejs: JS, bun: JS, deno: JS, tsx: JS, 'ts-node': JS,
  perl: { lang: 'perl', flags: 'eE', value: ['-I'] }, ruby: { lang: 'ruby', flags: 'e', value: ['-r', '-I', '-C', '-E', '-K'] }, php: { lang: 'php', flags: 'rRBE', value: ['-d', '-z'] },
  lua: { lang: 'other', flags: 'e', value: ['-l'] }, luajit: { lang: 'other', flags: 'e', value: ['-l'] }, rscript: R, julia: { lang: 'julia', flags: 'eE', value: ['-L', '-J', '-t', '-p'] },
  osascript: { lang: 'osa', flags: 'e', value: ['-l', '-s'] }, swift: E, expect: { lang: 'other', flags: 'c' }, groovy: E, elixir: E, racket: E, guile: { lang: 'other', flags: 'c' }, clojure: E, clj: E, sbcl: E,
  tclsh: IN, wish: IN, jshell: IN, irb: { lang: 'ruby', flags: '' }, pry: { lang: 'ruby', flags: '' }, ghci: IN, erl: IN, scala: E, kotlinc: E,
}
const runnerOf = (word: string): Runner | undefined => {
  const base = word.split('/').pop()!
  const name = base.toLowerCase()
  if (base === 'R') return R
  return /^(python|pypy)[\d.]*$/.test(name) ? PY : Object.hasOwn(RUNNERS, name) ? RUNNERS[name] : undefined
}
/** 꾸러미 관리의 낱말: 바로 뒤의 실행기 이름은 꾸러미 이름이다 (pnpm add tsx). 그 밖의 인자 자리(pnpm add -D tsx)는 명령 자리가 아니라 보지 않는다 */
const PACKAGE_WORD = /^(add|install|i|remove|rm|uninstall|un|up|update|upgrade|why|ls|list|info|view|outdated|link|unlink|use|search|create|init|audit|config|-D|-g|-S|-E)$/
const GENERIC = /^--?(eval|print|exec|command|execute)(=|$)/
const STDIN = /^(-|\/dev\/stdin|\/dev\/fd\/0|\/proc\/self\/fd\/0)$|^<\(/
const INFO = /^(-v+|-V|-h|--version|--help|-version|--v8-options)$/

/** 실행기(w[i])에 한 줄 코드를 넘기는가: 코드 옵션 · 표준 입력 · 스크립트 파일 없이 부름. 스크립트 파일을 주고 부르면 아니다 (그 뒤의 낱말은 스크립트의 인자다) */
function inlineAt(w: string[], i: number, r: Runner): boolean {
  const flag = r.flags ? new RegExp(`^-[A-Za-z]*[${r.flags}]`) : undefined
  let positional = false
  const args = w.slice(i + 1)
  for (let j = 0; j < args.length; j++) {
    const a = args[j]!
    if (a === '--') { positional ||= j + 1 < args.length; break }
    if (r.value?.includes(a)) { j++; continue }
    // python -m <모듈>: 모듈을 스크립트처럼 돌린다 (한 줄 코드가 아니다)
    if (r === PY && /^-[A-Za-z]*m$/.test(a)) return false
    if (STDIN.test(a) || GENERIC.test(a) || flag?.test(a) || (!positional && r.words?.includes(a))) return true
    if (a.startsWith('-')) continue
    positional = true
    // 파일로 보이는 낱말(/ · . 이 든 것)이 스크립트다: 그 뒤는 스크립트의 인자
    if (/[/.]/.test(a)) return false
  }
  // 스크립트가 없으면 표준 입력의 코드를 돌린다 (echo … | node · python3 <<EOF · node). 버전 · 도움말만 묻는 줄은 아니다
  return !positional && !(args.length > 0 && args.every((a) => INFO.test(a)))
}

/**
 * 히어독 본문을 떼어 낸다 (줄을 한 번씩만 본다). flat = 본문을 뺀 글, bodies = 본문들.
 * message = 커밋 글이라 주소로 보지 않는 본문. 좁게만 인정한다 (12/1 재검토): 그 줄의 마지막 조각이 앞말 · 대입 없는 git commit · tag · notes 이고,
 * $(cat <<'구분자' 가 그 조각의 하나뿐인 치환이며, 구분자를 따옴표로 쌌고(본문이 펼쳐지지 않는다), 구분자 뒤에 아무것도 없고(| sh 가 없다),
 * 본문 다음 줄이 ) 로 바로 닫힌 뒤 줄이 끝나거나 ; && || 가 온다
 */
function heredocs(cmd: string): { flat: string; bodies: { body: string; message: boolean }[] } {
  if (!cmd.includes('<<')) return { flat: cmd, bodies: [] }
  const lines = cmd.split('\n')
  const flat: string[] = []
  const bodies: { body: string; message: boolean }[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    flat.push(line)
    const m = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1/.exec(line.replace(/<<</g, '   '))
    if (!m) continue
    const tail = line.slice(m.index + m[0].length)
    const body: string[] = []
    for (i++; i < lines.length && lines[i]!.trim() !== m[2]; i++) body.push(lines[i]!)
    const last = segments(line.slice(0, m.index)).pop() ?? ''
    const message = !!m[1] && !tail.trim() && /^\s*git\s+(commit|tag|notes)\b/.test(last) && /\$\(\s*cat\s*$/.test(last) && (last.match(/\$\(|`/g) ?? []).length === 1
      && /^\s*\)["']?\s*(?:$|;|&&|\|\|)/.test(lines[i + 1] ?? '')
    bodies.push({ body: body.join('\n'), message })
  }
  return { flat: flat.join('\n'), bodies }
}

const TEST_RUNNER = /^(vitest|jest|playwright|pytest|mocha)$/
const TEST_NAME = /^(-t|-g|-k|--testNamePattern|--grep)$/
const TEST_NAME_EQ = /^(-t|-g|-k|--testNamePattern|--grep)=/
/** 받은 글 · 인자를 돌리거나 보내지 않는 프로그램: 찾는 글(grep)과 포트 · 프로세스 보기(lsof -i :5174 · ps)는 주소로 보지 않는다 */
const SEARCH = /^(grep|egrep|fgrep|rg|ag|lsof|ps|pgrep)$/
/** 커밋 글 치환: 따옴표로 싼 구분자, 본문 뒤가 바로 ) (본문은 flat 에서 빠져 있다) */
const MESSAGE_SUBST = /\$\(\s*cat\s*<<-?[ \t]*(['"])[A-Za-z_]\w*\1[ \t]*\n?\s*\)/g
/** 값을 받는 앞말 옵션: 그 뒤 낱말은 명령이 아니다 (npx -p <꾸러미> · env -u <이름> · timeout -k <시간> · uv run --with <꾸러미>) */
const LAUNCH_VALUE = /^(-p|--package|-c|--call|-u|--unset|-k|--kill-after|-s|--signal|--with|--from|-C|--cwd|--dir|--prefix|--filter|-F|-w|--workspace|-n|-I|-P)$/
const SHELLS = /^(sh|bash|zsh|dash|ksh|fish)$/

/** client · inline · deep = 걸린 것. shellIn = 표준 입력으로 글을 받는 셸이 있다, fed = 그 셸이 받았을 수 있는 글(히어독 본문 · echo 의 인자), api = 낱말들(/api 길을 볼 것) */
interface Seen { client: boolean; inline: Set<Lang>; deep: boolean; shellIn: boolean; fed: string[]; api: string[] }
const newSeen = (): Seen => ({ client: false, inline: new Set(), deep: false, shellIn: false, fed: [], api: [] })
/**
 * 조각마다: 주소를 볼 글(scan)과 낱말(seen.api)을 모으고, 명령 자리의 프로그램(실행기 · curl 류 · 표준 입력을 받는 셸)을 본다.
 * 감싼 명령(sh -c · eval · xargs · $( … ))은 안으로 들어간다. 주소 · /api 길로 보지 않는 글은 셋뿐이다 (12/1 재검토로 좁힘):
 * - 찾는 글 · 포트 보기: 조각의 프로그램이 SEARCH 일 때 그 조각
 * - 커밋 글: 앞말 · 대입 없이 git commit · tag · notes 로 시작하고 커밋 글 치환(MESSAGE_SUBST) 말고는 치환이 없는 조각
 * - 시험 이름: 시험 실행기가 명령 자리에 있을 때 -t · -g · -k · --grep · --testNamePattern 의 값 낱말만 (앞의 환경 변수 대입 · 다른 인자는 그대로 본다)
 * 앞의 둘도 돌려보내는 곳(> · <)은 본다
 */
function read(text: string, seen: Seen, scan: string[], depth: number): void {
  const { flat, bodies } = depth === 0 ? heredocs(text) : { flat: text, bodies: [] }
  for (const b of bodies) if (!b.message) { scan.push(b.body); seen.fed.push(b.body) }
  for (const seg of segments(flat)) {
    const redir = redirects(seg)
    const all = words(redir.rest)
    const raw = all.map(unmask)
    // 꾸러미 도구는 떼지 않는다(명세 57 전과 같이): 아래 명령 자리 읽기가 npx · pnpm exec · uv run 을 따로 본다 (셋째 검토: npx grep … localhost:5174)
    const w = leading(all, false).rest.map(unmask)
    const first = (w[0] ?? '').split('/').pop()!
    let tester = false
    // 명령 자리: 조각의 첫 낱말과, 앞말(npx · pnpm exec · uv run …)과 그 옵션 · 옵션 값만 앞에 둔 낱말. 스크립트 · 다른 프로그램의 인자는 아니다
    for (let i = 0; i < w.length; i++) {
      const name = w[i]!.split('/').pop()!
      const r = runnerOf(w[i]!)
      if (r && !PACKAGE_WORD.test(w[i - 1] ?? '') && inlineAt(w, i, r)) seen.inline.add(r.lang)
      if (CLIENTS.has(name.toLowerCase())) seen.client = true
      // 시험 실행기가 앞말의 옵션 값(npx -p vitest node x.mjs -t <주소>)이면 시험 실행기가 아니다. 뒤에 실행기 · curl 류 · 셸이 명령 자리에 서도 아니다
      if (TEST_RUNNER.test(name)) tester = !LAUNCH_VALUE.test(w[i - 1] ?? '')
      else if (r || CLIENTS.has(name.toLowerCase()) || SHELLS.test(name)) tester = false
      // 스크립트 없이, -c 없이 부른 셸은 표준 입력의 글을 돌린다 (echo … | sh · bash <<EOF)
      if (SHELLS.test(name) && !w.slice(i + 1).some((a) => /^-[A-Za-z]*c/.test(a) || !a.startsWith('-'))) seen.shellIn = true
      if (r || !(LAUNCH.test(name) || w[i]!.startsWith('-') || (w[i - 1] ?? '').startsWith('-') || /^[A-Za-z_]\w*=/.test(w[i]!))) break
    }
    if (/^(echo|printf|print)$/.test(first)) seen.fed.push(w.slice(1).join(' '))
    // 주소로 보지 않는 조각도 돌려보내는 곳은 본다 (git notes show > /dev/tcp/127.0.0.1/5174 · grep x f > /dev/tcp/…)
    const skip = () => { scan.push([...redir.out, ...redir.in].map(unmask).join(' ')) }
    if (SEARCH.test(first)) { skip(); continue }
    if ((raw[0] ?? '').split('/').pop() === 'git' && /^(commit|tag|notes)$/.test(raw[1] ?? '') && !/\$\(|`/.test(seg.replace(MESSAGE_SUBST, ' '))) { skip(); continue }
    if (tester) {
      const kept = raw.filter((x, i) => !TEST_NAME.test(raw[i - 1] ?? '') && !TEST_NAME_EQ.test(x))
      scan.push(kept.join(' '))
      seen.api.push(...kept)
    } else {
      scan.push(seg, raw.join(' '))
      seen.api.push(...raw)
    }
  }
  const inner = wrappedTexts(flat)
  if (inner.length && depth >= 4) { seen.deep = true; return }
  for (const t of inner) read(t, seen, scan, depth + 1)
}
/** 줄 전체를 읽는다. 표준 입력으로 글을 받는 셸이 있으면 그 글(히어독 본문 · echo 의 인자)도 셸 글로 한 번 읽어 명령 자리의 프로그램을 본다 */
function readAll(cmd: string, scan: string[]): Seen {
  const seen = newSeen()
  read(cmd, seen, scan, 0)
  if (seen.shellIn) for (const t of seen.fed.splice(0)) read(t, seen, [], 1)
  return seen
}

const printable = (s: string) => s.length >= 4 && /^[\x20-\x7e\n\t]+$/.test(s)
/** base64 · 16진수로 적은 낱말을 푼 글 (읽히는 글자만 남는 것만). 낱말이 터무니없이 많으면 앞의 것만 본다 */
function decoded(text: string): string {
  const out: string[] = []
  const b64 = (text.match(/[A-Za-z0-9+/_-]{8,}={0,2}/g) ?? []).flatMap((t) => (t.includes('/') ? [t, ...t.split('/')] : [t])).filter((t) => t.length >= 8 && t.length <= 8192)
  for (const t of b64.slice(0, 200)) {
    try { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')); if (printable(s)) out.push(s) } catch { /* base64 가 아님 */ }
  }
  for (const t of (text.match(/(?:[0-9a-fA-F]{2}){7,}/g) ?? []).slice(0, 200)) {
    const s = t.slice(0, 8192).replace(/../g, (h) => String.fromCharCode(parseInt(h, 16)))
    if (printable(s)) out.push(s)
  }
  return out.join('\n')
}
const code = (n: number) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ')
/** 판정이 보는 글들: 고친 글(전각 → 아스키, 소문자), 이스케이프를 푼 글, 따옴표 잇기 · 끊기를 없앤 글, base64 · 16진수 낱말을 푼 글 */
function variants(text: string): string[] {
  const norm = text.normalize('NFKC').replace(/[。｡]/g, '.')
  const plain = norm.toLowerCase()
  const unescaped = plain
    .replace(/%([0-9a-f]{2})/g, (_, h: string) => code(parseInt(h, 16)))
    .replace(/\\x([0-9a-f]{2})|\\u\{([0-9a-f]{1,6})\}|\\u([0-9a-f]{4})/g, (_, a?: string, b?: string, c?: string) => code(parseInt(a ?? b ?? c ?? '', 16)))
    .replace(/\\([0-3][0-7]{2})/g, (_, o: string) => code(parseInt(o, 8)))
  const squeezed = unescaped.replace(/(['"`])\s*(?:[+.]\s*)?(['"`])/g, '').replace(/['"`\\]/g, '')
  return [plain, unescaped, squeezed, decoded(norm).toLowerCase()]
}
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 명령 글이 이 앱 서버를 부를 수 있어 보이면 그 까닭. 읽기 · 고치기뿐인 줄(grep '/api/' …)인지는 부르는 쪽이 먼저 가른다 */
export function appCall(cmd: string, o: AppCallOpts): AppCall | undefined {
  if (cmd.length > APP_CALL_MAX) return 'long'
  const scan: string[] = []
  const seen = readAll(cmd, scan)
  const texts = variants(scan.join('\n'))
  const names = (o.names ?? []).filter(Boolean).map((n) => escaped(n.toLowerCase()))
  // 맨 앱 포트 숫자와 이 컴퓨터의 이름
  const own = o.ports.length || names.length ? new RegExp([...(o.ports.length ? [String.raw`(?<![\w.])0*(?:${o.ports.join('|')})(?![\w.])`] : []), ...names.map((n) => `(?<![a-z0-9.-])${n}(?![a-z0-9-])`)].join('|')) : undefined
  // 앱 포트가 아닌 포트의 맨 루프백 주소를 뺀다. 그 길 · 물음 부분에 (같은 식으로 뺀 뒤에도) 주소 · 앱 포트가 남으면 빼지 않는다
  const strip = (text: string, depth: number): string => text.replace(new RegExp(LITERAL.source, 'g'), (m, p: string, rest: string) => {
    if (Number(p) === 0 || o.ports.includes(Number(p))) return m
    const inner = rest && depth < 3 ? strip(rest, depth + 1) : rest
    return inner && (HOST.test(inner) || own?.test(inner)) ? m : ' '
  })
  for (const text of texts) {
    const t = strip(text, 0)
    // 탭 · 줄바꿈을 지운 글로도 본다: 주소를 읽는 쪽(URL)이 주소 안의 탭 · 줄바꿈을 지운다 (local<탭>host)
    const flat = t.replace(/[\t\r\n]+/g, '')
    if (HOST.test(t) || HOST.test(flat) || own?.test(t) || own?.test(flat)) return 'address'
  }
  if (seen.api.some((w) => API_WORD.test(w.toLowerCase()))) return 'api'
  if (seen.client || ZSH_NET.test(heredocs(cmd).flat)) return 'client'
  // 한 줄 코드: 그 언어의 네트워크 · 프로그램 호출 낱말이 보일 때만. 너무 깊이 감싼 줄은 무엇을 돌리는지 몰라 묻는다
  if (seen.deep || appCallWord(cmd, seen.inline)) return 'code'
  return undefined
}
const PERL_SUBST = /\b(?:s|tr|y)([/|#!,])(?:\\.|(?!\1)[^\n])*\1(?:\\.|(?!\1)[^\n])*\1([a-z]*)/g
/** 한 줄 코드에서 걸린 낱말 (없으면 undefined). langs 를 주지 않으면 줄을 읽어 한 줄 코드를 받는 실행기를 찾는다 (걸리는 낱말을 세는 데도 쓴다) */
export function appCallWord(cmd: string, langs?: Set<Lang>): string | undefined {
  const found = langs ?? readAll(cmd, []).inline
  if (!found.size) return undefined
  const texts = variants(cmd)
  for (const lang of found) {
    for (const t of texts) {
      // perl 의 바꿔 쓰기 · 글자 바꾸기(s/…/…/ · tr/…/…/) 안의 글은 낱말로 보지 않는다 (바꿀 글을 코드로 돌리는 e 가 붙은 것은 본다). 긴 글은 그대로 본다
      const text = lang === 'perl' && t.length <= 20_000 ? t.replace(PERL_SUBST, (m, _d: string, flags: string) => (flags.includes('e') ? m : ' ')) : t
      const m = NET[lang].exec(text)
      if (m) return lang === 'osa' ? 'osascript' : m[0].trim().slice(0, 24)
    }
  }
  return undefined
}
