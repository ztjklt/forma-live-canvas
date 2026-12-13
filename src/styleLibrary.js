import { validateStyle, styleId, systemFor, systems } from './visualSystem.js'
const key = 'zhiyu.visual-library.v1'
export function savedStyles() {
  try {
    const list = JSON.parse(localStorage.getItem(key))
    return Array.isArray(list)
      ? list.slice(0, 40).flatMap((v) => {
          try {
            return [validateStyle(v)]
          } catch {
            return []
          }
        })
      : []
  } catch {
    return []
  }
}
export function saveStyles(list) {
  if (list.length > 40) throw Error('已保存 40 套，请先导出并移除不需要的风格。')
  try {
    localStorage.setItem(key, JSON.stringify(list.map(validateStyle)))
  } catch {
    throw Error('本机无法保存，请先下载 JSON 文件。')
  }
}
export function styleName(id, list = savedStyles()) {
  return systems[id]?.name || list.find((v) => styleId(v) === id)?.name || systemFor(id)?.name || '自定义'
}
