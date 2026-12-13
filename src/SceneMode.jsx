import React from 'react'
import { PanelsTopLeft, ChevronDown } from 'lucide-react'
import { sceneModes } from './playbook'
export function SceneMode({ value, onChange }) {
  return (
    <label className="scene-select" title="工作台会按此场景优先编排候选画面">
      <PanelsTopLeft size={15} />
      <select aria-label="演示场景" value={value} onChange={(e) => onChange(e.target.value)}>
        {Object.entries(sceneModes).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
      <ChevronDown size={13} />
    </label>
  )
}
