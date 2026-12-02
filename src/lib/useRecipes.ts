import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { repo } from './repo'
import { copyOutsidePhotos } from './importer'
import type { Recipe, RecipeDraft } from './types'

// A tiny shared store so every screen sees the same recipe list.
let cache: Recipe[] | null = null
let loading: Promise<void> | null = null
let lastError: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

function load(force = false) {
  if (loading && !force) return loading
  loading = repo
    .list()
    .then((list) => {
      cache = list
      lastError = null
      copyOutsidePhotos(list, async (id, photoUrl) => {
        const r = cache?.find((x) => x.id === id)
        if (!r) return
        const saved = await repo.save({ ...r, photoUrl })
        cache = cache?.map((x) => (x.id === id ? { ...saved, updatedAt: r.updatedAt } : x)) ?? null
        emit()
      })
    })
    .catch((e) => {
      lastError = e?.message ?? String(e)
    })
    .finally(emit)
  return loading
}

export function useRecipes() {
  const recipes = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => cache,
  )
  useEffect(() => {
    if (!cache) load()
  }, [])
  return { recipes, error: lastError, reload: () => load(true) }
}

export function useRecipe(id: string | undefined) {
  const { recipes } = useRecipes()
  const fromCache = recipes?.find((r) => r.id === id)
  const [fetched, setFetched] = useState<Recipe | null | undefined>(undefined)
  useEffect(() => {
    if (!id || fromCache || recipes === null) return
    repo.get(id).then((r) => setFetched(r ?? null))
  }, [id, fromCache, recipes])
  return fromCache ?? fetched
}

export function useRecipeActions() {
  const save = useCallback(async (draft: RecipeDraft) => {
    const saved = await repo.save(draft)
    cache = cache ? [saved, ...cache.filter((r) => r.id !== saved.id)] : [saved]
    emit()
    return saved
  }, [])
  const remove = useCallback(async (id: string) => {
    await repo.remove(id)
    cache = cache?.filter((r) => r.id !== id) ?? null
    emit()
  }, [])
  /** Small updates (favorite, rating) keep the card in its place. */
  const patch = useCallback(async (r: Recipe, changes: Partial<Recipe>) => {
    const next = { ...r, ...changes }
    cache = cache?.map((x) => (x.id === r.id ? next : x)) ?? null
    emit()
    const saved = await repo.save(next)
    cache = cache?.map((x) => (x.id === r.id ? { ...saved, updatedAt: r.updatedAt } : x)) ?? null
    emit()
  }, [])
  return { save, remove, patch }
}
