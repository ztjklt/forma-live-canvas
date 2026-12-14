;(() => {
  const $ = (id) => document.getElementById(id)
  const body = document.body,
    stage = $('stage'),
    home = $('home'),
    play = $('play'),
    save = $('save'),
    jump = $('jump')
  const pages = Array.from(stage.querySelectorAll('article'))
  const solo = pages.length === 1,
    tip = document.querySelector('aside')
  const related = $('related'),
    menu = $('relations')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  let index = 0,
    returnTo,
    timer,
    notifyTimer
  const current = () => pages[index]
  const sound = () => current().querySelector('audio')
  function showTools() {
    clearTimeout(timer)
    body.classList.remove('quiet')
    if (body.classList.contains('wide') || solo)
      timer = setTimeout(() => {
        if (!menu || menu.hidden) body.classList.add('quiet')
      }, 2450)
  }
  function notify(s) {
    clearTimeout(notifyTimer)
    tip.textContent = s
    notifyTimer = setTimeout(() => (tip.textContent = ''), 2000)
  }
  function updatePlay() {
    const a = sound(),
      on = !!a && !a.paused
    play.toggleAttribute('data-active', on)
    play.querySelector('span').textContent = on ? '暂停' : a ? '听片段' : '连听六段'
    play.title = on ? '暂停播放' : a ? '听对应节目片段' : '从第一段开始连播'
    play.setAttribute('aria-label', play.title)
    $('progress').style.transform = 'scaleX(' + (a?.duration ? a.currentTime / a.duration : 0) + ')'
  }
  let queue = false
  function toggle() {
    const a = sound()
    if (!a) {
      show(1)
      queue = true
      return toggle()
    }
    if (a.paused) {
      a.play().catch((e) => {
        if (e.name !== 'AbortError') {
          queue = false
          notify('无法播放此音频')
        }
      })
    } else {
      a.pause()
      queue = false
    }
  }
  function show(i, record = true) {
    if (i < 0 || i >= pages.length) return
    queue = false
    const old = sound(),
      from = index
    if (old && i !== index) {
      old.pause()
      old.currentTime = 0
    }
    index = i
    pages.forEach((a, j) => {
      a.hidden = j !== i
    })
    const page = current()
    if (!solo) {
      setRelated(false)
      related.hidden = i === 0
      for (const block of menu.children) block.hidden = block.dataset.from !== page.dataset.id
    }
    if (record && !solo && location.hash !== '#' + page.dataset.id) {
      try {
        history.replaceState(null, '', '#' + page.dataset.id)
      } catch {}
    }
    home.disabled = i === 0
    save.disabled = i === 0 && !solo
    $('prev').disabled = i === 0
    $('next').disabled = i === pages.length - 1
    if (!solo) jump.value = i
    if (!reduce.matches && from !== i) {
      const entry = page.querySelector('.numbers,.vignette-text,.idea-text,.survey,.tests,h1,.duo')
      const art = page.querySelector('.vista,.vignette-art,.clock,.birds')
      const transition = (node, y, k, d) =>
        node?.animate(
          [
            { opacity: 0, transform: 'translateY(' + y + '%) scale(' + k + ')' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: d, easing: 'cubic-bezier(.22,.75,.23,1)' },
        )
      transition(entry, 4, 1, 480)
      transition(art, 1, 1.024, 690)
    }
    if (i === 0 && returnTo?.isConnected) returnTo.focus({ preventScroll: true })
    updatePlay()
    showTools()
  }
  function open(id) {
    const i = pages.findIndex((p) => p.dataset.id === id)
    if (i >= 0) show(i)
  }
  function setRelated(visible) {
    if (!menu) return
    menu.hidden = !visible
    related.setAttribute('aria-expanded', String(visible))
  }
  if (related) {
    related.onclick = () => setRelated(menu.hidden)
    for (const el of menu.querySelectorAll('[data-go]')) el.onclick = () => open(el.dataset.go)
    document.addEventListener('pointerdown', (e) => {
      if (!menu.contains(e.target) && e.target !== related) setRelated(false)
    })
  }
  for (const b of document.querySelectorAll('[data-open]')) {
    b.onclick = () => {
      returnTo = b
      open(b.dataset.open)
    }
  }
  for (const a of document.querySelectorAll('audio')) {
    for (const event of ['play', 'pause', 'timeupdate', 'loadedmetadata'])
      a.addEventListener(event, updatePlay)
    a.addEventListener('ended', () => {
      if (!queue || a !== sound()) return
      if (index < pages.length - 1) {
        show(index + 1)
        queue = true
        toggle()
      } else show(0)
    })
  }
  play.onclick = toggle
  home.onclick = () => show(0)
  $('prev').onclick = () => show(index - 1)
  $('next').onclick = () => show(index + 1)
  jump.onchange = () => show(Number(jump.value))
  save.onclick = () => {
    if (solo || index === 0) return
    // Construct an independent copy with only the visible talk excerpt.
    const page = current()
    const doc = document.documentElement.cloneNode(true)
    const slide = doc.querySelector('#stage')
    slide.replaceChildren(page.cloneNode(true))
    doc.querySelector('body').className = 'solo'
    doc.querySelector('aside').textContent = ''
    doc.querySelector('title').textContent = page.dataset.label + ' · 无聊与灵感 · 织语'
    const nav = doc.querySelector('nav')
    nav.querySelector('#relations')?.remove()
    nav.querySelector('#related')?.remove()
    nav.querySelector('select').replaceChildren()
    nav.querySelector('#progress').removeAttribute('style')
    const url = URL.createObjectURL(
      new Blob(['<!doctype html>', doc.outerHTML], { type: 'text/html;charset=utf-8' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = page.dataset.label + '.html'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 20000)
  }
  function fullscreen(enabled) {
    body.classList.toggle('wide', enabled)
    $('full').title = enabled ? '退出全屏' : '全屏'
    $('full').setAttribute('aria-label', $('full').title)
    showTools()
  }
  $('full').onclick = async () => {
    const on = body.classList.contains('wide')
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else if (!on && document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen()
      else fullscreen(!on)
    } catch {
      fullscreen(!on)
    }
  }
  document.addEventListener('fullscreenchange', () => fullscreen(!!document.fullscreenElement))
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.tagName === 'SELECT') return
    showTools()
    if (e.key === 'Escape' && menu && !menu.hidden) {
      setRelated(false)
      related.focus()
      return
    }
    if (e.key === 'ArrowRight') show(index + 1)
    if (e.key === 'ArrowLeft') show(index - 1)
    if (e.key === 'Home' || e.key === '0') show(0)
    if (e.key === 'Escape' && !document.fullscreenElement) {
      if (body.classList.contains('wide')) fullscreen(false)
      else if (!solo) show(0)
    }
    if (e.key.toLowerCase() === 'f') $('full').click()
    if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
      e.preventDefault()
      toggle()
    }
  })
  document.addEventListener('pointermove', showTools)
  document.addEventListener('pointerdown', showTools)
  document.querySelector('nav').addEventListener('click', (e) => e.target.closest('button')?.blur())
  window.addEventListener('hashchange', () => open(location.hash.slice(1) || 'home'))
  const target = pages.findIndex((p) => p.dataset.id === location.hash.slice(1))
  show(Math.max(0, target), false)
})()
