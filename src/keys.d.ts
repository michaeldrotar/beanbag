/**
 * What a key press means in every game: M mutes or unmutes, and Esc opens pause or settings, or closes what is open.
 * Anything else is null, and so are shortcuts, a key that is held down, and an M that is typed in a field.
 * A held Esc is also kept from the browser, which would close the dialog that it has just opened.
 */
export function sharedKey(event: KeyboardEvent): 'mute' | 'menu' | null
