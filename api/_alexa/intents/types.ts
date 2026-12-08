import type { BasilStore } from '../db.js'
import type { AlexaReply } from '../response.js'

export interface IntentContext {
  store: BasilStore
  /** A slot's spoken value, if any. */
  slot(name: string): string | undefined
  now: Date
  /** Today's date (yyyy-mm-dd) in Taryn's time zone. */
  today: string
  addDays(day: string, n: number): string
}

export type IntentHandler = (ctx: IntentContext) => Promise<AlexaReply>
