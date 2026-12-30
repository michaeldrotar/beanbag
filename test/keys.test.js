import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sharedKey } from '../src/keys.js'

/** A press on an element that matches this selector. */
const press = (code, on = 'button', more = {}) => ({
  code, repeat: false, metaKey: false, ctrlKey: false, altKey: false, kept: false, preventDefault() { this.kept = true },
  composedPath: () => [{ closest: (list) => list.split(/, (?![^(]*\))/).includes(on) ? {} : null }], ...more,
})

test('M mutes and Esc opens the menu', () => {
  assert.equal(sharedKey(press('KeyM')), 'mute')
  assert.equal(sharedKey(press('Escape')), 'menu')
  assert.equal(sharedKey(press('KeyN')), null)
})
test('an M that is typed is only a letter, and Esc still leaves the field', () => {
  for (const field of ['textarea', 'select', '[contenteditable]']) {
    assert.equal(sharedKey(press('KeyM', field)), null)
    assert.equal(sharedKey(press('Escape', field)), 'menu')
  }
})
test('shortcuts belong to the browser', () => {
  for (const key of ['metaKey', 'ctrlKey', 'altKey']) for (const code of ['KeyM', 'Escape']) assert.equal(sharedKey(press(code, 'button', { [key]: true })), null)
})
test('a key that is held counts once, and Esc does not close what it has just opened', () => {
  const held = press('Escape', 'button', { repeat: true })
  assert.deepEqual([sharedKey(held), held.kept], [null, true])
  assert.equal(sharedKey(press('KeyM', 'button', { repeat: true })), null)
})
