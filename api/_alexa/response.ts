/** Small helpers for Alexa's reply format. */
export interface AlexaReply {
  version: '1.0'
  sessionAttributes?: Record<string, unknown>
  response: {
    outputSpeech?: { type: 'PlainText'; text: string }
    reprompt?: { outputSpeech: { type: 'PlainText'; text: string } }
    card?: { type: 'Simple'; title: string; content: string }
    shouldEndSession?: boolean
  }
}

/** Say something and finish. A card with the same text shows in the Alexa app and on Echo Show screens. */
export const say = (text: string, cardTitle = 'Basil'): AlexaReply => ({
  version: '1.0',
  response: { outputSpeech: { type: 'PlainText', text }, card: { type: 'Simple', title: cardTitle, content: text }, shouldEndSession: true },
})

/** Say something and wait for an answer. */
export const ask = (text: string, reprompt = text): AlexaReply => ({
  version: '1.0',
  response: { outputSpeech: { type: 'PlainText', text }, reprompt: { outputSpeech: { type: 'PlainText', text: reprompt } }, shouldEndSession: false },
})

/** No speech (used when a session ends). */
export const silent = (): AlexaReply => ({ version: '1.0', response: {} })
