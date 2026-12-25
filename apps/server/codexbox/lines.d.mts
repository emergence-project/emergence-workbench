import type { Readable } from 'node:stream'
export declare function eachLine(from: Readable, onLine: (line: string) => void): void
