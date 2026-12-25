import React from 'react'
import { mergeHints, parseTermFile, presetCatalog, presetTerms } from './termPresets.js'

const presets = presetCatalog()

// One-click domain term sheets plus optional CSV/TXT import. Only standard
// spellings are added; "标准名=误听" entries stay explicit and editable.
export function TermTools({ value = '', onChange }) {
  const file = React.useRef(null)
  const pick = async (e) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    const parsed = parseTermFile(await chosen.text())
    if (parsed) onChange(mergeHints(value, parsed))
  }
  return (
    <span className="term-tools">
      <select
        aria-label="场景词表"
        value=""
        onChange={(e) => {
          if (e.target.value) onChange(mergeHints(value, presetTerms(e.target.value)))
        }}
      >
        <option value="">场景词表</option>
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => file.current?.click()} title="导入 CSV / TXT 词表">
        导入
      </button>
      <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={pick} hidden />
    </span>
  )
}
