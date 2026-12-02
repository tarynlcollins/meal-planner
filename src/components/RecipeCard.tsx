import { Link } from 'react-router-dom'
import type { Recipe } from '../lib/types'
import { formatMinutes, totalTime } from '../lib/types'
import { Icon } from './Icon'
import { Photo } from './Photo'

export function RecipeCard({ recipe, onToggleFavorite }: { recipe: Recipe; onToggleFavorite: (r: Recipe) => void }) {
  const t = totalTime(recipe)
  return (
    <Link to={`/recipes/${recipe.id}`} className="card">
      <div className="card-photo">
        <Photo src={recipe.photoUrl} title={recipe.title} />
        <button
          className={`heart ${recipe.favorite ? 'on' : ''}`}
          aria-label={recipe.favorite ? 'Remove from favorites' : 'Add to favorites'}
          onClick={(e) => {
            e.preventDefault()
            onToggleFavorite(recipe)
          }}
        >
          <Icon name="heart" size={18} fill={recipe.favorite} />
        </button>
      </div>
      <div className="card-body">
        <h3>{recipe.title}</h3>
        <div className="card-meta">
          {t ? (
            <span><Icon name="clock" size={14} /> {formatMinutes(t)}</span>
          ) : null}
          {recipe.rating ? (
            <span className="stars-mini"><Icon name="star" size={14} fill /> {recipe.rating}</span>
          ) : null}
        </div>
      </div>
    </Link>
  )
}
