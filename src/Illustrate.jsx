import { ModalLayer } from './ModalLayer'
import React, { useState, useRef } from 'react'
import { X, ImagePlus, Search, Sparkles, Trash2, Bookmark } from 'lucide-react'
import { useMaterials } from './materials'
import { artInstruction, directionFor } from './artDirection'
import { tagsFor, houseArt } from './editorial'
import { Artwork, imageTypes, readImage, isGif } from './Media.jsx'
import { Shelf } from './Shelf.jsx'
import { chartFor } from './live.js'
import { artLimits } from './artPlan.js'
import { api, routeDefaults, serverAvailable } from './ai.js'
import { assetMetadata, usageFor } from './assetMemory.js'
import { canReview, imageAspect, reviewAsset } from './assetReview.js'
import './assetReview.css'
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
  const [supplement, allow] = useState(!!session.artLimit)
  const [limit, setLimit] = useState(session.artLimit || 3)
  const used = session.artJobs?.length || 0
  const canDraw = services.includes('openai')
  const offerReview =
    serverAvailable && services.includes('gemini') && routeDefaults({ gemini: true }).art !== 'local'
  const candidate = session.artPlan?.next
  const [tab, page] = useState('apply')
  const picker = useRef()
  const ready = library.every((a) => a.caption.trim() && tagsFor(a.keywords).length)
  function saveLibrary() {
    if (!ready) return
    setLibrary(
      library.map(({ src, caption, keywords, ...metadata }) => ({
        src,
        caption: caption.trim(),
        tags: tagsFor(keywords),
        ...assetMetadata(metadata),
      })),
      automatic,
      automatic && canDraw && supplement ? limit : 0,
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
  const branch = session.outline.find((b) => b.label === label)
  const points = branch?.points || []
  const allowAnchor = !!label && !chartFor(points, label)
  const input = useRef()
  const updateAsset = (item, patch) =>
    changeLibrary((list) => list.map((a) => (a === item ? { ...a, ...patch } : a)))
  function review(item) {
    run('Gemini 正在识别', async () => {
      const suggestion = await reviewAsset(item.src, api)
      updateAsset(item, { suggestion })
    })
  }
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
    <ModalLayer label="画布配图" close={close} outside={false}>
      <section className="dialog image-picker" data-pane={tab}>
        <div className="side-title">
          <h2>画布配图</h2>
          <button className="tool" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        <div className="tabs">
          <button
            aria-pressed={tab === 'apply'}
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
            aria-pressed={tab === 'library'}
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
            aria-pressed={tab === 'online'}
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
              保留手动选择，再按主题、画风和位置匹配本场素材与内置插画。关键词用逗号分开，每个至少两个字。
            </p>
            <div className="art-fallback">
              <label className="save-toggle">
                <input
                  type="checkbox"
                  disabled={!automatic || !canDraw}
                  checked={automatic && canDraw && supplement}
                  onChange={(e) => allow(e.target.checked)}
                />
                缺少合适素材时，自动用 GPT 补图
              </label>
              <p className="hint">
                {!serverAvailable
                  ? '离线版只使用本地素材。请在桌面端或本机服务中开启 GPT 补图。'
                  : !canDraw
                    ? '请先在 AI 设置中配置 OpenAI，并确认「按需配图」允许云端服务。'
                    : '仅本次打开有效。向 OpenAI 发送画面短句和当前画风，按量计费。简单指引用本地图标。后文出现更重要的场景时，仍可能补图。'}
              </p>
              {automatic && canDraw && (
                <>
                  {supplement && (
                    <label className="art-limit">
                      本画布调用上限
                      <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
                        {artLimits.map((n) => (
                          <option key={n} value={n}>
                            {n} 次
                          </option>
                        ))}
                      </select>
                      <small>已用 {used} 次，含失败</small>
                    </label>
                  )}
                  {supplement && used >= limit && <p className="hint">已达上限，本场暂时只从素材库选图。</p>}
                  <details className="art-brief">
                    <summary>{directionFor(visuals.theme).name} · 查看补图依据与系统提示词</summary>
                    <p>
                      {session.structure?.preparation
                        ? '讲者正在预告下一段，本轮只预查本地素材。'
                        : candidate
                          ? '当前候选 · ' + candidate.subject + '。保存后按最新素材重新判断。'
                          : '当前无需补图。图表、疑问和待核对内容会跳过。'}
                    </p>
                    <p>{artInstruction(visuals.theme, candidate?.placement || 'point')}</p>
                  </details>
                </>
              )}
            </div>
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
            <details className="art-catalogue">
              <summary>查看 {houseArt.length} 项内置素材与关键词</summary>
              <div className="house-art">
                {houseArt.map((a) => (
                  <div key={a.caption}>
                    <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                    <small>{a.caption}</small>
                    <small title={a.tags.join('、')}>{a.tags.slice(0, 2).join(' · ')}</small>
                  </div>
                ))}
              </div>
            </details>
            {offerReview && library.some((a) => canReview(a.src)) && (
              <p className="hint">
                点击「Gemini
                识别」才会发送该图的压缩预览，按量计费。不会附带发言或提纲。建议需确认后才会填入。
              </p>
            )}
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
                  const aspect = await imageAspect(src)
                  const filename = file.name.replace(/\.[^.]+$/, '')
                  changeLibrary((l) => [
                    ...l,
                    {
                      src,
                      aspect,
                      keywords: tagsFor(filename).join('，'),
                      caption: Array.from(filename).slice(0, 10).join(''),
                    },
                  ])
                })
              }}
            />
            {library.map((a, i) => {
              const uses = usageFor(session, a.src).length
              return (
                <div className="art-row" key={i}>
                  <Artwork visuals={visuals} src={a.src} alt={a.caption} />
                  <div>
                    <input
                      aria-label={'图片说明 ' + (i + 1)}
                      maxLength={10}
                      placeholder="图片说明"
                      value={a.caption}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { caption: e.target.value })}
                    />
                    <input
                      aria-label={'匹配关键词 ' + (i + 1)}
                      maxLength={100}
                      placeholder="例　步道，公园，散步"
                      value={a.keywords}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { keywords: e.target.value })}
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
                        f.tags.join(',') === tagsFor(a.keywords).join(',') &&
                        JSON.stringify(assetMetadata(f)) === JSON.stringify(assetMetadata(a)),
                    )}
                    onClick={() => favorites.save(a)}
                  >
                    <Bookmark />
                  </button>
                  <button
                    className="tool"
                    aria-label={'移除素材 ' + (i + 1)}
                    disabled={!!busy}
                    onClick={() => changeLibrary((l) => l.filter((_, j) => i !== j))}
                  >
                    <Trash2 />
                  </button>
                  <div className="asset-criteria">
                    <input
                      aria-label={'画风 ' + (i + 1)}
                      maxLength={12}
                      placeholder="画风（可选）"
                      value={a.style || ''}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { style: e.target.value })}
                    />
                    <select
                      aria-label={'优先位置 ' + (i + 1)}
                      value={a.placement || ''}
                      disabled={!!busy}
                      onChange={(e) => updateAsset(a, { placement: e.target.value })}
                    >
                      <option value="">位置不限</option>
                      <option value="cover">封面优先</option>
                      <option value="point">分支优先</option>
                    </select>
                    {!!a.aspect && (
                      <small>{a.aspect > 1.12 ? '横图' : a.aspect < 0.88 ? '竖图' : '方图'}</small>
                    )}
                    {!!uses && <small>本场用过 {uses} 处</small>}
                    {offerReview && canReview(a.src) && !a.suggestion && (
                      <button className="link" type="button" disabled={!!busy} onClick={() => review(a)}>
                        Gemini 识别
                      </button>
                    )}
                  </div>
                  {a.suggestion && (
                    <div className="asset-suggestion">
                      <span>
                        建议用「{a.suggestion.caption}」 · {a.suggestion.style}
                      </span>
                      <span>{a.suggestion.keywords}</span>
                      <button
                        type="button"
                        className="link"
                        disabled={!!busy}
                        onClick={() => updateAsset(a, { ...a.suggestion, suggestion: undefined })}
                      >
                        采用建议
                      </button>
                      <button
                        type="button"
                        className="link"
                        disabled={!!busy}
                        onClick={() => updateAsset(a, { suggestion: undefined })}
                      >
                        忽略
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
            {busy && <p role="status">{busy}…</p>}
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
            <div className="asset-body" key={tab}>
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
                  session={session}
                  placement={placement}
                  topicId={label ? branch?.topicId : 'cover'}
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
              {choice?.src ? (
                <div className="img-preview">
                  {tab === 'apply' && <strong>{choice.caption || label || session.title}</strong>}
                  <Artwork visuals={visuals} src={choice.src} alt="配图预览" />
                  {isGif(choice.src) && <small>本机 GIF · 导出 PNG 时保留静帧</small>}
                  {choice.automatic && (
                    <small>
                      {choice.generatedBy === 'openai'
                        ? 'GPT 自动补图'
                        : choice.generatedBy === 'local'
                          ? '本地图标'
                          : '自动匹配'}{' '}
                      · {choice.caption}
                    </small>
                  )}
                  {choice.generatedTheme && (
                    <button
                      className="link"
                      disabled={favorites.items.some((f) => f.src === choice.src)}
                      onClick={() =>
                        run('读取中', async () => {
                          const caption = choice.caption || label || session.title
                          await favorites.save({
                            src: choice.src,
                            caption: caption.slice(0, 10),
                            keywords: [caption.slice(0, 20), choice.anchor?.slice(0, 20)]
                              .filter(Boolean)
                              .join('，'),
                            generatedTheme: choice.generatedTheme,
                            placement,
                            aspect: await imageAspect(choice.src),
                          })
                        })
                      }
                    >
                      {favorites.items.some((f) => f.src === choice.src) ? '已存入本机收藏' : '存入本机收藏'}
                    </button>
                  )}
                  {favorites.warning && <p className="error">{favorites.warning}</p>}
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
              ) : (
                tab === 'apply' && (
                  <div className="img-preview empty-preview">
                    <ImagePlus size={28} aria-hidden="true" />
                    <span>选择素材预览</span>
                  </div>
                )
              )}
            </div>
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
    </ModalLayer>
  )
}
