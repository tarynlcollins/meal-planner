import { NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Icon } from './components/Icon'
import { useSession } from './lib/auth'
import { isDemo, supabase } from './lib/supabase'
import Library from './pages/Library'
import RecipeView from './pages/RecipeView'
import RecipeEdit from './pages/RecipeEdit'
import ComingSoon from './pages/ComingSoon'
import Login from './pages/Login'
import AddRecipe from './pages/AddRecipe'

const NAV = [
  { to: '/', icon: 'book', label: 'Recipes', end: true },
  { to: '/plan', icon: 'calendar', label: 'Plan' },
  { to: '/shop', icon: 'cart', label: 'Shop' },
  { to: '/discover', icon: 'sparkle', label: 'Discover' },
]

export default function App() {
  const session = useSession()
  const loc = useLocation()
  if (session === undefined) return <div className="splash"><img src="/icon.svg" alt="" width={56} /></div>
  if (!isDemo && !session) return <Login />

  // Full-screen pages hide the bottom bar on phones
  const immersive = /^\/(recipes\/.+|add)/.test(loc.pathname)

  return (
    <div className={`shell ${immersive ? 'immersive' : ''}`}>
      <aside className="sidebar">
        <div className="brand"><img src="/icon.svg" alt="" width={36} height={36} /> Basil</div>
        <nav>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="side-link">
              <Icon name={n.icon} /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="side-foot">
          {isDemo ? (
            <p className="demo-note">Demo mode: recipes are saved in this browser only.</p>
          ) : (
            <button className="side-link" onClick={() => supabase!.auth.signOut()}><Icon name="logout" /> Sign out</button>
          )}
        </div>
      </aside>

      <main>
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/add" element={<AddRecipe />} />
          <Route path="/recipes/new" element={<RecipeEdit />} />
          <Route path="/recipes/:id" element={<RecipeView />} />
          <Route path="/recipes/:id/edit" element={<RecipeEdit />} />
          <Route path="/plan" element={<ComingSoon emoji="🗓️" title="Meal planner" text="Drag recipes onto a calendar, and let Basil plan your week around variety and the weather." />} />
          <Route path="/shop" element={<ComingSoon emoji="🛒" title="Shopping lists" text="One tidy list per store, Albertsons and Costco, with amounts combined and sorted by aisle." />} />
          <Route path="/discover" element={<ComingSoon emoji="✨" title="Discover" text="New recipe ideas picked from what you love to cook." />} />
          <Route path="*" element={<Library />} />
        </Routes>
      </main>

      <nav className="tabbar">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="tab">
            <Icon name={n.icon} size={22} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
