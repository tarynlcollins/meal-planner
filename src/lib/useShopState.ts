import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, planRepo, today } from './planRepo'
import { fromLegacy, SHOP_LIST_KV, tidy, type ShopState } from './shopState'

type Change = (s: ShopState) => ShopState

/** Changes not saved yet. Kept outside the page so they survive moving around the app. */
let pending: Change[] = []

async function loadSaved(): Promise<ShopState> {
  const saved = await planRepo.getKv<ShopState>(SHOP_LIST_KV)
  if (saved) return saved
  // first time: bring over the old one-per-week lists
  const rows = [...(await planRepo.listKv('extras:')), ...(await planRepo.listKv('checked:'))]
  const starts = rows.map((r) => r.key.split(':')[1]).sort()
  const plan = starts.length ? await planRepo.range(starts[0], addDays(starts[starts.length - 1], 6)) : []
  const list = fromLegacy(rows, plan)
  await planRepo.setKv(SHOP_LIST_KV, list)
  return list
}

/**
 * The saved shopping list. null until it has really loaded, so a bad connection never looks like
 * an empty list. Every change is applied to the latest saved copy (another device may have changed
 * it) and is kept and retried if the connection drops.
 */
export function useShopState() {
  const [state, setState] = useState<ShopState | null>(null)
  const [offline, setOffline] = useState(false)
  const busy = useRef(false)

  const sync = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    try {
      do {
        const batch = [...pending]
        const latest = await loadSaved()
        const next = batch.reduce((s, c) => c(s), latest)
        if (batch.length) await planRepo.setKv(SHOP_LIST_KV, tidy(next, today()))
        pending = pending.filter((c) => !batch.includes(c))
        setState(pending.reduce((s, c) => c(s), next))
      } while (pending.length)
      setOffline(false)
    } catch {
      setOffline(true)
    } finally {
      busy.current = false
    }
  }, [])

  useEffect(() => {
    sync()
    const again = () => { if (document.visibilityState === 'visible') sync() }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', again)
    return () => {
      window.removeEventListener('online', again)
      document.removeEventListener('visibilitychange', again)
    }
  }, [sync])
  useEffect(() => {
    if (!offline) return
    const t = setInterval(sync, 5000)
    return () => clearInterval(t)
  }, [offline, sync])

  const update = useCallback((change: Change) => {
    pending.push(change)
    setState((s) => (s ? change(s) : s))
    sync()
  }, [sync])

  return { state, update, offline }
}
