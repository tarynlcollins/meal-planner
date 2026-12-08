import { describe, expect, it } from 'vitest'
import { parseSpokenItems, sayList } from './voiceItems'

describe('parseSpokenItems', () => {
  it('handles a single item', () => {
    expect(parseSpokenItems('milk')).toEqual(['milk'])
    expect(parseSpokenItems('some paper towels')).toEqual(['paper towels'])
    expect(parseSpokenItems('a dozen eggs')).toEqual(['dozen eggs'])
  })
  it('splits several items', () => {
    expect(parseSpokenItems('milk and eggs')).toEqual(['milk', 'eggs'])
    expect(parseSpokenItems('milk, eggs, and bread')).toEqual(['milk', 'eggs', 'bread'])
    expect(parseSpokenItems('bananas plus some apples & yogurt')).toEqual(['bananas', 'apples', 'yogurt'])
  })
  it('keeps foods with "and" in their name together', () => {
    expect(parseSpokenItems('mac and cheese and half and half')).toEqual(['mac and cheese', 'half and half'])
    expect(parseSpokenItems('half & half, eggs')).toEqual(['half and half', 'eggs'])
  })
  it('drops "to my shopping list" and repeats', () => {
    expect(parseSpokenItems('butter to my shopping list')).toEqual(['butter'])
    expect(parseSpokenItems('eggs and butter to the list')).toEqual(['eggs', 'butter'])
    expect(parseSpokenItems('milk and milk')).toEqual(['milk'])
  })
  it('returns nothing for empty speech', () => {
    expect(parseSpokenItems('')).toEqual([])
    expect(parseSpokenItems(undefined)).toEqual([])
    expect(parseSpokenItems('please')).toEqual([])
  })
})

describe('sayList', () => {
  it('reads naturally', () => {
    expect(sayList(['milk'])).toBe('milk')
    expect(sayList(['milk', 'eggs'])).toBe('milk and eggs')
    expect(sayList(['milk', 'eggs', 'bread'])).toBe('milk, eggs and bread')
  })
})
