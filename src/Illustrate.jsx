import React, { useState, useRef } from 'react'
import { X, ImagePlus, Search, Sparkles, Trash2, Bookmark } from 'lucide-react'
import { useMaterials } from './materials'
import { artInstruction, directionFor } from './artDirection'
import { tagsFor, houseArt } from './editorial'
import { Artwork, imageTypes, readImage, isGif } from './Media.jsx'
import { Shelf } from './Shelf.jsx'
import { metricsFor } from './live.js'
import { seriesFor } from './series.js'
export async function searchPublicImages(term, fetcher = fetch) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: term.trim() + ' haswbstatement:P275=Q6938433',
    gsrnamespace: '6',
    gsrlimit: '14',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiextmetadatafilter: 'LicenseShortName',
    iiurlwidth: '960',
  })
  const res = await fetcher('https://commons.wikimedia.org/w/api.php?' + params, {
    signal: AbortSignal.timeout(14000),
  })
  if (!res.ok) throw Error('图片服务暂不可用，请重试或选择本地图片')
  const data = await res.json()
  return Object.values(data.query?.pages || {})
    .sort((a, b) => a.index - b.index)
    .map((p) => {
      const info = p.imageinfo?.[0]
      return {
        title: p.title.replace(/^File:/, ''),
        preview: info?.thumburl,
        source: info?.descriptionurl,
        license: info?.extmetadata?.LicenseShortName?.value,
      }
    })
    .filter(
      (img) =>
        /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(img.preview) &&
        /^https:\/\/commons\.wikimedia\.org\//.test(img.source) &&
        /^(CC0( 1.0)?|Public domain)$/i.test(img.license),
    )
    .slice(0, 8)
}

