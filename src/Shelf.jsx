import React, { useState } from 'react'
import { Check } from 'lucide-react'
import { houseArt } from './editorial.js'
import { Artwork, isGif } from './Media.jsx'

export function Shelf({ visuals, choice, select, library = [], disabled }) {
  const [search, filter] = useState('')
  const query = search.trim().toLowerCase()
  const items = [...library, ...houseArt].filter(
    (a) => !query || [a.caption, ...a.tags].some((tag) => tag.toLowerCase().includes(query)),
  )
  return (
    <div className="local-shelf">
      <div className="shelf-tools">
        <strong>
          本地素材<small>{library.length + houseArt.length}</small>
        </strong>
        <input
          type="search"
          placeholder="按主题查找"
          aria-label="搜索本地素材"
          value={search}
          onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
      </div>
      <div className="shelf-grid">
        {items.map((a, i) => (
          <button
            key={i}
            type="button"
            disabled={disabled}
            aria-pressed={a.src === choice}
            title={a.tags.join(' · ')}
            onClick={() => select({ src: a.src, caption: a.caption })}
          >
            <Artwork visuals={visuals} alt="" src={a.src} />
            {isGif(a.src) && <small>GIF</small>}
            <span>{a.caption}</span>
            {a.src === choice && <Check size={15} />}
          </button>
        ))}
        {!items.length && <p>没有匹配的图片，试试「河岸」或「骑行」。</p>}
      </div>
    </div>
  )
}
