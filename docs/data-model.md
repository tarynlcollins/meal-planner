# Data model and roadmap

Basil keeps each recipe as one JSON document (`src/lib/types.ts`), with a few
fields copied into real columns so the database can sort and filter.

## Why ingredients are structured
Every ingredient line is parsed into `qty`, `qtyMax`, `unit`, `name`, `note`
(`src/lib/ingredients.ts`) and the original text is kept in `raw`. That powers:

- **Servings scaling** (now).
- **Cooking mode (step 3):** match ingredient names inside step text and insert
  the amount automatically ("add pepper" -> "add ¼ tsp pepper").
- **Shopping list (step 4):** add up the same `name`+`unit` across recipes.

## Planned tables
| Step | Table | Purpose |
|---|---|---|
| 4 | `meal_plan` (date, slot, recipe_id, servings) | drag-and-drop calendar |
| 4 | `shopping_items` (name, qty, unit, aisle, store, checked, from_recipes) | the list |
| 4 | `item_prefs` (name -> store, aisle) | learns Albertsons vs Costco for each item; updated whenever an item is moved between store lists |
| 5 | `cook_log` (recipe_id, cooked_at, rating) | variety rules, "haven't had in a while" |
| 6 | `discover_feed` (url, title, photo, score, dismissed) | Pinterest-style ideas ranked by taste |

## Imports (step 2)
- Plan to Eat export: map each recipe to `source: 'plantoeat'` with its id in `externalId`, so re-importing never duplicates.
- Recipe link: a small server function fetches the page and reads its
  schema.org Recipe data (almost every recipe site has it).
