import { useLayoutEffect, useMemo, useRef } from 'react'
import { cardName } from './composition.js'

// The paired controller gets numbers and types only. No backstage notes,
// transcript, questions, unapproved pictures, or submitted answers.
export function useCueRemote({
  bindPresenter,
  deck,
  i,
  item,
  draft,
  connected,
  paused,
  pending,
  jump,
  send,
  serial,
}) {
  const chosen = item?.id
  const stamp = useMemo(
    () => crypto.randomUUID(),
    [chosen, draft?.kind, draft?.theme, connected, paused, pending, i, serial, JSON.stringify(draft)],
  )
  const taken = useRef()
  useLayoutEffect(() => {
    const batch = Math.max(0, Math.min(i - 4, deck.length - 10))
    const items = paused
      ? []
      : deck.slice(batch, batch + 10).map((card, k) => ({
          id: String(batch + k),
          label: batch + k + 1 + '  ·  ' + cardName(card),
          branch: true,
        }))
    const normal = chosen && deck[i]?.id === chosen
    const director = {
      revision: stamp,
      previous: !paused && i > 0,
      next: !paused && i < deck.length - 1,
      ready: !!draft && !paused && !pending,
      connected,
    }
    const title = paused
      ? '电脑正在操作'
      : !draft
        ? '等待候选画面'
        : (normal ? '预览 ' + (i + 1) + ' / ' + deck.length : '手选画面') + '　' + cardName(item)
    bindPresenter({ items, title, focus: normal ? String(i) : '', director }, ({ revision, command, id }) => {
      if (paused || revision !== stamp || taken.current === stamp) return
      if (command === 'take' && director.ready) {
        taken.current = stamp
        send()
      } else if (command === 'next' && director.next) jump(i + 1)
      else if (command === 'previous' && director.previous) jump(i - 1)
      else if (command === 'focus' && items.some((row) => row.id === id)) jump(Number(id))
    })
  })
  useLayoutEffect(() => () => bindPresenter(null), [bindPresenter])
}
