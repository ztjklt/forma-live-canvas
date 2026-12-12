// Entries are stored separately. One large cover should not prevent opening another session.
let db
function open() {
  return (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('forma-interviews', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('sessions', { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  }))
}
async function transaction(mode, fn) {
  const data = await open()
  return new Promise((resolve, reject) => {
    const tx = data.transaction('sessions', mode)
    const query = fn(tx.objectStore('sessions'))
    tx.oncomplete = () => resolve(query.result)
    tx.onabort = () => reject(tx.error)
  })
}
export const saveSession = (entry) =>
  transaction('readwrite', (s) => s.put({ ...entry, updated: Date.now() }))
export const removeSession = (id) => transaction('readwrite', (s) => s.delete(id))
export const listSessions = async () =>
  (await transaction('readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated)
export const fileName = (name) => name.replace(/[\\/:*?"<>|]/g, '-')
export function downloadFile(name, blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName(name)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 8000)
}
