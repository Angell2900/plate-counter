// Reads a food photo (or a description) with Google's Gemini API, free tier.
// Needs GEMINI_API_KEY set in Vercel. ACCESS_CODE is optional: when set, the
// app must send the same code, so strangers with the link can't use your quota.
import { FOODS } from '../foods.js';

export const config = { maxDuration: 60 };

const MODELS = (process.env.GEMINI_MODELS || 'gemini-3.8-flash,gemini-3.5-flash-lite')
  .split(',').map(s => s.trim()).filter(Boolean);

const TABLE = FOODS.map(f => `${f.name}: ${f.kcal} kcal, ${f.protein}g protein, ${f.carbs}g carbs, ${f.fat}g fat`).join('\n');

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    comment: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          grams: { type: 'NUMBER' },
          kcal: { type: 'NUMBER' },
          protein: { type: 'NUMBER' },
          carbs: { type: 'NUMBER' },
          fat: { type: 'NUMBER' },
          sure: { type: 'STRING', enum: ['high', 'medium', 'low'] },
        },
        required: ['name', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'sure'],
      },
    },
  },
  required: ['title', 'items', 'comment'],
};

function buildPrompt({ mode, note, hasImage }) {
  const what = mode === 'raw'
    ? 'These are raw or uncooked ingredients about to be cooked into one pot. Estimate the RAW weight of every ingredient for the whole pot and use raw nutrition values. Include any oil, sugar or sauce that is shown or mentioned.'
    : mode === 'text'
      ? 'The person describes food they are eating. Use typical portions where no amount is given.'
      : 'This is a meal ready to eat. Estimate the cooked weight of each food on the plate as served and use cooked nutrition values. If food looks fried or sits in sauce, add the cooking oil as its own item, such as "Cooking oil, about 1 tbsp".';
  return [
    'You estimate calories and macros for a woman in Rwanda who logs what she eats.',
    what,
    hasImage ? 'Judge sizes from the plate (usually about 25 cm across), cutlery, cups and hands. Look at how deep food is piled, not just its outline.' : 'There is no photo.',
    'Be realistic, not generous or stingy. Split mixed dishes into their main parts.',
    'When a food matches one in this table (values per 100 g), use the table values, scaled to your grams:',
    TABLE,
    'For anything else, use standard values from USDA FoodData Central.',
    note ? `The person adds: "${String(note).slice(0, 500).replace(/"/g, "'")}". Trust amounts she states over the photo.` : '',
    'kcal, protein, carbs and fat must be the totals for the grams you give. "sure" is how confident you are in the portion.',
    '"title" is a short meal name. "comment" is one short sentence naming the biggest uncertainty, or a tip to make the estimate better.',
    'If there is no food, return an empty items list and say why in "comment".',
  ].filter(Boolean).join('\n');
}

async function callGemini(model, key, parts) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: 0.2 },
    }),
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(body?.error?.message || `Gemini ${r.status}`);
    err.status = r.status;
    throw err;
  }
  const text = (body.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  return JSON.parse(text);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'post_only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'no_key' });
  const code = process.env.ACCESS_CODE;
  if (code && req.headers['x-access-code'] !== code) return res.status(401).json({ error: 'bad_code' });

  const { mode = 'plate', note = '', image } = req.body || {};
  if (!image && !String(note).trim()) return res.status(400).json({ error: 'empty' });
  if (image && (typeof image !== 'string' || image.length > 4_000_000)) return res.status(413).json({ error: 'too_big' });

  const parts = [{ text: buildPrompt({ mode: image ? mode : 'text', note, hasImage: !!image }) }];
  if (image) parts.push({ inline_data: { mime_type: 'image/jpeg', data: image } });

  let last;
  for (const model of MODELS) {
    try {
      const out = await callGemini(model, key, parts);
      return res.status(200).json({ ...out, model });
    } catch (e) {
      last = e;
      // try the next model when this one is busy, over its free limit or unknown
      if (![404, 429, 500, 503].includes(e.status)) break;
    }
  }
  const status = last?.status === 429 ? 429 : 502;
  return res.status(status).json({ error: status === 429 ? 'busy' : 'ai_failed', detail: String(last?.message || '').slice(0, 300) });
}
