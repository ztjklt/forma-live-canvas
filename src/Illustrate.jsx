import React, { useState, useRef } from 'react'
import { X, ImagePlus, Search, Sparkles, Trash2 } from 'lucide-react'
import { tagsFor, houseArt } from './editorial'
function readImage(blob) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp|avif)$/.test(blob.type) || blob.size > 6 * 1024 * 1024)
      return reject(Error('请选择 6 MB 以内的 PNG、JPG、WebP 或 AVIF 图片'))
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}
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

export function Illustrate({ session, commit, draw, close, services, setLibrary }) {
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
  const [label, setLabel] = useState(''),
    [term, type] = useState(session.title),
    [gallery, results] = useState([])
  const old = label
    ? session.photos?.[label]
    : session.cover
      ? { src: session.cover, ...session.coverSource }
      : null
  const [choice, choose] = useState(old),
    [error, fail] = useState(''),
    [busy, wait] = useState('')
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
            手动配图
          </button>
          <button
            className={tab === 'library' ? 'chosen' : ''}
            disabled={!!busy}
            onClick={() => {
              page('library')
              fail('')
            }}
          >
            自动配图
          </button>
        </div>
        {tab === 'library' ? (
          <div className="art-library">
            <label className="save-toggle">
              <input type="checkbox" checked={automatic} onChange={(e) => enable(e.target.checked)} />{' '}
              根据本场发言和提纲匹配图片
            </label>
            <p className="hint">只使用本机素材。填写用逗号分开的关键词，每个至少两个字。手动选图优先。</p>
            <div className="house-art">
              {houseArt.map((a) => (
                <div key={a.caption}>
                  <img src={a.src} alt={a.caption} />
                  <small>内置 · {a.caption}</small>
                </div>
              ))}
            </div>
            <input
              ref={picker}
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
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
                <img src={a.src} alt={a.caption} />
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
                  aria-label={'移除素材 ' + (i + 1)}
                  onClick={() => changeLibrary((l) => l.filter((_, j) => i !== j))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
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
            <label>
              显示位置
              <select
                disabled={!!busy}
                value={label}
                onChange={(e) => {
                  const v = e.target.value
                  setLabel(v)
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
            <div className="search-row">
              <input
                aria-label="搜图关键词"
                maxLength={40}
                value={term}
                placeholder="输入搜图关键词"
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
            {choice?.src && (
              <div className="img-preview">
                <img src={choice.src} alt="配图预览" />
                {choice.automatic && <small>自动匹配 · {choice.caption}</small>}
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
              accept="image/png,image/jpeg,image/avif,image/webp"
              ref={input}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) run('读取中', async () => choose({ src: await readImage(file) }))
              }}
            />
            <div className="edit-row">
              <button disabled={!!busy} onClick={() => input.current.click()}>
                <ImagePlus size={16} />
                上传图片
              </button>
              {services.map((service) => (
                <button
                  key={service}
                  disabled={!!busy || !term.trim()}
                  onClick={() => run('生成中', async () => choose({ src: await draw(term, service) }))}
                >
                  <Sparkles size={16} />
                  {service === 'gemini' ? 'Gemini' : 'GPT'} 生图
                </button>
              ))}
            </div>
            {!!services.length && <p className="hint">点击生图会把关键词发给对应云服务，可能产生费用。</p>}
            {busy && <p>{busy}…</p>}
            {error && <p className="error">{error}</p>}
            <div className="cta">
              {old && (
                <button className="secondary" onClick={() => commit(label, null)}>
                  移除配图
                </button>
              )}
              <button
                className="confirm"
                disabled={!choice?.src || !!busy}
                onClick={() => commit(label, choice)}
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
