/**
 * Who may use Basil through Alexa. Every Amazon account gets its own Alexa user id,
 * even within one Amazon Household, so only ids Taryn has approved in the app
 * (Settings > Alexa) get in. Any other account is turned away and shows up in the app
 * as a request she can allow or block. Nothing is added for an account that isn't allowed.
 */
import type { BasilStore } from './db.js'

export const ACCESS_KEY = 'alexaAccess'

export interface AlexaAccount { userId: string; at: string; label?: string }
export interface AlexaAccess { allowed?: AlexaAccount[]; pending?: AlexaAccount[]; blocked?: AlexaAccount[] }

export type AccessResult = 'allowed' | 'pending' | 'blocked'

export async function checkAccess(store: BasilStore, userId: string | undefined, now = new Date()): Promise<AccessResult> {
  if (!userId) return 'blocked'
  const access = (await store.getKv<AlexaAccess>(ACCESS_KEY)) ?? {}
  if (access.allowed?.some((a) => a.userId === userId)) return 'allowed'
  if (access.blocked?.some((a) => a.userId === userId)) return 'blocked'
  // Remember the request so it can be approved in the app (keep only the latest few).
  const pending = (access.pending ?? []).filter((a) => a.userId !== userId)
  pending.unshift({ userId, at: now.toISOString() })
  await store.setKv<AlexaAccess>(ACCESS_KEY, { ...access, pending: pending.slice(0, 5) })
  return 'pending'
}
