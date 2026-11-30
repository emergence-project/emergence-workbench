// 환경 변수를 통째로 찍는 명령인지 (11/30 「API 키로 에이전트 돌리기」 0단계): chat-readonly.ts 의 touchesSecret 이 쓴다 (이 판정은 고위험 영역, 사용자가 합친다)
/**
 * 환경 변수를 통째로 찍는 명령 (11/30 「API 키로 에이전트 돌리기」 0단계): 에이전트가 물려받은 열쇠(ANTHROPIC_API_KEY 등)를 대화 기록에 적지 않게 한 번 묻는다.
 * 명령 자리(줄 처음, ; | & ( ` $( 뒤, 낱말 처음의 ! 뒤, $ · 글자 뒤가 아닌 { 뒤, then · do · else · if · while · until 뒤)에서, 앞의 변수 주기(FOO=1) · 돌려보내기 · sudo · command · exec · nohup · time · nice · caffeinate 를 지나
 * (그 옵션과 숫자 값: nice -n 5 · timeout 5) 오는 env(옵션 · 변수 주기만) · printenv(맨 것, 또는 열쇠 꼴 이름) · export -p · 맨 export · 맨 set · 맨 declare / declare -p · -x(이름 없이) · /proc/…/environ.
 * env FOO=1 cmd 처럼 다른 명령을 돌리는 꼴, set -e, export FOO=bar, printenv HOME 은 아니다.
 * 한 겹일 뿐이다: python · node · xargs · bash -c · ps eww 도 환경을 읽을 수 있으므로 열쇠는 환경 변수로 넘기지 않는 것이 먼저다.
 * 옵션 한 낱말은 한 가지로만 읽히게 적었다 (-u 값 / 다른 옵션): 되짚기 폭발을 막는다 (11/30 검토, agentPolicy 가 동기로 부른다)
 */
const SP = '[ \\t]'
/** 낱말 한 조각: 구분 · 괄호 · 치환에서 멈춘다. 조각마다 256자까지만 본다 (한 자리에서 줄 끝까지 훑지 않게) */
const WORD = String.raw`[^\s;&|()\x60<>$]`
const END = String.raw`${SP}*(?=$|[;&|)}\x60\n<>]|\d+[<>])`
/** env 의 옵션 · 변수 주기 한 낱말: -u 값 / --unset=값 / 다른 옵션 / 이름=값 (서로 겹치지 않게) */
/** 변수 값: 낱말 조각 또는 $이름 · ${이름} (치환 $( 에서는 멈춘다). $이름 은 이름을 통째로 먹어 나누는 길이 하나뿐이다 (되짚기 폭발 막기) */
const VALUE = String.raw`(?:${WORD}|\$(?:\{\w+\}|\w+(?!\w))){0,256}`
const ENV_ARG = String.raw`(?:-u${SP}+${WORD}{1,256}|--unset=${WORD}{1,256}|-(?!u(?:${SP}|$))(?!-(?:version|help)\b)[-\w]*|[A-Za-z_]\w*=${VALUE})`
const ENV_DUMP = new RegExp([
  String.raw`(?:^|[;&|(\x60\n]|(?<![^\s;&|(])!|(?<![$\w])\{|\$\(|\b(?:then|do|else|elif|if|while|until)${SP})`,
  String.raw`${SP}*(?:[A-Za-z_]\w*=${VALUE}${SP}+){0,8}(?:\d*[<>]&?${WORD}{0,256}${SP}+){0,8}(?:(?:sudo|command|builtin|exec|nohup|time|nice|caffeinate|timeout|stdbuf)(?:${SP}+(?:-[-\w]*|\d[\w.]*)){0,8}${SP}+|env(?:${SP}+${ENV_ARG}){0,16}${SP}+){0,8}`,
  String.raw`(?:[\w.~+-]{0,256}\/){0,32}`,
  '(?:',
  String.raw`env(?:${SP}+${ENV_ARG}){0,16}${END}`,
  String.raw`|printenv(?:${SP}+-[-\w]*)*${END}`,
  String.raw`|printenv${SP}+(?:[-\w]+${SP}+){0,8}\w*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|PRIVATE_KEY|CREDENTIALS?|AUTH)\w*`,
  String.raw`|export${SP}+-[a-oq-zA-Z]*p`,
  `|export${END}`,
  `|set${END}`,
  `|declare${END}`,
  String.raw`|(?:declare|typeset)${SP}+-[a-oq-zA-Z]*p`,
  String.raw`|(?:declare|typeset)${SP}+-[a-wyzA-Z]*x[a-zA-Z]*${END}`,
  ')',
  String.raw`|\/proc\/[^\s/]+(?:\/task\/[^\s/]+)?\/environ`,
].join(''))

/** 따옴표로 감싼 한 낱말은 셸이 따옴표만 떼므로 그대로 둔다 ('env' · e""nv), 빈칸 · 기호가 든 글(찾는 글)은 지운다 */
const quotedWord = (body: string) => body === '' ? '' : /^[\w./-]+$/.test(body) ? body : "''"

