import type { CalendarSyncState } from '@rw/core/contract/google'
import { isFeedId, isRecord, normalizeFeedUrl, type CalendarFeeds, type SharedCalendar, type SharedCalendars } from './calendarFeeds.js'
import type { DriveFile, Google } from './google.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/**
 * 달력 주소를 내 컴퓨터끼리 맞춘다 (2027-01-01 사용자 결정: 주소를 한 번만 넣으면 구글에 연결한 내 컴퓨터 모두에서 보이게).
 * - 구글 드라이브의 앱 전용 공간(appDataFolder)에 달력마다 파일 하나 `calendar-<id>.json`. 이 앱만 보고, 드라이브 화면에는 보이지 않는다.
 *   앱이 따로 암호화하지 않고 구글의 암호화에 맡긴다. 설정 파일(research-workspace.json)에 섞지 않는다: 그 내용은 화면으로 가고, 옛 앱이 통째로 덮어쓴다.
 * - 제거하면 주소가 없는 표시 파일을 먼저 만들고 주소가 든 파일을 지운다. 고쳐 쓰면 드라이브의 옛 판에 주소가 남는다.
 *   제거한 달력이면 읽지 못하는 파일도 지운다: 주소가 들었을 수 있다. 번호는 다시 쓰지 않으므로 살아 있는 달력을 지우지 않는다.
 * - 합치는 규칙은 calendarFeeds.ts의 merge에 있다. 구글에 연결하지 않았으면 아무 일도 하지 않는다.
 */
const PREFIX = 'calendar-'
const NAME = /^calendar-([0-9a-f]{8})\.json$/

type Parsed = SharedCalendar | 'removed' | 'unknown'

/** 드라이브의 파일 하나를 읽는다. 모양이 다르면(새 버전의 앱이 쓴 것 등) unknown */
export function parseShared(id: string, text: string): Parsed {
  try {
    const v: unknown = JSON.parse(text)
    if (!isRecord(v) || v.version !== 1) return 'unknown'
    if (v.removed === true) return 'removed'
    const time = (x: unknown) => new Date(String(x)).toISOString()
    return { id, label: String(v.label ?? ''), url: normalizeFeedUrl(String(v.url)), added: time(v.added), at: time(v.at) }
  } catch { return 'unknown' }
}

export class CalendarSync {
  private running: Promise<void> | null = null
  private again = false
  private at: string | null = null
  private error: string | null = null
  /** 바뀌지 않은 파일은 다시 받지 않는다 (파일 번호 → 고친 때와 읽은 것) */
  private seen = new Map<string, { modified: string; parsed: Parsed }>()

  constructor(private readonly google: Google, private readonly feeds: CalendarFeeds) {}

  get on(): boolean { return this.google.status().connected }

  view(): CalendarSyncState {
    const s = this.google.status()
    return { connected: s.connected, ...(s.expired && { expired: true as const }), running: !!this.running, at: s.connected ? this.at : null, error: s.connected ? this.error : null }
  }

  /** 한 번 맞춘다. 도는 중에 부르면 끝난 뒤 한 번 더 돈다 (그 사이 바뀐 것을 빠뜨리지 않게). 오류는 던지지 않고 view에 남긴다 */
  run(): Promise<void> {
    if (this.running) { this.again = true; return this.running }
    this.running = (async () => {
      do { this.again = false; await this.once() } while (this.again)
    })().finally(() => { this.running = null })
    return this.running
  }

  private async once(): Promise<void> {
    const s = this.google.status()
    if (!s.connected || s.expired) return
    try {
      await this.pass()
      this.at = new Date().toISOString()
      this.error = null
    } catch (e) {
      this.error = e instanceof WorkbenchError ? e.message : t('구글에 닿지 않습니다.', 'Could not reach Google.')
    }
  }

  private async pass(): Promise<void> {
    const files = (await this.google.appFiles(PREFIX)).flatMap((f) => { const id = NAME.exec(f.name)?.[1]; return isFeedId(id) ? [{ ...f, id, file: f.id }] : [] })
    const read = await Promise.all(files.map(async (f) => ({ ...f, parsed: await this.parsed(f.file, f.id, f) })))
    this.seen = new Map([...this.seen].filter(([file]) => files.some((f) => f.file === file)))
    // 같은 달력의 파일이 둘이면(만들었는데 답을 못 받은 경우) 늦게 고친 것을 쓴다
    const live = new Map<string, SharedCalendar & { file: string }>()
    for (const { parsed, file, id } of read) if (typeof parsed === 'object' && parsed.at > (live.get(id)?.at ?? '')) live.set(id, { ...parsed, file })
    const ids = (kind: 'removed' | 'unknown') => read.filter((f) => f.parsed === kind).map((f) => f.id)
    const remote: SharedCalendars = { live: [...live.values()].map(({ file: _f, ...c }) => c), removed: ids('removed'), unknown: ids('unknown') }
    const { put, removed } = await this.feeds.merge(remote)
    for (const { id, ...c } of put) {
      const body = JSON.stringify({ version: 1, ...c })
      const old = live.get(id)
      if (old) await this.google.updateAppFile(old.file, body)
      else await this.google.createAppFile(`${PREFIX}${id}.json`, body)
    }
    for (const id of removed) {
      if (!remote.removed.includes(id)) await this.google.createAppFile(`${PREFIX}${id}.json`, JSON.stringify({ version: 1, removed: true }))
      for (const f of read) if (f.id === id && f.parsed !== 'removed') await this.google.deleteAppFile(f.file)
    }
  }

  private async parsed(file: string, id: string, f: DriveFile): Promise<Parsed> {
    const hit = this.seen.get(file)
    if (hit && f.modifiedTime && hit.modified === f.modifiedTime) return hit.parsed
    const parsed = parseShared(id, await this.google.readAppFile(file))
    this.seen.set(file, { modified: f.modifiedTime ?? '', parsed })
    return parsed
  }
}
