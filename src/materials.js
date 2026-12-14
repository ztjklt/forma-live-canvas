import { useEffect, useState } from 'react'
import { tagsFor } from './editorial.js'
import { assetMetadata } from './assetMemory.js'

// Personal material stays in a separate store and is never matched in a new session without selection.
function storeAsset(action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('forma-artwork', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('art', { keyPath: 'id' })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('art', action ? 'readwrite' : 'readonly')
      const store = tx.objectStore('art')
      const request = action ? action(store) : store.getAll()
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
      db.close()
    }
  })
}

export function useMaterials() {
  const [items, set] = useState([])
  const [warning, warn] = useState('')
  useEffect(() => {
    let active = true
    storeAsset()
      .then((list) => {
        if (active) set(list)
      })
      .catch(() => {
        if (active) warn('无法打开本机收藏，内置图片仍可用。')
      })
    return () => {
      active = false
    }
  }, [])
  async function save({ src, caption, keywords, ...metadata }) {
    const prior = items.find((a) => a.src === src)
    const tags = tagsFor(keywords)
    if (!prior && items.length >= 16) return warn('本机收藏最多 16 张，请先移除不用的素材。')
    if (!caption.trim() || !tags.length) return warn('请先填写图片说明和关键词。')
    try {
      const asset = {
        src,
        caption: caption.trim(),
        tags,
        ...assetMetadata(metadata),
        id: prior?.id || crypto.randomUUID(),
      }
      await storeAsset((store) => store.put(asset))
      set((old) => [asset, ...old.filter((a) => a.id !== asset.id)])
      warn('')
    } catch {
      warn('本机收藏写入失败，请检查本机的可用空间。')
    }
  }
  async function remove(id) {
    try {
      await storeAsset((store) => store.delete(id))
      set((old) => old.filter((a) => a.id !== id))
      warn('')
    } catch {
      warn('未能移除这张收藏。')
    }
  }
  return { items, save, remove, warning }
}