/**
 * 따옴표 · 주석 · 히어독 본문을 지운 줄 (ENV_DUMP 용, 11/30 검토 반영): grep -E "env|printenv" 처럼 찾는 글과 커밋 메시지 본문의 낱말은 명령이 아니다.
 * - 큰따옴표 안의 $( ) · ` ` 는 셸이 돌리므로 그 안을 같은 규칙으로 다시 읽어 남긴다 (echo "$(env)", "$(grep -E "(env)" f)" 의 찾는 글은 지움)
 * - $'…' 안의 \' 는 닫지 않는다. 따옴표 밖 낱말 처음의 # 부터 줄 끝은 주석이다 (주석 속 따옴표가 뒤 줄을 가리지 않게)
 * - <<끝말 의 본문은 그 프로그램이 받는 글이라 지운다 (sh 로 돌리는 것은 다른 판정이 본다). <<< 와 $(( )) 안의 << 는 히어독이 아니고, 끝말을 못 찾으면 원문을 본다
 * - 줄 잇기(\ + 줄바꿈)는 지운다
 * - 치환이 20겹보다 깊으면 나머지는 원문 그대로 본다 (더 묻는 쪽)
 * - 역슬래시 뒤 글자는 낱말 글자면 그대로(\env = env), 기호면 x 로 (a\;env 의 ; 는 구분이 아니다)
 */
export function outsideQuotes(s: string): string {
  return scanShell(s, 0, false, 0)[0]
}
/** 치환이 이보다 깊으면 나머지를 원문 그대로 둔다 (더 묻는 쪽, 스택 넘침 막기) */
const SCAN_DEPTH = 20
function scanShell(s: string, from: number, inSub: boolean, level: number): [string, number] {
  if (level > SCAN_DEPTH) return [s.slice(from), s.length]
  let out = ''
  let i = from
  let depth = 0
  const heredocs: string[] = []
  while (i < s.length) {
    const ch = s[i]!
    if (inSub && ch === ')' && depth === 0) return [out, i + 1]
    if (ch === '\\') { const n = s[i + 1] ?? ''; out += n === '\n' ? '' : /\w/.test(n) ? n : 'x'; i += 2; continue }
    if (s.startsWith('$((', i)) {
      // 산술은 괄호 깊이로 닫는 자리를 찾는다 ($(( (1+(2)) )) 의 첫 )) 에서 끝내지 않게)
      let depth = 2
      let j = i + 3
      for (; j < s.length && depth > 0; j++) { if (s[j] === '(') depth++; else if (s[j] === ')') depth-- }
      out += s.slice(i, j).replace(/<</g, ' ')
      i = j
      continue
    }
    if (ch === '#' && (i === 0 || /[\s;&|(]/.test(s[i - 1]!))) { const j = s.indexOf('\n', i); i = j < 0 ? s.length : j; continue }
    if (s.startsWith("$'", i)) {
      let j = i + 2
      while (j < s.length && s[j] !== "'") j += s[j] === '\\' ? 2 : 1
      out += quotedWord(s.slice(i + 2, Math.min(j, s.length)))
      i = j + 1
      continue
    }
    if (ch === "'") { const j = s.indexOf("'", i + 1); out += j < 0 ? '' : quotedWord(s.slice(i + 1, j)); i = j < 0 ? s.length : j + 1; continue }
    if (ch === '"') {
      i++
      let word = ''
      let plain = true
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\') { word += s[i + 1] ?? ''; i += 2; continue }
        if (s.startsWith('$(', i)) { const [inner, j] = scanShell(s, i + 2, true, level + 1); out += ` ; ${inner} ; `; plain = false; i = j; continue }
        if (s[i] === '`') { const j = s.indexOf('`', i + 1); const end = j < 0 ? s.length : j; out += ` ; ${scanShell(s.slice(i + 1, end), 0, false, level + 1)[0]} ; `; plain = false; i = end + 1; continue }
        word += s[i]
        i++
      }
      if (plain) out += quotedWord(word)
      i++
      continue
    }
    if (s.startsWith('<<', i) && s[i + 2] !== '<' && s[i - 1] !== '<') {
      const m = /^<<-?\s*(['"]?)([\w.-]+)\1/.exec(s.slice(i))
      if (m) { heredocs.push(m[2]!); out += '<<x'; i += m[0].length; continue }
    }
    if (ch === '\n' && heredocs.length) {
      out += '\n'
      let j = i + 1
      for (const word of heredocs.splice(0)) {
        let found = false
        while (j < s.length) {
          const e = s.indexOf('\n', j)
          const line = s.slice(j, e < 0 ? s.length : e)
          j = e < 0 ? s.length : e + 1
          if (line.replace(/^\t+/, '') === word) { found = true; break }
        }
        // 끝말을 못 찾은 히어독은 지우지 않고 나머지를 원문으로 본다 (더 묻는 쪽)
        if (!found) return [out + s.slice(i + 1), s.length]
      }
      i = j
      continue
    }
    if (inSub && ch === '(') depth++
    else if (inSub && ch === ')') depth--
    out += ch
    i++
  }
  return [out, i]
}

/** 따옴표 · 주석 · 히어독 본문 밖에서 환경을 통째로 찍는 명령이 있는지 */
/** 이보다 긴 줄은 읽지 않고 찍는 것으로 본다 (더 묻는 쪽: 일부러 만든 긴 줄로 판정을 오래 붙잡지 못하게) */
const MAX_TEXT = 100_000
export const printsEnvironment = (text: string): boolean => text.length > MAX_TEXT || ENV_DUMP.test(outsideQuotes(text))
