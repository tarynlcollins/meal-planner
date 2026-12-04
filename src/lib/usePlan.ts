import { useCallback, useEffect, useState } from 'react'
import { addDays, planRepo, today, type PlanEntry } from './planRepo'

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

export function usePlan(start: string) {
  const end = addDays(start, 6)
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [recentIds, setRecentIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      const [cur, recent] = await Promise.all([planRepo.range(start, end), planRepo.range(addDays(start, -14), addDays(start, -1))])
      setEntries(cur)
      setRecentIds(new Set(recent.map((e) => e.recipeId)))
      setError('')
    } catch (e: any) {
      setError(e?.message ?? String(e))
      setEntries([])
    }
  }, [start, end])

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
  /** Move a meal to another day; if that day already has one, the two trade places. */
  const moveTo = async (entry: PlanEntry, day: string, other?: PlanEntry) => {
    if (entry.day === day) return
    const a = { ...entry, day }
    const b = other ? { ...other, day: entry.day } : null
    setEntries((p) => p?.map((x) => (x.id === a.id ? a : b && x.id === b.id ? b : x)) ?? null)
    await planRepo.update(a)
    if (b) await planRepo.update(b)
  }
  const remove = async (entry: PlanEntry) => {
    setEntries((p) => p?.filter((x) => x.id !== entry.id) ?? null)
    await planRepo.remove(entry.id)
  }
  return { entries, recentIds, error, add, replace, moveTo, remove, setServings, reload: load }
}
