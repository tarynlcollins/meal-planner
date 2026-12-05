import type { KidItem } from '../lib/family'

/** A kids' menu item's picture: your photo if you added one, otherwise its emoji. */
export function KidPic({ item, className }: { item: Pick<KidItem, 'emoji' | 'photoUrl'>; className?: string }) {
  if (item.photoUrl) return <img className={`kid-pic-img ${className ?? ''}`} src={item.photoUrl} alt="" />
  return <span className={className}>{item.emoji}</span>
}
