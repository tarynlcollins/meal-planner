import { useEffect, useState } from 'react'
import { planRepo } from './planRepo'

/** Small helper: a value kept in the database (kv table), loaded once. */
export function useKv<T>(key: string, initial: T): [T, (v: T) => void, boolean] {
  const [value, setValue] = useState<T>(initial)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    setReady(false)
    planRepo.getKv<T>(key).then((v) => {
      setValue(v ?? initial)
      setReady(true)
    }).catch(() => setReady(true))
  }, [key])
  const save = (v: T) => {
    setValue(v)
    planRepo.setKv(key, v).catch(() => {})
  }
  return [value, save, ready]
}

