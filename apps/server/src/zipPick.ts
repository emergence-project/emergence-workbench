/**
 * 멀리 있는 zip에서 파일 하나만 꺼낸다 (12/28 피드백: CI 그림 묶음 180MB를 통째로 받다 시간 한도에 걸렸다).
 * zip은 끝에 목차가 있어, 끝 · 목차 · 그 파일의 자리만 읽으면 된다.
 */
import { inflateRawSync } from 'node:zlib'
import { crc32 } from './zip.js'

/** start부터 end 앞까지의 바이트 */
export type ReadRange = (start: number, end: number) => Promise<Buffer>

/** 이 방식으로 읽을 수 없다 (조각을 주지 않는 서버 · 모르는 꼴). 통째로 받으면 될 수 있다 */
export class NotPickable extends Error {}

/** 끝 기록(22바이트)과 목차가 보통 한 번에 들어오는 크기: 파일 하나에 목차 100바이트 남짓 */
const TAIL = 256 * 1024
/** 꺼낼 파일 하나의 한도 */
const MAX_FILE = 64 * 1024 * 1024
/** 로컬 머리말의 덧붙임 칸 길이는 목차와 다를 수 있다. 가장 긴 값만큼 더 읽어 두 번 묻지 않는다 */
const EXTRA = 0xffff

/** size바이트 zip에서 name을 꺼낸다. 그 이름이 없으면 undefined, 읽을 수 없는 꼴이면 NotPickable, read의 오류는 그대로 */
export async function pickFromZip(read: ReadRange, size: number, name: string): Promise<Buffer | undefined> {
  const part = async (start: number, end: number) => {
    const b = await read(start, end)
    if (b.length !== end - start) throw new NotPickable(`asked for ${end - start} bytes, got ${b.length}`)
    return b
  }
  const from = Math.max(0, size - TAIL)
  const tail = await part(from, size)
  let e = tail.length - 22
  // 주석 안의 같은 글자에 속지 않게, 주석 길이가 끝과 맞는 것만
  while (e >= 0 && !(tail.readUInt32LE(e) === 0x06054b50 && e + 22 + tail.readUInt16LE(e + 20) === tail.length)) e--
  if (e < 0) throw new NotPickable('no end record')
  const dirSize = tail.readUInt32LE(e + 12), dirAt = tail.readUInt32LE(e + 16)
  // zip64(0xffffffff)도 여기서 걸린다
  if (dirAt + dirSize > from + e) throw new NotPickable('unknown directory place')
  const dir = dirAt >= from ? tail.subarray(dirAt - from, dirAt - from + dirSize) : await part(dirAt, dirAt + dirSize)

  for (let p = 0; p < dir.length;) {
    if (p + 46 > dir.length || dir.readUInt32LE(p) !== 0x02014b50) throw new NotPickable('broken directory')
    const nameLen = dir.readUInt16LE(p + 28)
    const next = p + 46 + nameLen + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32)
    if (dir.toString('utf8', p + 46, p + 46 + nameLen) !== name) { p = next; continue }

    const method = dir.readUInt16LE(p + 10), crc = dir.readUInt32LE(p + 16), packed = dir.readUInt32LE(p + 20), full = dir.readUInt32LE(p + 24), at = dir.readUInt32LE(p + 42)
    if ((dir.readUInt16LE(p + 8) & 1) || (method !== 0 && method !== 8) || full > MAX_FILE || at + 30 + nameLen + packed > dirAt) throw new NotPickable('unknown entry form')
    const b = await part(at, Math.min(dirAt, at + 30 + nameLen + EXTRA + packed))
    if (b.readUInt32LE(0) !== 0x04034b50) throw new NotPickable('no local header')
    const start = 30 + b.readUInt16LE(26) + b.readUInt16LE(28)
    const raw = b.subarray(start, start + packed)
    let data: Buffer
    try { data = method === 8 ? inflateRawSync(raw, { maxOutputLength: MAX_FILE }) : Buffer.from(raw) } catch { throw new NotPickable('cannot inflate') }
    if (data.length !== full || crc32(data) !== crc) throw new NotPickable('content does not match its checksum')
    return data
  }
  return undefined
}
