const FIELDS = 'input:not([type=range], [type=checkbox]), textarea, select, [contenteditable]'

/** @type {typeof import('./keys.d.ts').sharedKey} */
export function sharedKey(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return null
  if (event.code === 'Escape') {
    if (!event.repeat) return 'menu'
    event.preventDefault()
  } else if (event.code === 'KeyM' && !event.repeat) {
    // The first of these is the field itself, also inside a web component.
    const at = /** @type {Element | undefined} */ (event.composedPath()[0])
    if (!at?.closest?.(FIELDS)) return 'mute'
  }
  return null
}
