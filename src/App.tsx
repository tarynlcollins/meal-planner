import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Icon } from './components/Icon'
import { useSession } from './lib/auth'
import { isDemo, supabase } from './lib/supabase'
import Library from './pages/Library'
import RecipeView from './pages/RecipeView'
import RecipeEdit from './pages/RecipeEdit'
import Login from './pages/Login'
import AddRecipe from './pages/AddRecipe'
import Plan from './pages/Plan'
import Shop from './pages/Shop'
import Cook from './pages/Cook'
import Discover from './pages/Discover'
import Staples from './pages/Staples'
import AlexaSettings from './pages/AlexaSettings'

const NAV = [
  { to: '/', icon: 'calendar', label: 'Plan', end: true },
  { to: '/recipes', icon: 'book', label: 'Recipes', end: false },
  { to: '/shop', icon: 'cart', label: 'Shop' },
  { to: '/staples', icon: 'list', label: 'Staples' },
  { to: '/discover', icon: 'sparkle', label: 'Discover' },
]

export default function App() {
  const session = useSession()
  const loc = useLocation()
  if (session === undefined) return <div className="splash"><img src="/icon.svg" alt="" width={56} /></div>
  if (!isDemo && !session) return <Login />

  // Cooking mode takes over the whole screen
  if (/^\/recipes\/[^/]+\/cook$/.test(loc.pathname))
    return <Routes><Route path="/recipes/:id/cook" element={<Cook />} /></Routes>

  // Full-screen pages hide the bottom bar on phones
  const immersive = /^\/(recipes\/.+|add)/.test(loc.pathname)

  return (
    <div className={`shell ${immersive ? 'immersive' : ''}`}>
      <aside className="sidebar">
        <Link to="/" className="brand" aria-label="Basil home"><img src="/icon.svg" alt="" width={36} height={36} /> Basil</Link>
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
          <Route path="/" element={<Plan />} />
          <Route path="/recipes" element={<Library />} />
          <Route path="/add" element={<AddRecipe />} />
          <Route path="/recipes/new" element={<RecipeEdit />} />
          <Route path="/recipes/:id" element={<RecipeView />} />
          <Route path="/recipes/:id/edit" element={<RecipeEdit />} />
          <Route path="/plan" element={<Navigate to="/" replace />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/staples" element={<Staples />} />
          <Route path="/discover" element={<Discover />} />
          <Route path="/settings/alexa" element={<AlexaSettings />} />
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
