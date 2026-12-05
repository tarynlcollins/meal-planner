import { useCallback, useEffect, useMemo, useState } from 'react'
import { DISH_COLORS, orderKey, type Dish, type FamilySetup, type KidOrder } from './family'
import { planRepo, today } from './planRepo'
import { useKv } from './useKv'
import { useRecipes } from './useRecipes'
import type { Recipe } from './types'

const EMPTY: FamilySetup = { kids: [], menu: [] }

export function useFamilySetup() {
  const [setup, save, ready] = useKv<FamilySetup>('family', EMPTY)
  return { setup: { kids: setup.kids ?? [], menu: setup.menu ?? [] }, save, ready }
}

/** Tonight's kids' orders, checked every few seconds so new ones pop in. */
export function useKidOrders(kidIds: string[], pollMs = 5000) {
  const [orders, setOrders] = useState<Record<string, KidOrder>>({})
  const ids = kidIds.join(',')
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const load = useCallback(async () => {
    const day = today()
    const list = await Promise.all(kidIds.map((id) => planRepo.getKv<KidOrder>(orderKey(id)).catch(() => undefined)))
    const next: Record<string, KidOrder> = {}
    kidIds.forEach((id, i) => {
      const o = list[i]
      if (o && o.day === day && o.recipeId) next[id] = o
    })
    setOrders(next)
    setLoadedFor(ids)
  }, [ids])
  useEffect(() => {
    load()
    if (!pollMs) return
    const t = setInterval(() => document.visibilityState === 'visible' && load(), pollMs)
    return () => clearInterval(t)
  }, [load, pollMs])
  const setOrder = async (kidId: string, recipeId: string | null) => {
    const o: KidOrder = recipeId ? { recipeId, day: today(), at: new Date().toISOString() } : { recipeId: '', day: '', at: new Date().toISOString() }
    setOrders((p) => {
      const n = { ...p }
      if (recipeId) n[kidId] = o
      else delete n[kidId]
      return n
    })
    await planRepo.setKv(orderKey(kidId), o)
  }
  return { orders, setOrder, reload: load, loaded: loadedFor === ids }
}

/** What you've changed about tonight on this device: dishes added or left out, and what's checked off. */
export interface Tonight {
  day: string
  extra: string[]
  skip: string[]
  pulled: string[]
  done: string[]
  /** kitchen timers started from "bake 25 minutes" style steps */
  timers: { key: string; label: string; color: string; endsAt: number }[]
}
const TONIGHT_KEY = 'basil.family.tonight'
const fresh = (): Tonight => ({ day: today(), extra: [], skip: [], pulled: [], done: [], timers: [] })

function loadTonight(): Tonight {
  try {
    const t = JSON.parse(localStorage.getItem(TONIGHT_KEY) ?? '')
    if (t && t.day === today()) return { ...fresh(), ...t }
  } catch {}
  return fresh()
}

export function useTonight(): [Tonight, (f: (t: Tonight) => Tonight) => void] {
  const [t, setT] = useState<Tonight>(loadTonight)
  useEffect(() => {
    try { localStorage.setItem(TONIGHT_KEY, JSON.stringify(t)) } catch {}
  }, [t])
  return [t, setT]
}

/** Your planned dinner for tonight (from the Plan page), if any. */
export function usePlannedTonight() {
  const [entry, setEntry] = useState<{ recipeId: string; servings?: number } | null | undefined>(undefined)
  useEffect(() => {
    const d = today()
    planRepo.range(d, d).then((l) => setEntry(l.find((e) => e.slot === 'dinner') ?? null)).catch(() => setEntry(null))
  }, [])
  return entry
}

/** Everything going on the line tonight. Same recipe ordered twice is cooked once. */
export function useTonightDishes(tonight: Tonight, pollMs = 5000) {
  const { recipes } = useRecipes()
  const { setup, save: saveSetup, ready } = useFamilySetup()
  const { orders, setOrder, loaded } = useKidOrders(setup.kids.map((k) => k.id), pollMs)
  const planned = usePlannedTonight()
  const dishes = useMemo(() => {
    if (!recipes) return null
    const byId = new Map(recipes.map((r) => [r.id, r]))
    const list: { recipe: Recipe; factor: number; forWho: string[]; mine?: boolean }[] = []
    const add = (id: string, who: string, factor = 1) => {
      if (tonight.skip.includes(id)) return
      const r = byId.get(id)
      if (!r) return
      const have = list.find((d) => d.recipe.id === id)
      if (have) { if (!have.forWho.includes(who)) have.forWho.push(who) }
      else list.push({ recipe: r, factor, forWho: [who] })
    }
    if (planned) {
      const r = byId.get(planned.recipeId)
      add(planned.recipeId, 'You', planned.servings && r?.servings ? planned.servings / r.servings : 1)
    }
    for (const k of setup.kids) if (orders[k.id]) add(orders[k.id].recipeId, k.name)
    for (const id of tonight.extra) add(id, 'everyone')
    return list.map((d, i): Dish => ({ ...d, color: DISH_COLORS[i % DISH_COLORS.length] }))
  }, [recipes, planned, orders, setup.kids, tonight.skip, tonight.extra])
  return { dishes, loading: !recipes || !ready || !loaded || planned === undefined, planned, orders, setOrder, setup, saveSetup, recipes }
}

/** Start tonight over (after dinner's done). */
export function clearTonight() {
  try { localStorage.removeItem(TONIGHT_KEY) } catch {}
}
