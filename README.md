# Basil 🌿

A personal meal planner: recipes, meal plans and shopping lists.
Works on desktop and phone, and can be installed to the home screen.

## Run it on a computer
```bash
npm install
npm run dev
```
Open the link it prints. With no settings it runs in **demo mode**: recipes are
saved only in that browser, which is handy for trying things out.

## Going live (one-time setup)
1. **Supabase** (free database, login and photo storage): create a project at
   supabase.com, open *SQL Editor*, paste `supabase/migrations/001_recipes.sql`, run it.
   Under *Authentication > Users* add your own user (email + password), then under
   *Authentication > Sign In / Providers* turn **off** "Allow new users to sign up"
   so nobody else can make an account.
2. **Vercel** (free hosting): import this GitHub repo, and add two environment
   variables from Supabase *Project Settings > API*:
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (and optionally `VITE_OWNER_NAME`).
3. Open the site on your phone and choose **Add to Home Screen**.

## Adding recipes
- **Paste a link** from any recipe site: the server function `api/import-url.ts`
  reads the page's schema.org recipe data. On Android you can also *Share* a page to Basil.
- **Plan to Eat**: Account › Export Recipes, then choose that CSV on the Add screen.
  Recipes tagged "Delete?" start unticked, and re-importing skips ones already there.
- Photos are copied into your own storage (`api/fetch-image.ts`) so they keep working.

## Building blocks
- React + TypeScript, built with Vite, installable via `vite-plugin-pwa`
- Supabase for data, login and photos (`src/lib/repo.ts`)
- Ingredient parser with tests: `npm test`

See `docs/data-model.md` for how the data is shaped for the later steps
(imports, cooking mode, planner, per-store shopping lists, auto-planning, discovery).
