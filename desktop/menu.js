// Electron accelerators use Cmd on macOS and Control elsewhere.
export const shortcut = (key) =>
  process.platform === 'darwin' ? key : key.replace(/Cmd/g, 'Ctrl')

export function menus(run) {
  const isMac = process.platform === 'darwin'
  const mod = shortcut
  const command = (label, key, id) => ({ label, accelerator: mod(key), click: () => run(id) })
  const sep = { type: 'separator' }
  const macOnly = (item) => (isMac ? [item] : [])
  return [
    {
      label: '织语',
      submenu: [
        { role: 'about', label: '关于织语' },
        sep,
        command('模型设置…', 'Cmd+,', 'ai'),
        command('用量与费用…', 'Shift+Cmd+U', 'usage'),
        sep,
        ...macOnly({ role: 'services', label: '服务' }),
        ...(isMac ? [sep] : []),
        ...macOnly({ role: 'hide', label: '隐藏织语' }),
        ...macOnly({ role: 'hideOthers', label: '隐藏其他应用' }),
        ...macOnly({ role: 'unhide', label: '显示全部' }),
        ...(isMac ? [sep] : []),
        { role: 'quit', label: '退出织语' },
      ],
    },
    {
      label: '画布',
      submenu: [
        command('新建或继续画布…', 'Cmd+N', 'studio'),
        command('本地素材库…', 'Shift+Cmd+L', 'materials'),
        command('显示或隐藏转写', 'Cmd+T', 'record'),
        command('AI 纪要…', 'Shift+Cmd+M', 'minutes'),
        sep,
        command('导出全景图…', 'Cmd+E', 'png'),
        command('导出 Markdown 纪要…', 'Shift+Cmd+E', 'md'),
        sep,
        { role: 'close', label: '关闭窗口' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        sep,
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '拷贝' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '演示',
      submenu: [
        command('开始或退出演示', 'Cmd+Return', 'present'),
        command('打开独立投影窗口', 'Shift+Cmd+P', 'audience'),
        command('手机遥控…', 'Shift+Cmd+R', 'remote'),
        sep,
        ...['回到全景', '第一个话题', '第二个话题', '第三个话题', '第四个话题'].map((name, i) =>
          command(name, 'Cmd+' + i, 'scene-' + i),
        ),
      ],
    },
    {
      role: 'windowMenu',
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { role: 'togglefullscreen', label: '切换全屏' },
        sep,
        ...macOnly({ role: 'front', label: '全部置于前台' }),
      ],
    },
    { label: '帮助', submenu: [command('快捷键与说明', 'Cmd+/', 'help')] },
  ]
}
