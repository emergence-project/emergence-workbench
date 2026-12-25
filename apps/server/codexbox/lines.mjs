/** 바이트를 「\n」으로만 나눠 읽는다 (이음쇠와 앱의 AcpConnection이 함께 쓴다). node:readline은 글 안의 U+2028 · U+2029에서도 나눠 메시지를 쪼갠다. 글자가 조각 사이에 걸려도 줄이 다 온 뒤에 읽는다. 빈 줄은 뺀다 @param {import('node:stream').Readable} from @param {(line: string) => void} onLine */
export function eachLine(from, onLine) {
  /** @type {Buffer[]} */
  let held = []
  const give = (/** @type {Buffer} */ last) => { const line = Buffer.concat([...held, last]).toString('utf8'); held = []; if (line.trim()) onLine(line) }
  from.on('data', (/** @type {Buffer} */ chunk) => {
    let at = 0
    for (let end = chunk.indexOf(10); end >= 0; end = chunk.indexOf(10, at)) { give(chunk.subarray(at, end)); at = end + 1 }
    if (at < chunk.length) held.push(chunk.subarray(at))
  }).on('end', () => give(Buffer.alloc(0))) // 「\n」 없이 끝난 마지막 줄도 준다
}
