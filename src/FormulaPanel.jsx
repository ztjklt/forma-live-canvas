import React, { useLayoutEffect, useRef } from 'react'
import { renderEquation } from './engine/mathDisplay.js'

function wrapTerms(el, maxHeight) {
  const math = el.querySelector('math')
  const row = math?.querySelector('semantics > mrow')
  if (!row) return false
  const terms = []
  for (const token of Array.from(row.children)) {
    if (!terms.length || (token.localName === 'mo' && /^[×+−]$/u.test(token.textContent)))
      terms.push(math.cloneNode(false))
    terms.at(-1).append(token)
  }
  if (terms.length < 2) return false
  el.replaceChildren(...terms)
  el.classList.add('is-wrapped')
  el.style.fontSize = '26px'
  return el.offsetHeight <= maxHeight && el.scrollWidth <= el.clientWidth
}

// Measure in world units before the camera scales the layer. Native MathML
// works offline, including in the separate audience window and PNG clone.
function Equation({ latex, active, label, width, height, central }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const el = ref.current
    const plain = () => {
      el.replaceChildren(label)
      el.style.fontSize = '26px'
      el.classList.remove('is-wrapped')
      el.classList.add('is-plain')
    }
    el.classList.remove('is-plain', 'is-wrapped')
    if (!window.MathMLElement || !renderEquation(latex, el)) return plain()
    // Only highlight a complete symbol to the right of the equality.
    const eq = el.querySelector('mo')
    if (active && eq?.textContent === '=') {
      for (const symbol of el.querySelectorAll('mi,mtext,mrow,msub')) {
        if (
          symbol.textContent !== active ||
          !(eq.compareDocumentPosition(symbol) & Node.DOCUMENT_POSITION_FOLLOWING)
        )
          continue
        if (symbol.matches('mi[mathvariant="normal"]') && symbol.parentElement.childElementCount > 1) continue
        symbol.classList.add('is-current')
      }
    }
    const fit = () => {
      const size = central ? 60 : 47
      el.style.fontSize = size + 'px'
      if (!el.offsetWidth) return false
      const scale = Math.min(1, (width - 58) / el.offsetWidth, (height - 6) / el.offsetHeight)
      if (scale * size >= 24) el.style.fontSize = Math.floor(size * scale) + 'px'
      else if (!wrapTerms(el, height)) plain()
      return true
    }
    // A collapsed point may become visible again after a pan or zoom.
    if (fit()) return
    const observer = new ResizeObserver(() => {
      if (fit()) observer.disconnect()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [latex, active, label, width, height, central])
  return (
    <span className="field-equation" aria-hidden="true">
      <span ref={ref} />
    </span>
  )
}

export function FormulaPanel({ node }) {
  const { latex, active, central, result } = node.formula
  return (
    <>
      <small className="field-formula-label">
        {central ? '核心公式' : '公式'}
        {node.formula.verification === 'speaker'
          ? ' · 讲者确认'
          : node.formula.verification === 'independent'
            ? ' · 已复核'
            : ''}
      </small>
      <Equation
        {...{ latex, active, central }}
        label={node.label}
        width={node.w}
        height={node.equationHeight}
      />
      {node.bindings && <span className="field-bindings">{node.bindings}</span>}
      {result != null && (
        <span className="field-result">
          按公式计算{' '}
          <b>
            {result}
            {node.formula.unit}
          </b>
        </span>
      )}
    </>
  )
}
