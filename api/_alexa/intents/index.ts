/**
 * Every voice command Basil understands. To add a feature later (dinner, pantry,
 * household tasks, reminders), write a new file next to shopping.ts and list its
 * intents here; the request checks in handler.ts apply to all of them automatically.
 */
import { ask, say } from '../response.js'
import { shoppingIntents } from './shopping.js'
import type { IntentHandler } from './types.js'

const HELP = 'You can say, add milk and eggs, or, add paper towels to my list. What would you like to add?'

export const intents: Record<string, IntentHandler> = {
  ...shoppingIntents,
  'AMAZON.HelpIntent': async () => ask(HELP, 'What would you like to add?'),
  'AMAZON.FallbackIntent': async () => ask('Sorry, I didn’t catch that. You can say, add milk and eggs.', 'What would you like to add?'),
  'AMAZON.StopIntent': async () => say('Okay.'),
  'AMAZON.CancelIntent': async () => say('Okay.'),
  'AMAZON.NavigateHomeIntent': async () => say('Okay.'),
}

export const LAUNCH_PROMPT = 'Basil here. What should I add to your shopping list?'
