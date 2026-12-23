/** Settings are optional. Storage can be blocked or full, including on writes. */
type Store = 'localStorage' | 'sessionStorage';

export function readSetting(key: string, store: Store = 'localStorage') {
  try {
    return window[store].getItem(key);
  } catch {
    return null;
  }
}

export function saveSetting(key: string, value: string, store: Store = 'localStorage') {
  try {
    window[store].setItem(key, value);
  } catch {
    // Keep the in-memory selection for the rest of this session.
  }
}

export function consumeSession(key: string) {
  try {
    const value = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    return value;
  } catch {
    return null;
  }
}
