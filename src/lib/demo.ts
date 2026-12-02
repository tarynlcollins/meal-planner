import type { Course, Recipe } from './types'
import { newId } from './types'
import { parseIngredientBlock, parseStepBlock } from './ingredients'

const U = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`

type Seed = [title: string, photo: string, course: Course, prep: number, cook: number, servings: number, rating: number, tags: string[], ingredients: string, steps: string]

const SEEDS: Seed[] = [
  ['Lemon Herb Salmon', U('1467003909585-2f8a72700288'), 'dinner', 10, 15, 4, 5, ['fish', 'quick'],
    '4 salmon fillets\n2 tbsp olive oil\n1 lemon, sliced\n3 cloves garlic, minced\n1 tsp dried dill\n1/2 tsp salt\n1/4 tsp black pepper',
    'Heat the oven to 400°F and line a baking sheet.\nPlace the salmon on the sheet and drizzle with olive oil.\nSprinkle with garlic, dill, salt and pepper, then top with lemon slices.\nBake until the salmon flakes easily, 12 to 15 minutes.'],
  ['Rainbow Power Bowl', U('1512621776951-a57141f2eefd'), 'lunch', 15, 0, 2, 4, ['vegetarian', 'meal prep'],
    'Bowl:\n1 cup cooked quinoa\n1 cup chickpeas, rinsed\n1 avocado, sliced\n1 cup cherry tomatoes, halved\n2 cups baby spinach\n\nDressing:\n3 tbsp tahini\n1 tbsp lemon juice\n1 tsp maple syrup\n2 tbsp water',
    'Whisk the tahini, lemon juice, maple syrup and water until smooth.\nDivide the spinach and quinoa between two bowls.\nTop with chickpeas, tomatoes and avocado.\nDrizzle with the dressing.'],
  ['Fluffy Buttermilk Pancakes', U('1567620905732-2d1ec7ab7445'), 'breakfast', 10, 15, 4, 5, ['weekend', 'kid friendly'],
    '2 cups all-purpose flour\n2 tbsp sugar\n2 tsp baking powder\n1/2 tsp baking soda\n1/2 tsp salt\n2 cups buttermilk\n2 large eggs\n3 tbsp butter, melted',
    'Whisk the flour, sugar, baking powder, baking soda and salt in a large bowl.\nIn another bowl whisk the buttermilk, eggs and melted butter.\nPour the wet into the dry and stir until just combined.\nCook 1/4 cup portions on a buttered griddle until bubbles form, then flip.'],
  ['Margherita Flatbread Pizza', U('1565299624946-b28f40a0ae38'), 'dinner', 10, 12, 2, 4, ['vegetarian', 'quick'],
    '2 naan flatbreads\n1/2 cup marinara sauce\n4 oz fresh mozzarella, sliced\n1 cup cherry tomatoes, halved\n1 tbsp olive oil\nfresh basil, for serving',
    'Heat the oven to 450°F.\nSpread the marinara over the flatbreads.\nTop with mozzarella and tomatoes and drizzle with olive oil.\nBake until bubbly, about 10 to 12 minutes, then top with basil.'],
  ['Garlic Butter Shrimp Pasta', U('1473093295043-cdd812d0e601'), 'dinner', 10, 15, 4, 0, ['pasta'],
    '12 oz spaghetti\n1 lb shrimp, peeled and deveined\n4 tbsp butter\n5 cloves garlic, minced\n1/4 tsp red pepper flakes\n1/2 cup parmesan, grated\n2 tbsp parsley, chopped\nsalt to taste',
    'Cook the spaghetti in salted water, saving 1/2 cup pasta water.\nMelt the butter in a skillet and cook the garlic and red pepper flakes for 1 minute.\nAdd the shrimp and cook until pink, 2 to 3 minutes per side.\nToss in the pasta, parmesan and a splash of pasta water.\nSeason with salt and finish with parsley.'],
  ['Grilled Chicken Skewers', U('1555939594-58d7cb561ad1'), 'dinner', 20, 12, 4, 4, ['grill', 'summer'],
    '2 lb chicken breast, cubed\n1/4 cup olive oil\n2 tbsp lemon juice\n2 cloves garlic, minced\n1 tsp smoked paprika\n1 tsp cumin\n1 tsp salt\n1 red onion, cut into chunks\n2 bell peppers, cut into chunks',
    'Mix the olive oil, lemon juice, garlic, paprika, cumin and salt.\nToss the chicken in the marinade and rest for at least 15 minutes.\nThread chicken, onion and peppers onto skewers.\nGrill over medium-high heat, turning, until cooked through, 10 to 12 minutes.'],
  ['Green Goddess Salad', U('1540189549336-e6e99c3679fe'), 'side', 15, 0, 4, 3, ['vegetarian', 'quick'],
    '1 head romaine, chopped\n1 cucumber, diced\n1 avocado, diced\n1/2 cup Greek yogurt\n1/2 cup fresh herbs\n1 tbsp lemon juice\n1 clove garlic\n1/4 tsp salt',
    'Blend the yogurt, herbs, lemon juice, garlic and salt until smooth.\nToss the romaine, cucumber and avocado together.\nAdd the dressing and toss again just before serving.'],
  ['Sheet Pan Steak & Veggies', U('1504674900247-0877df9cc836'), 'dinner', 15, 20, 4, 5, ['sheet pan'],
    '1 1/2 lb sirloin steak, cubed\n1 lb baby potatoes, halved\n2 cups broccoli florets\n3 tbsp olive oil\n1 tsp garlic powder\n1 tsp salt\n1/2 tsp black pepper',
    'Heat the oven to 425°F.\nToss the potatoes with half the oil and roast for 10 minutes.\nAdd the steak and broccoli, drizzle with the rest of the oil and season.\nRoast until the steak is done to your liking, 8 to 10 minutes more.'],
]

export function demoRecipes(): Recipe[] {
  const now = Date.now()
  return SEEDS.map(([title, photoUrl, course, prepMinutes, cookMinutes, servings, rating, tags, ing, steps], i) => {
    const t = new Date(now - i * 3600_000).toISOString()
    return {
      id: newId(),
      title,
      photoUrl,
      course,
      prepMinutes,
      cookMinutes,
      servings,
      rating,
      favorite: rating === 5,
      tags,
      source: 'manual',
      ingredients: parseIngredientBlock(ing),
      steps: parseStepBlock(steps),
      timesCooked: rating ? 3 - (i % 3) : 0,
      createdAt: t,
      updatedAt: t,
    }
  })
}
