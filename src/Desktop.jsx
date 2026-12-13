import React from 'react'
import {
  Gauge,
  Mic,
  Projector,
  Smartphone,
  GalleryVerticalEnd,
  Keyboard,
  LayoutGrid,
  Check,
} from 'lucide-react'
import symbol from '../desktop/icons/weave.svg?inline'

// The titlebar is a draggable part of the Mac window. The shortcuts under
// the app mark also work when the toolbar has collapsed to icons.
export function StudioMark({ open, toggle, run, saved, live }) {
  const actions = [
    ...(!live ? [['studio', Mic, '返回首页', '⌘N']] : []),
    ['materials', GalleryVerticalEnd, '本地素材库', '⇧⌘L'],
    ['audience', Projector, '独立投影窗口', '⇧⌘P'],
    ['remote', Smartphone, '手机遥控', '⇧⌘R'],
    ['usage', Gauge, '用量与费用', '⇧⌘U'],
    ...(!live ? [['help', Keyboard, '快捷键与说明', '?']] : []),
  ]
  return (
    <div className="studio-mark menu-wrap">
      <button
        className="studio-identity"
        aria-label="织语菜单"
        aria-expanded={open}
        onClick={toggle}
        title="织语菜单"
      >
        <img alt="" width="31" height="31" src={symbol} draggable={false} />
        <strong>织语</strong>
      </button>
      {open && (
        <div className="popover studio-launcher">
          {actions.map(([id, Icon, label, key]) => (
            <button key={id} onClick={() => run(id)}>
              <Icon />
              {label}
              <kbd>{key}</kbd>
            </button>
          ))}
          {saved && (
            <div className="local-save">
              <Check size={13} />
              已保存到这台 Mac
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function TopicRail({ items, active, jump, labelOf }) {
  return (
    <nav className="topic-rail dock" aria-label="话题导航">
      {items.map((id, index) => (
        <button
          key={id}
          aria-current={id === active ? 'step' : undefined}
          className={'rail-' + id}
          title={(index ? labelOf(id) : '回到全景') + '  ⌘' + index}
          onClick={() => jump(id)}
        >
          {index ? <i /> : <LayoutGrid size={14} />}
          <span>{index ? labelOf(id) : '全景'}</span>
        </button>
      ))}
    </nav>
  )
}
