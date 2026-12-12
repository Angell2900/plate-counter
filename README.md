# Plate counter

A free photo calorie counter. Take a picture of a meal, or of ingredients before cooking, and get calories, protein, carbs and fat. Fix any portion, save it to a daily log, and track it against your targets.

- **Photo and text reading:** Google Gemini API, free tier (`api/analyze.js`). Falls back to a lighter model when the main one is busy.
- **Packaged food:** barcode scanning with [html5-qrcode](https://github.com/mebjas/html5-qrcode) and product data from [Open Food Facts](https://world.openfoodfacts.org).
- **Local staples:** a built-in table of Rwandan and everyday foods with portion sizes (`foods.js`), from USDA FoodData Central and East African food tables. The AI is told to use these values.
- **Log, water, weekly weight and waist check-ins, 7-day chart, backup file.** Everything is stored on the phone (localStorage); nothing needs a database.
- Installable to the home screen (PWA).

## Deploy on Vercel

1. Import this repository at vercel.com/new. No build settings are needed.
2. Add an environment variable `GEMINI_API_KEY` with a free key from aistudio.google.com.
3. Optional: add `ACCESS_CODE` with any word, then type the same word in the app under Progress, then Settings, so other people with the link can't use your free quota.
4. Optional: `GEMINI_MODELS` to change the models, comma separated (default `gemini-3.8-flash,gemini-3.5-flash-lite`).

On Gemini's free tier, Google may use what you send to improve its products.
