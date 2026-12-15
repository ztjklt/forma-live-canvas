import katex from 'katex'
import { isFormulaTree } from '../../server/mapProtocol.js'

// Keep the writer, OCR responses and the speaker's literal TeX out of the
// audience renderer. Only the bounded grammar printed by formulaSyntax enters.
const unsupported = /\\(?!%|(?:text|mathrm|frac|times|pi|left|right|sum|cdot|sqrt|div|limits)(?![A-Za-z]))/u
export function renderEquation(latex, el) {
  if (typeof latex !== 'string' || !latex || latex.length > 1024 || unsupported.test(latex)) return false
  try {
    katex.render(latex, el, {
      output: 'mathml',
      displayMode: true,
      throwOnError: true,
      trust: false,
      strict: 'error',
      maxExpand: 128,
      maxSize: 8,
    })
    el.querySelector('annotation')?.remove()
    return true
  } catch {
    return false
  }
}

// Share just the presentation tree. No HTML, annotations, arbitrary
// attributes or extra client-side bundle. Plain text is the fallback.
export function formulaTree(latex) {
  if (typeof document === 'undefined') return
  const box = document.createElement('div')
  if (!renderEquation(latex, box)) return
  const root = box.querySelector('math semantics')?.firstElementChild
  if (!root) return
  const encode = (node) =>
    node.childElementCount
      ? [node.localName, ...Array.from(node.children, encode)]
      : [node.localName, node.textContent]
  const value = encode(root)
  if (isFormulaTree(value)) return value
}
