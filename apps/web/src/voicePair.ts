// A CryptoKey is cloned into this origin's IndexedDB. Only its public half leaves the browser.
export const makePair = () => crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'],
)

async function browserPair(): Promise<CryptoKeyPair> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('wb-voice-pair', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('keys')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => resolve(open.result)
  })
  try {
    // Serialize first use across tabs. Do not approve a key until its transaction commits.
    const candidate = await makePair()
    return await new Promise<CryptoKeyPair>((resolve, reject) => {
      const tx = db.transaction('keys', 'readwrite')
      const store = tx.objectStore('keys')
      const read = store.get('browser')
      let pair: CryptoKeyPair
      read.onsuccess = () => {
        pair = read.result ?? candidate
        if (!read.result) store.add(pair, 'browser')
      }
      tx.oncomplete = () => resolve(pair)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

const encode = (value: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(value)))

export async function voiceCommand(frame: { challenge?: string; paired?: boolean }, key = browserPair) {
  // Old helpers require their native confirmation for every plain start.
  if (frame.challenge === undefined && frame.paired === undefined) return 'start'
  if (typeof frame.challenge !== 'string' || !/^[a-f0-9]{64}$/.test(frame.challenge)
    || typeof frame.paired !== 'boolean') throw new Error('Invalid dictation challenge')
  const action = frame.paired ? 'start' : 'pair'
  const pair = await key()
  const data = new TextEncoder().encode('workbench-dictation-v1/' + action + '/' + frame.challenge)
  const proof = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, data)
  const publicKey = await crypto.subtle.exportKey('raw', pair.publicKey)
  return JSON.stringify({ action, publicKey: encode(publicKey), proof: encode(proof) })
}
