// Item checks, cost estimates and scoring for scripts/test-condition-ratings.mjs. None of this calls Claude.
export const RATINGS = ["Like new", "Good", "Fair", "worse-than-fair"];
/** US dollars per million tokens (input, output), checked 2026-11-30 (Opus 5.6: 2026-12-22). */
export const PRICES = { "claude-opus-5-6": [4, 20], "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };
/** A 1200x1200 photo: ceil(1200 / 28) squared. */
const PHOTO_TOKENS = 1849;
const FINAL_ITEMS = 40;
// Without a balanced set, always giving the same answer could pass.
const MIN_PER_RATING = 8;
const MIN_PER_CATEGORY = 6;

export const cost = (model, input, output) => (input * PRICES[model][0] + output * PRICES[model][1]) / 1_000_000;

/**
 * Builds the items from photo paths like "Good/Seating/blue-chair/front.jpg": rating, category, item name, photo.
 * Capital letters don't matter in the rating and category. itemProblems() checks the result.
 */
export function itemsFromPaths(paths, categories) {
  const named = (names, folder) => names.find(name => name.toLowerCase() === folder.toLowerCase()) ?? folder;
  const items = new Map();
  const problems = [];
  // Sorted by name, so the photo order is the same on every computer.
  for (const path of [...paths].sort()) {
    const parts = path.split(/[\\/]/);
    // Skip files that computers add themselves.
    if (parts.some(part => part.startsWith(".")) || /^(thumbs\.db|desktop\.ini)$/i.test(parts.at(-1))) continue;
    if (parts.length !== 4) { problems.push(`${path}: put it in rating/category/item, like Good/Seating/blue-chair/front.jpg.`); continue; }
    const [rating, category, id] = parts;
    const key = parts.slice(0, 3).join("/");
    if (!items.has(key)) items.set(key, { id, rating: named(RATINGS, rating), category: named(categories, category), photos: [] });
    items.get(key).photos.push(path);
  }
  return { items: [...items.values()], problems };
}

/** Returns a list of problems, which is empty if the items are ready. `photoExists` checks one path from the items file. */
export function itemProblems(items, categories, photoExists) {
  if (!Array.isArray(items) || !items.length) return ["The items file must be a JSON list with at least one item."];
  const problems = [];
  const ids = new Set();
  items.forEach((item, index) => {
    const name = typeof item?.id === "string" && item.id ? item.id : `Item ${index + 1}`;
    if (name !== item?.id) problems.push(`${name}: needs an id.`);
    else if (ids.has(name)) problems.push(`${name}: this id is used more than once.`);
    ids.add(name);
    if (!categories.includes(item?.category)) problems.push(`${name}: category must be one of: ${categories.join(", ")}.`);
    if (!RATINGS.includes(item?.rating)) problems.push(`${name}: rating must be one of: ${RATINGS.join(", ")}.`);
    if (!Array.isArray(item?.photos) || item.photos.length < 1 || item.photos.length > 4) problems.push(`${name}: needs 1-4 photos.`);
    else for (const photo of item.photos) if (typeof photo !== "string" || !photoExists(photo)) problems.push(`${name}: can't find photo ${photo}.`);
  });
  return problems;
}

/** Returns why these items can't be used for the final test. It's empty if they can. */
export function finalSetProblems(items, categories) {
  const count = (key, value) => items.filter(item => item[key] === value).length;
  return [
    ...(items.length === FINAL_ITEMS ? [] : [`It needs exactly ${FINAL_ITEMS} items, not ${items.length}.`]),
    ...RATINGS.filter(rating => count("rating", rating) < MIN_PER_RATING).map(rating => `It needs at least ${MIN_PER_RATING} items rated ${rating}.`),
    ...categories.filter(category => count("category", category) < MIN_PER_CATEGORY).map(category => `It needs at least ${MIN_PER_CATEGORY} items in ${category}.`),
  ];
}

/** Estimates the cost for each model. `most` assumes every reply uses all 8,000 output tokens. */
export function estimate(items, model) {
  const input = items.reduce((sum, item) => sum + item.photos.length * PHOTO_TOKENS + 1000, 0);
  return { calls: items.length, about: cost(model, input, items.length * 1500), most: cost(model, input, items.length * 8000) };
}

/**
 * Scores one model. Each result is { rating, category, claudeRating, claudeCategory }, with claudeRating set to null for a failed call.
 * Pass mark: a balanced set of 40 items, with at least 32 matches and no more than 2 ratings that are too high.
 */
export function score(results, categories) {
  const empty = () => ({ items: 0, match: 0, tooHigh: 0, tooLow: 0, cannotTell: 0, failed: 0 });
  const total = empty();
  const byRating = Object.fromEntries(RATINGS.map(rating => [rating, empty()]));
  for (const { rating, claudeRating } of results) {
    const actual = RATINGS.indexOf(rating);
    const claude = RATINGS.indexOf(claudeRating);
    const outcome = claudeRating === null ? "failed" : claude === -1 ? "cannotTell" : claude === actual ? "match" : claude < actual ? "tooHigh" : "tooLow";
    for (const counts of [total, byRating[rating]]) { counts.items++; counts[outcome]++; }
  }
  const categoriesCorrect = results.filter(result => result.claudeCategory === result.category).length;
  const finalTest = finalSetProblems(results, categories).length === 0;
  return {
    total, byRating, categoriesCorrect,
    conditionPassed: finalTest && total.match >= 32 && total.tooHigh <= 2,
    // A person still has to check every title and description.
    categoriesPassed: finalTest && categoriesCorrect >= 38,
  };
}
