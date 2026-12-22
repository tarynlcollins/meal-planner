import { useCallback, useEffect, useState } from 'react'
import { addDays, displacedDay, planRepo, today, type PlanEntry } from './planRepo'

const START_KEY = 'basil.planStart'

/** The 7-day window the planner and shopping list are looking at (starts today by default). */
export function usePlanStart(): [string, (s: string) => void] {
  const [start, setStartState] = useState(() => {
    try {
      const saved = localStorage.getItem(START_KEY)
      if (saved && saved >= addDays(today(), -6) && saved <= today()) return saved
    } catch {
      /* private mode */
    }
    return today()
  })
  const setStart = (s: string) => {
    setStartState(s)
    try {
      localStorage.setItem(START_KEY, s)
    } catch {
      /* ignore */
    }
  }
  return [start, setStart]
}

export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i))

/** `before` also loads that many days ahead of the week, so meals you didn't get to can be moved forward. */
export function usePlan(start: string, before = 0) {
  const from = addDays(start, -before)
  const end = addDays(start, 6)
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [cur, recent] = await Promise.all([planRepo.range(from, end), planRepo.range(addDays(start, -14), addDays(start, -1))])
      setEntries(cur)
      setRecentIds(new Set(recent.map((e) => e.recipeId)))
      setError('')
    } catch (e: any) {
      setError(e?.message ?? String(e))
      setEntries([])
    }
  }, [start, from, end])

  useEffect(() => {
    setEntries(null)
    load()
  }, [load])

  const add = async (day: string, recipeId: string) => {
    const e = await planRepo.add({ day, slot: 'dinner', recipeId })
    setEntries((p) => [...(p ?? []), e])
  }
  const replace = async (entry: PlanEntry, recipeId: string) => {
    const next = { ...entry, recipeId, servings: undefined }
    setEntries((p) => p?.map((x) => (x.id === entry.id ? next : x)) ?? null)
    await planRepo.update(next)
  }
  const setServings = async (entry: PlanEntry, servings: number) => {
    const next = { ...entry, servings }
    setEntries((p) => p?.map((x) => (x.id === entry.id ? next : x)) ?? null)
    await planRepo.update(next)
  }
  /** Move a meal to another day. If that day has one, it moves too (see displacedDay). Returns where it went. */
  const moveTo = async (entry: PlanEntry, day: string, other?: PlanEntry) => {
    if (entry.day === day) return null
    const a = { ...entry, day }
    const b = other ? { ...other, day: await displacedDay(entry, day) } : null
    setEntries((p) => p?.map((x) => (x.id === a.id ? a : b && x.id === b.id ? b : x)) ?? null)
    // the displaced meal first, so a dropped connection can't leave two on one night
    if (b) await planRepo.update(b)
    await planRepo.update(a)
    return b
  }
  const remove = async (entry: PlanEntry) => {
    setEntries((p) => p?.filter((x) => x.id !== entry.id) ?? null)
    await planRepo.remove(entry.id)
  }
  return { entries, recentIds, error, add, replace, moveTo, remove, setServings, reload: load }
}