export function Illustrate({ session, commit, draw, close, services, setLibrary, visuals, initialLabel }) {
  const favorites = useMaterials()
  const selected = session.library || []
  const available = [...selected, ...favorites.items.filter((a) => !selected.some((s) => s.src === a.src))]
  const [library, changeLibrary] = useState(() =>
    (session.library || []).map((a) => ({ ...a, keywords: a.tags.join('，') })),
  )
  const [automatic, enable] = useState(session.autoArt !== false)
  const [tab, page] = useState('apply')
  const picker = useRef()
  const ready = library.every((a) => a.caption.trim() && tagsFor(a.keywords).length)
  function saveLibrary() {
    if (!ready) return
    setLibrary(
      library.map(({ src, caption, keywords }) => ({
        src,
        caption: caption.trim(),
        tags: tagsFor(keywords),
      })),
      automatic,
    )
  }
  const [label, setLabel] = useState(initialLabel),
    [term, type] = useState(initialLabel || session.title),
    [gallery, results] = useState([])
  const old = label
    ? session.photos?.[label]
    : session.cover
      ? { src: session.cover, ...session.coverSource }
      : null
  const [choice, choose] = useState(old),
    [error, fail] = useState(''),
    [busy, wait] = useState('')
  const [anchor, setAnchor] = useState(old?.anchor || '')
  const placement = label ? 'point' : 'cover'
  const points = session.outline.find((b) => b.label === label)?.points || []
  const allowAnchor = !!label && !seriesFor(points, label) && !metricsFor(points.slice(0, 2))
  const input = useRef()
  async function run(name, fn) {
    wait(name)
    fail('')
    try {
      await fn()
    } catch (e) {
      fail(e.message === 'Failed to fetch' ? '网络不可用，可改用本地图片' : e.message)
    } finally {
      wait('')
    }
  }
  function search() {
    run('查找中', async () => {
      const list = await searchPublicImages(term)
      results(list)
      if (!list.length) fail('没有合适的公有领域或 CC0 图片，请尝试其他关键词')
    })
  }
  return (
    <div className="veil">
      <section className="dialog image-picker" role="dialog" aria-label="画布配图">
        <div className="side-title">
          <h2>画布配图</h2>
          <button className="tool" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="tabs">
          <button
            className={tab === 'apply' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('apply')
              fail('')
            }}
          >
            本地素材
          </button>
          <button
            className={tab === 'library' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('library')
              fail('')
            }}
          >
            自动匹配
          </button>
          <button
            className={tab === 'online' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('online')
              fail('')
            }}
          >
            搜图与生成
          </button>
        </div>
        {tab === 'library' ? (
          <div className="art-library">
            <label className="save-toggle">
              <input type="checkbox" checked={automatic} onChange={(e) => enable(e.target.checked)} />{' '}
              根据本场发言和提纲匹配图片
            </label>
            <p className="hint">
              只使用本机素材。内置插画至少匹配两个关键词。添加自己的图片或 GIF
              时，关键词用逗号分开，每个至少两个字。手动选图优先。
            </p>
            {!!favorites.items.length && (
              <>
                <h3>本机收藏</h3>
                <p className="hint">点选后加入本场匹配。移除收藏不会影响已加入的素材。</p>
                <div className="favorites">
                  {favorites.items.map((a) => (
                    <div key={a.id}>
                      <button
                        disabled={library.length >= 8 || library.some((p) => p.src === a.src)}
                        onClick={() =>
                          changeLibrary((list) => [...list, { ...a, keywords: a.tags.join('，') }])
                        }
                      >
                        <Artwork visuals={visuals} src={a.src} alt="" />
                        {a.caption}
                      </button>
                      <button
                        aria-label={'移除收藏 ' + a.caption}
                        title="移除收藏"
                        onClick={() => favorites.remove(a.id)}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="house-art">
              {houseArt.map((a) => (
                <div key={a.caption}>
                  <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                  <small>{a.caption}</small>
                  <small title={a.tags.join('、')}>{a.tags.slice(0, 2).join(' · ')}</small>
                </div>
              ))}
            </div>
            <input
              ref={picker}
              hidden
              type="file"
              accept={imageTypes}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                run('读取中', async () => {
                  const src = await readImage(file)
                  const filename = file.name.replace(/\.[^.]+$/, '')
                  changeLibrary((l) => [
                    ...l,
                    {
                      src,
                      keywords: tagsFor(filename).join('，'),
                      caption: Array.from(filename).slice(0, 10).join(''),
                    },
                  ])
                })
              }}
            />
            {library.map((a, i) => (
              <div className="art-row" key={i}>
                <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                <div>
                  <input
                    aria-label={'图片说明 ' + (i + 1)}
                    maxLength={10}
                    placeholder="图片说明"
                    value={a.caption}
                    onChange={(e) =>
                      changeLibrary((l) => l.map((v, j) => (i === j ? { ...v, caption: e.target.value } : v)))
                    }
                  />
                  <input
                    aria-label={'匹配关键词 ' + (i + 1)}
                    maxLength={100}
                    placeholder="例　步道，公园，散步"
                    value={a.keywords}
                    onChange={(e) =>
                      changeLibrary((l) =>
                        l.map((v, j) => (i === j ? { ...v, keywords: e.target.value } : v)),
                      )
                    }
                  />
                </div>
                <button
                  className="tool"
                  title="将图片与关键词收藏在本机，便于下一场复用"
                  aria-label={'存入本机收藏 ' + (i + 1)}
                  aria-pressed={favorites.items.some(
                    (f) =>
                      f.src === a.src &&
                      f.caption === a.caption.trim() &&
                      f.tags.join(',') === tagsFor(a.keywords).join(','),
                  )}
                  onClick={() => favorites.save(a)}
                >
                  <Bookmark />
                </button>
                <button
                  className="tool"
                  aria-label={'移除素材 ' + (i + 1)}
                  onClick={() => changeLibrary((l) => l.filter((_, j) => i !== j))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {!!library.length && (
              <p className="hint">点书签图标将这张图和关键词存入本机收藏，可在其他画布选用。</p>
            )}
            {favorites.warning && <p className="error">{favorites.warning}</p>}
            {error && <p className="error">{error}</p>}
            {!ready && <p className="error">请为每张图片填写说明和至少一个有效关键词。</p>}
            <div className="cta">
              <button
                className="secondary"
                disabled={!!busy || library.length >= 8}
                onClick={() => picker.current.click()}
              >
                <ImagePlus size={16} />
                添加本场素材
              </button>
              <button className="confirm" disabled={!ready || !!busy} onClick={saveLibrary}>
                保存并应用
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="image-position">
              <label>
                显示位置
                <select
                  disabled={!!busy}
                  value={label}
                  onChange={(e) => {
                    const v = e.target.value
                    setLabel(v)
                    setAnchor(session.photos?.[v]?.anchor || '')
                    type(v || session.title)
                    choose(
                      v
                        ? session.photos?.[v]
                        : session.cover
                          ? { src: session.cover, ...session.coverSource }
                          : null,
                    )
                    results([])
                    fail('')
                  }}
                >
                  <option value="">主题封面</option>
                  {session.outline.map((b, i) => (
                    <option value={b.label} key={i}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>

              {allowAnchor && (
                <label>
                  插图顺序
                  <select value={anchor} onChange={(e) => setAnchor(e.target.value)}>
                    <option value="">话题开头</option>
                    {points.map((p, i) => (
                      <option key={i} value={p}>
                        {'放在「' + p + '」之后'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {tab === 'apply' ? (
              <Shelf
                visuals={visuals}
                choice={choice?.src}
                select={choose}
                library={available}
                disabled={!!busy}
              />
            ) : (
              <>
                <div className="search-row">
                  <input
                    aria-label="搜图关键词"
                    maxLength={40}
                    value={term}
                    placeholder="输入关键词或描述想画的场景"
                    onChange={(e) => type(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing && term.trim() && !busy) search()
                    }}
                  />
                  <button className="secondary" disabled={!term.trim() || !!busy} onClick={search}>
                    <Search size={16} />
                    搜图
                  </button>
                </div>
                <p className="hint">搜图仅向 Wikimedia Commons 发送关键词。请选择合适的图片并核对来源。</p>
                {gallery.length > 0 && (
                  <div className="gallery">
                    {gallery.map((item) => (
                      <button
                        key={item.source}
                        title={item.title}
                        disabled={!!busy}
                        onClick={() =>
                          run('正在载入', async () => {
                            const res = await fetch(item.preview, { signal: AbortSignal.timeout(15000) })
                            choose({ ...item, src: await readImage(await res.blob()) })
                          })
                        }
                      >
                        <img src={item.preview} alt={item.title} referrerPolicy="no-referrer" />
                      </button>
                    ))}
                  </div>
                )}
                {!!services.length && (
                  <details className="art-brief">
                    <summary>
                      {directionFor(visuals.theme).name} · {label ? '分支插图' : '主题封面'}　查看生图提示词
                    </summary>
                    <p>{artInstruction(visuals.theme, placement)}</p>
                  </details>
                )}
                <div className="edit-row">
                  {services.map((service) => (
                    <button
                      key={service}
                      disabled={!!busy || !term.trim()}
                      onClick={() =>
                        run('生成中', async () =>
                          choose({
                            src: await draw(term, service, placement),
                            generatedTheme: visuals.theme,
                          }),
                        )
                      }
                    >
                      <Sparkles size={16} />
                      {service === 'deepseek'
                        ? 'DeepSeek 矢量插画'
                        : service === 'gemini'
                          ? 'Gemini 生图'
                          : 'GPT 生图 · 省量'}
                    </button>
                  ))}
                </div>
                {!!services.length && (
                  <p className="hint">
                    {services.includes('deepseek') ? 'DeepSeek 适合简洁的几何插画。' : ''}
                    点击后发送画面描述和当前风格提示词，按服务商用量计费。切换风格不会再次生成。
                  </p>
                )}
              </>
            )}
            {choice?.src && (
              <div className="img-preview">
                <Artwork visuals={visuals} src={choice.src} alt="配图预览" />
                {isGif(choice.src) && <small>本机 GIF · 导出 PNG 时保留静帧</small>}
                {choice.automatic && <small>自动匹配 · {choice.caption}</small>}
                {choice.generatedTheme && (
                  <small>
                    生成风格 · {directionFor(choice.generatedTheme).name}
                    {choice.generatedTheme !== visuals.theme && '　保留原图，可按当前风格重新生成'}
                  </small>
                )}
                {choice.source && (
                  <a target="_blank" rel="noreferrer" href={choice.source}>
                    {choice.license} · {choice.title}
                  </a>
                )}
              </div>
            )}
            <input
              hidden
              type="file"
              accept={imageTypes}
              ref={input}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) run('读取中', async () => choose({ src: await readImage(file) }))
              }}
            />
            {busy && <p>{busy}…</p>}
            {error && <p className="error">{error}</p>}
            <div className="cta">
              <button
                className="secondary upload-file"
                disabled={!!busy}
                onClick={() => input.current.click()}
              >
                <ImagePlus size={16} />
                图片或 GIF
              </button>
              {old && (
                <button className="secondary" onClick={() => commit(label, null)}>
                  移除配图
                </button>
              )}
              <button
                className="confirm"
                disabled={!choice?.src || !!busy}
                onClick={() =>
                  commit(label, { ...choice, automatic: false, anchor: allowAnchor ? anchor : '' })
                }
              >
                应用到画布
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
