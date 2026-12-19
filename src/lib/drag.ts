import type { Board } from './board.svelte'

const EDGE = 60

/** Pointer-based dragging (mouse and touch). The board only ever receives a branch and an index. */
export function startDrag(event: PointerEvent, board: Board, itemId: string) {
  if (event.button !== 0 || board.dragging) return
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  const card = handle.closest<HTMLElement>('[data-item]')!
  const box = card.getBoundingClientRect()
  const dx = event.clientX - box.left
  const dy = event.clientY - box.top
  const ghost = card.cloneNode(true) as HTMLElement
  ghost.removeAttribute('data-item')
  ghost.classList.add('ghost')
  ghost.style.width = `${box.width}px`
  // The color comes from the card's place in the roadmap, which the copy is outside of.
  ghost.style.setProperty('--accent', getComputedStyle(card).getPropertyValue('--accent'))
  document.body.append(ghost)
  board.dragging = itemId
  let x = event.clientX
  let y = event.clientY
  let frame = 0

  const locate = () => {
    ghost.style.transform = `translate(${x - dx}px, ${y - dy}px)`
    const under = document.elementFromPoint(x, y)
    const over = under?.closest<HTMLElement>('[data-item]')
    const branchId = (over ?? under?.closest<HTMLElement>('[data-branch]'))?.dataset.branch
    board.drop = null
    if (!branchId || over?.dataset.item === itemId || !board.canDrop(itemId, branchId)) return
    const siblings = board.itemsOf(branchId).filter((i) => i.id !== itemId)
    // Goes before the first card whose middle is below the pointer, so gaps between cards work too.
    const before = siblings.findIndex((i) => {
      const r = document.querySelector(`[data-item="${i.id}"]`)?.getBoundingClientRect()
      return r && y < r.top + r.height / 2
    })
    board.drop = { branchId, index: before < 0 ? siblings.length : before }
  }
  // Scrolls while the pointer is held near an edge of the window.
  const tick = () => {
    const speed = (at: number, size: number) => (at < EDGE ? -10 : at > size - EDGE ? 10 : 0)
    const sx = speed(x, innerWidth)
    const sy = speed(y, innerHeight)
    if (sx) document.querySelector('.canvas')?.scrollBy(sx, 0)
    if (sy) scrollBy(0, sy)
    if (sx || sy) locate()
    frame = requestAnimationFrame(tick)
  }
  const move = (e: PointerEvent) => {
    x = e.clientX
    y = e.clientY
    locate()
  }
  const finish = (save: boolean) => {
    cancelAnimationFrame(frame)
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', cancel)
    removeEventListener('keydown', key)
    ghost.remove()
    const drop = board.drop
    board.dragging = null
    board.drop = null
    if (save && drop) board.move(itemId, drop.branchId, drop.index)
  }
  const up = () => finish(true)
  const cancel = () => finish(false)
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') finish(false)
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', cancel)
  addEventListener('keydown', key)
  locate()
  frame = requestAnimationFrame(tick)
}
