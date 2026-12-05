/**
 * "Kids' menu" lock for this device. While it's on, Basil only shows the kids'
 * menu, whatever page is opened, until a grown-up answers the check.
 */
const KEY = 'basil.kidLock'

export function isKidLocked(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}
export function setKidLock(on: boolean) {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {}
}
