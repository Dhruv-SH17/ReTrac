export const route = $state({ path: location.pathname })
addEventListener('popstate', () => (route.path = location.pathname))

export function go(path: string) {
  history.pushState(null, '', path)
  route.path = location.pathname
  scrollTo(0, 0)
}

/** Click handler for in-app links; leaves new-tab clicks alone. */
export function follow(event: MouseEvent) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return
  event.preventDefault()
  go((event.currentTarget as HTMLAnchorElement).pathname)
}
