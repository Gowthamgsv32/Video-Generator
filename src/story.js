// Momo Shares the Water — ready-made prompts

const STYLE = '3D cartoon style, Pixar-like, bright colours, soft lighting, kids animation'
const MOMO = 'cute baby elephant Momo, light grey, big round eyes, pink ears, red scarf'
const KIKI = 'small yellow bird Kiki with blue tail and big eyes'

export const PICTURE_PRESETS = [
  { label: 'Momo (character)', prompt: `${MOMO}, chubby and adorable, standing and smiling, full body, plain white background, ${STYLE}` },
  { label: 'Kiki (character)', prompt: `${KIKI}, tiny orange beak, full body, plain white background, ${STYLE}` },
  { label: 'Scene 1 · Hot day', prompt: `${MOMO}, walking slowly through a dry sunny jungle, looking tired and thirsty, sweat drops, bright sun, ${STYLE}, wide shot` },
  { label: 'Scene 2 · Pond', prompt: `${MOMO}, standing beside a small sparkling blue pond in the jungle, very happy, big smile, trunk raised, ${STYLE}` },
  { label: 'Scene 3 · Sad Kiki', prompt: `${KIKI}, sitting on a tree branch, looking sad and tired, drooping wings, sunny jungle background, ${STYLE}, close-up` },
  { label: 'Scene 4 · Sharing', prompt: `${MOMO}, gently spraying water from his trunk towards ${KIKI} on a branch, Kiki happily drinking, sparkling water droplets, jungle pond, ${STYLE}` },
  { label: 'Scene 5 · Lost', prompt: `${MOMO}, alone in tall grass jungle at sunset, looking worried and lost, orange sky, ${STYLE}, wide shot` },
  { label: 'Scene 6 · Home', prompt: `${KIKI} flying ahead, ${MOMO} happily following and smiling, mother elephant waiting in the distance, golden sunset jungle, ${STYLE}, wide shot` },
]

const SMOOTH = 'smooth animation, cartoon style, no camera shake'

export const VIDEO_PRESETS = [
  { label: 'Clip 1', voice: 'It was a very hot day. Little Momo was so thirsty!', prompt: `Baby elephant walks slowly forward, tired, sun shining, camera slowly moves closer, ${SMOOTH}` },
  { label: 'Clip 2', voice: "'Phew! I need some water,' said Momo.", prompt: `Baby elephant stops and wipes forehead with trunk, looks tired, heat waves in air, ${SMOOTH}` },
  { label: 'Clip 3', voice: "Then Momo found a little pond. 'Yay! Water!'", prompt: `Baby elephant sees the pond, eyes go big, jumps happily with a big smile, ${SMOOTH}` },
  { label: 'Clip 4', voice: 'Momo drank and splashed. Ahh, so cool!', prompt: `Baby elephant splashes water with trunk, water drops sparkle, happy, ${SMOOTH}` },
  { label: 'Clip 5', voice: 'But Kiki the bird was too tired to fly.', prompt: `Small yellow bird on branch slowly droops head and wings, sad and tired, ${SMOOTH}` },
  { label: 'Clip 6', voice: "Momo shared his water. 'Here you go, Kiki!'", prompt: `Elephant gently sprays water from trunk towards bird, water sparkles, ${SMOOTH}` },
  { label: 'Clip 7', voice: "'Thank you, Momo!' Kiki smiled and sang.", prompt: `Little bird drinks water, flaps wings happily, smiles, ${SMOOTH}` },
  { label: 'Clip 8', voice: "Later, Momo got lost. 'Oh no! Where is home?'", prompt: `Baby elephant looks left and right, worried, sunset, grass moving in wind, ${SMOOTH}` },
  { label: 'Clip 9', voice: 'Kiki flew high and showed him the way!', prompt: `Yellow bird flies ahead, baby elephant follows happily, camera follows them, ${SMOOTH}` },
  { label: 'Clip 10', voice: 'When we help others, they help us too!', prompt: `Baby elephant runs and hugs mother elephant, bird flies around them, warm sunset, ${SMOOTH}` },
]

export const PICTURE_SIZES = [
  { label: '16:9 YouTube', w: 1344, h: 768 },
  { label: '9:16 Shorts', w: 768, h: 1344 },
  { label: 'Square', w: 1024, h: 1024 },
]

export const VIDEO_SIZES = [
  { label: '16:9 HD', w: 1280, h: 704 },
  { label: '16:9 small (faster)', w: 832, h: 480 },
  { label: '9:16 Shorts', w: 704, h: 1280 },
]

export const VIDEO_LENGTHS = [
  { label: '2 sec (test)', frames: 49 },
  { label: '3 sec', frames: 73 },
  { label: '5 sec', frames: 121 },
]

// ---------- Story mode ----------
export const DEFAULT_CHARACTERS = `${MOMO}; ${KIKI}`
export const DEFAULT_STYLE = STYLE

export function sceneFromParagraph(text, characters, style) {
  const t = text.trim()
  return {
    narration: t,
    picture: `${characters}, ${t}, ${style}`,
    motion: `${t} Cartoon characters act this out with clear expressions and gentle movement, smooth animation, ${style}, no camera shake`,
    start: 'auto',
  }
}

// Momo example: 6 new pictures, 4 clips continue from the clip before
export function momoExampleScenes() {
  const P = PICTURE_PRESETS
  const pics = [P[2], 'continue', P[3], 'continue', P[4], P[5], 'continue', P[6], P[7], 'continue']
  return VIDEO_PRESETS.map((v, i) => ({
    narration: v.voice,
    picture: pics[i] === 'continue' ? (pics[i - 1].prompt ?? '') : pics[i].prompt,
    motion: v.prompt,
    start: pics[i] === 'continue' ? 'continue' : 'auto',
  }))
}

export const STORY_QUALITY = [
  { label: 'Fast', w: 832, h: 480, steps: 14 },
  { label: 'HD', w: 1280, h: 704, steps: 20 },
  { label: 'Shorts 9:16', w: 480, h: 832, steps: 14 },
]

// Rough minutes per scene on Kaggle T4 (1280x704, 5 s, 20 steps ≈ 33 min measured)
export function estimateMinutes(q, frames, nScenes, nPictures) {
  const perScene = 33 * ((q.w * q.h) / (1280 * 704)) * (frames / 121) * (q.steps / 20)
  return Math.round(perScene * nScenes + nPictures * 1 + 2)
}
