import React from 'react'
import { ArrowUpRight, BookOpen, Landmark, X } from 'lucide-react'
import './reading.css'
const refIcon = (r, size = 24) => (r.icon === 'campus' ? <Landmark size={size} /> : <BookOpen size={size} />)
function citation(url, title) {
  return url?.startsWith('https://') ? (
    <a href={url} rel="noopener noreferrer" target="_blank">
      {title}
      <ArrowUpRight size={14} />
    </a>
  ) : (
    title
  )
}
export function ReferenceLine({ notes, highlight, compact }) {
  const item = notes.find((c) => c.id === highlight) || notes[0]
  if (compact) return <span className="field-has-definition">{refIcon(item)}</span>
  const image = notes.find((n) => n.image)?.image
  return (
    <span className="field-reference">
      {image ? <img alt="" src={image.src} draggable={false} /> : refIcon(item)}
      <span>
        {highlight && item.summary
          ? '补充 · ' + (item.icon === 'campus' ? item.name + ' · ' : '') + item.summary.split(/[。，]/u)[0]
          : notes.map((c) => c.name).join(' · ') + ' 资料'}
      </span>
      <ArrowUpRight size={21} />
    </span>
  )
}
export function Reading({ node, notes, dark, close }) {
  return (
    <aside aria-label="画布节点详情" className={'reading-drawer' + (dark ? ' reading-night' : '')}>
      <header>
        {node.formula ? '变量与依据' : '知识补充'}
        {close && (
          <button aria-label="收起补充" onClick={close}>
            <X size={17} />
          </button>
        )}
      </header>
      {node.formula && (
        <article>
          <h3>{node.label}</h3>
          {Object.entries(node.formula.definitions).map(([key, value]) => (
            <p key={key}>
              {key} · {value}
            </p>
          ))}
        </article>
      )}
      {notes?.map((c) => (
        <article key={c.id}>
          <h3>
            {refIcon(c, 21)}
            {c.name}
          </h3>
          {c.fullName && c.name !== c.fullName && <small>{c.fullName}</small>}
          {c.image && (
            <figure>
              <img alt={c.image.title} src={c.image.src} />
              <figcaption>
                {citation(c.image.url, c.image.author)} · {citation(c.image.licenseUrl, c.image.license)}
              </figcaption>
            </figure>
          )}
          <p>{c.summary}</p>
          {c.example && <p className="reading-sample">{c.example}</p>}
          {c.source && (
            <footer>
              {citation(c.source.url, c.source.title)}
              {c.source.verified ? ' · 已核实' : ''}
            </footer>
          )}
        </article>
      ))}
    </aside>
  )
}
