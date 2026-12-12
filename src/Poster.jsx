import React from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { toBlob } from 'html-to-image'
import { Board } from './Board'
import { frameFor } from './model'
import { downloadFile } from './sessions'

// The exported scene uses the same nodes and paths as the live stage, without any controls.
export async function savePoster(nodes, name) {
  const area = document.createElement('div')
  area.style.cssText = 'position:fixed;top:0;left:-9999px;pointer-events:none;width:1600px;height:900px'
  document.body.append(area)
  const react = createRoot(area)
  try {
    const box = frameFor(nodes, 50)
    const scale = Math.min(1600 / box.w, 900 / box.h, 2)
    const cam = { s: scale, x: 800 - box.x * scale, y: 450 - box.y * scale }
    flushSync(() =>
      react.render(
        <div className="forma-print">
          <Board nodes={nodes} camera={cam} focus="root" instant shown={new Set(nodes.map((n) => n.id))} />
        </div>,
      ),
    )
    const scene = area.firstChild
    await Promise.all([...scene.querySelectorAll('img')].map((img) => img.decode()))
    await document.fonts.ready
    const blob = await toBlob(scene, { pixelRatio: 2, skipFonts: true, backgroundColor: '#f8faff' })
    if (!blob) throw Error('PNG')
    downloadFile(name + '.png', blob)
  } finally {
    react.unmount()
    area.remove()
  }
}
