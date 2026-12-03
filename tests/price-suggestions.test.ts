// Price suggestions for sellers. Everything here is fake: no Claude client, Firebase or network, and only made-up items.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimUsage, SIGN_IN_WITH_GOOGLE } from '../src/lib/listing-suggestions-server.ts';
import { check, personPart, pricingMessage, T2_FIELDS, t2Prompt } from '../src/lib/price-features.ts';
import { blankExtraction, merge } from '../src/lib/price-record.ts';
import {
  capNote, driverLine, DRIVER_NOTE_MAX, EFFECT_LABELS, FIELD_LABELS, PRICE_DETAILS_NEEDED, PRICE_GUIDE_NOTE, PRICE_UNAVAILABLE, priceDetailsProblem, priceGuideHeadline,
  type PriceDriver, type PriceSuggestion,
} from '../src/lib/price-suggestions.ts';
import { FIELDS } from '../src/lib/price-record.ts';
import {
  PRICE_EFFORT, PRICE_MODEL, PRICE_RECORD_ID, PRICE_ROUTE, PRICE_TESTED_MODELS, buildDetailsRequest, buildPricingRequest, handlePriceRequest,
  priceContext, priceSuggestionsEnabled, readPriceRequest, readSuggestion, replyProblem, replyText, suggestionProblem, type PriceDeps,
} from '../src/lib/price-suggestions-server.ts';

type Reply = Parameters<typeof replyText>[0];
type Db = Parameters<typeof claimUsage>[0];
const tested = [PRICE_MODEL];
const title = 'Grey three seat sofa', description = 'Made-up item: a fabric couch from IKEA, about 3 years old. Pickup only.';
const noon = Date.UTC(2026, 11, 1, 12);
const context = priceContext(noon);

// ---- Stand-in Claude replies ----
const message = (reply: unknown, over: object = {}) => ({
  model: PRICE_MODEL, stop_reason: 'end_turn', usage: { iterations: null },
  content: [{ type: 'thinking', thinking: '', signature: '' }, { type: 'text', text: typeof reply === 'string' ? reply : JSON.stringify(reply) }], ...over,
}) as unknown as Reply;
const details = { item_type: 'sofa', sub_type: 'three_seat_sofa', piece_count: 1, size_class: 'unknown', stated_material: ['fabric'], stated_condition: 'unknown', brand: 'ikea', assembly_required: 'unknown', age_years: 3 };
const price = { low_usd: 120, typical_usd: 180, high_usd: 260, reason: 'A made-up reason.', drivers: [{ feature: 'brand', effect: 'lowers', note: 'budget brand' }] };
const shown: PriceSuggestion = { low: 120, typical: 180, high: 260, reason: 'A made-up reason.', drivers: [{ feature: 'brand', effect: 'lowers', note: 'budget brand' }] };

// ---- A made-up JPEG with only the parts the server checks ----
const jpeg = (size: number, width = 1200, height = 900) => {
  const bytes = Buffer.alloc(size);
  bytes.set([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3]);
  bytes.set([0xff, 0xd9], size - 2);
  return bytes;
};
const photo = jpeg(40).toString('base64');
const post = (body: BodyInit | null, headers: Record<string, string> = {}) => new Request('http://localhost/api/price-suggestion', { method: 'POST', headers, body, duplex: 'half' } as RequestInit);
const json = (body: unknown, headers: Record<string, string> = {}) => post(JSON.stringify(body), headers);

// ---- Switches ----
test('the feature needs a key, its own switch and a tested model', () => {
  const env = { ANTHROPIC_API_KEY: 'test-key', AI_PRICE_SUGGESTIONS: 'on' };
  assert.equal(priceSuggestionsEnabled(env, tested), true);
  assert.equal(priceSuggestionsEnabled({}, tested), false);
  for (const ANTHROPIC_API_KEY of [undefined, '', '  \n']) assert.equal(priceSuggestionsEnabled({ ...env, ANTHROPIC_API_KEY }, tested), false);
  for (const AI_PRICE_SUGGESTIONS of [undefined, '', 'off', 'true', 'ON']) assert.equal(priceSuggestionsEnabled({ ...env, AI_PRICE_SUGGESTIONS }, tested), false);
  assert.equal(priceSuggestionsEnabled(env, []), false);
  assert.equal(priceSuggestionsEnabled(env, ['claude-some-other-model']), false);
  // The listing-suggestions switch doesn't turn this on.
  assert.equal(priceSuggestionsEnabled({ ANTHROPIC_API_KEY: 'test-key', AI_LISTING_DETAILS: 'on' }, tested), false);
});

test("Tony's decision lists claude-opus-5-5 only, and the key and switch still decide", () => {
  assert.deepEqual(PRICE_TESTED_MODELS, ['claude-opus-5-5']);
  assert.equal(priceSuggestionsEnabled({ ANTHROPIC_API_KEY: 'test-key', AI_PRICE_SUGGESTIONS: 'on' }), true);
  // Listing the model alone turns nothing on: hosting must also set the key and the switch.
  assert.equal(priceSuggestionsEnabled({}), false);
  assert.equal(priceSuggestionsEnabled({ ANTHROPIC_API_KEY: 'test-key' }), false);
  assert.equal(priceSuggestionsEnabled({ AI_PRICE_SUGGESTIONS: 'on' }), false);
  // An empty list still keeps it off.
  assert.equal(priceSuggestionsEnabled({ ANTHROPIC_API_KEY: 'test-key', AI_PRICE_SUGGESTIONS: 'on' }, []), false);
});

test('the settings are the tested ones: Opus 5.5, effort high, route (d) and the placeholder context', () => {
  assert.equal(PRICE_MODEL, 'claude-opus-5-5');
  assert.equal(PRICE_EFFORT, 'high');
  assert.equal(PRICE_ROUTE, 'd');
  assert.deepEqual(context, { priceType: 'asking price', marketAndTime: 'Davis, California, December 2026' });
  assert.deepEqual(priceContext(Date.UTC(2027, 0, 1)), { priceType: 'asking price', marketAndTime: 'Davis, California, January 2027' });
  // Python formats the market with str.format, which this port doesn't copy. That's safe while it has no braces.
  assert.ok(!/[{}]/.test(context.priceType + context.marketAndTime));
});

// ---- Claude requests ----
test('the details request sends only the fixed settings and the text-details instruction', () => {
  const request = buildDetailsRequest(title, description);
  // Listing every key also proves there's no thinking setting, fallback, structured output or metadata.
  assert.deepEqual(Object.keys(request).sort(), ['max_tokens', 'messages', 'model', 'output_config', 'system']);
  assert.equal(request.model, 'claude-opus-5-5');
  assert.equal(request.max_tokens, 8000);
  assert.deepEqual(request.output_config, { effort: 'high' });
  assert.equal(request.system, "You answer exactly what the user's message asks, using only what is in the message.");
  assert.deepEqual(request.messages, [{ role: 'user', content: t2Prompt(title, description) }]);
});

test('the pricing request sends only the record, with one photo first in route (d)', () => {
  const record = merge(PRICE_RECORD_ID, personPart(check(T2_FIELDS, JSON.stringify(details))[0]), blankExtraction());
  const routeC = buildPricingRequest(record, null, context), routeD = buildPricingRequest(record, photo, context);
  assert.deepEqual(routeC.messages, [{ role: 'user', content: pricingMessage(record, false, context) }]);
  assert.deepEqual(routeD.messages, [{ role: 'user', content: [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo } },
    { type: 'text', text: pricingMessage(record, true, context) },
  ] }]);
  for (const request of [routeC, routeD]) {
    assert.deepEqual({ ...request, messages: [] }, { ...buildDetailsRequest(title, description), messages: [] });
    const sent = JSON.stringify(request.messages);
    // No seller words reach the pricing call, and the real listing ID never does.
    for (const word of ['Grey three seat', 'IKEA', 'Pickup only']) assert.ok(!sent.includes(word), word);
    assert.ok(sent.includes('listing-1'));
  }
});

// ---- Claude replies ----
test("a reply is used only if it finished and every model that answered is tested", () => {
  assert.equal(replyText(message('{"a": 1}'), tested), '{"a": 1}');
  for (const stop_reason of ['refusal', 'max_tokens', 'pause_turn']) assert.equal(replyText(message('{}', { stop_reason }), tested), null);
  assert.equal(replyText(message('{}'), []), null);
  // The real list uses only claude-opus-5-5's replies, so an untested model or untested fallback still shows nothing.
  assert.equal(replyText(message('{}'), PRICE_TESTED_MODELS), '{}');
  assert.equal(replyText(message('{}', { model: 'claude-opus-5' }), PRICE_TESTED_MODELS), null);
  assert.equal(replyText(message('{}', { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } }), PRICE_TESTED_MODELS), null);
  for (const stop_reason of ['refusal', 'max_tokens']) assert.equal(replyText(message('{}', { stop_reason }), PRICE_TESTED_MODELS), null);
  assert.equal(replyText(message('{}', { model: 'claude-opus-5' }), tested), null);
  assert.equal(replyText(message('{}', { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } }), tested), null);
  // Text blocks are joined, as in PR 11. Two JSON objects joined together can't be parsed, so that's a miss.
  const twoBlocks = message('', { content: [{ type: 'text', text: '{"a": 1}' }, { type: 'text', text: '{"b": 2}' }] });
  assert.equal(replyText(twoBlocks, tested), '{"a": 1}{"b": 2}');
});

test('a valid pricing reply shows the prices, the reason and the drivers, and nothing else', () => {
  assert.deepEqual(readSuggestion(JSON.stringify(price)), shown);
  assert.deepEqual(readSuggestion('```json\n' + JSON.stringify(price) + '\n```'), shown);
  // 180.0 is a Python float; the seller sees 180.
  assert.deepEqual(readSuggestion(JSON.stringify(price).replace('180', '180.0')), shown);
  assert.deepEqual(Object.keys(readSuggestion(JSON.stringify(price))!), ['low', 'typical', 'high', 'reason', 'drivers']);
});

// ---- Drivers: "What moved the price" ----
const ordered = [
  { feature: 'visible_condition', effect: 'lowers', note: 'visible stain on the seat' },
  { feature: 'brand', effect: 'raises', note: 'well-known brand' },
  { feature: 'age_years', effect: 'widens_range', note: '' },
  { feature: 'item_type', effect: 'raises', note: 'sofas sell well' },
];

test('drivers come back in the order Claude gave them, with every one that passed', () => {
  assert.deepEqual(readSuggestion(JSON.stringify({ ...price, drivers: ordered }))!.drivers, ordered);
  assert.deepEqual(readSuggestion(JSON.stringify({ ...price, drivers: [...ordered].reverse() }))!.drivers, [...ordered].reverse());
  // The hand-off asks for 3 to 6, but the validator only needs one, so one or seven are both shown.
  const seven = Array.from({ length: 7 }, (_, i) => ({ feature: 'defects', effect: 'lowers', note: `mark ${i + 1}` }));
  assert.equal(readSuggestion(JSON.stringify({ ...price, drivers: seven }))!.drivers.length, 7);
  // One bad driver makes the whole reply a miss, so nothing is shown.
  assert.equal(readSuggestion(JSON.stringify({ ...price, drivers: [...ordered, { feature: 'price_usd', effect: 'raises', note: '' }] })), null);
  assert.equal(readSuggestion(JSON.stringify({ ...price, drivers: [...ordered, { feature: 'brand', effect: 'doubles', note: '' }] })), null);
});

test('every one of the 15 record fields has a plain-English label', () => {
  assert.deepEqual(Object.keys(FIELD_LABELS), Object.keys(FIELDS));
  const labels = Object.values(FIELD_LABELS);
  assert.equal(new Set(labels).size, 15);
  for (const label of labels) assert.match(label, /^[A-Z][a-z]+[ a-z()-]*$/, label);
  assert.equal(FIELD_LABELS.item_type, 'Type of item');
  assert.equal(FIELD_LABELS.stated_condition, 'Condition (as described)');
  assert.equal(FIELD_LABELS.visible_condition, 'Condition in photos');
  assert.equal(FIELD_LABELS.defects, 'Wear or damage');
  assert.equal(FIELD_LABELS.completeness, 'Missing parts');
  assert.deepEqual([FIELD_LABELS.age_years, FIELD_LABELS.size_class, FIELD_LABELS.dimensions_in], ['Age', 'Size', 'Dimensions']);
});

test('each effect has its own words, and a driver reads as one line', () => {
  assert.deepEqual(EFFECT_LABELS, { raises: 'pushes it up', lowers: 'pushes it down', widens_range: 'makes the range wider' });
  assert.deepEqual(ordered.map(driver => driverLine(driver as PriceDriver)), [
    'Condition in photos: pushes it down (visible stain on the seat)',
    'Brand: pushes it up (well-known brand)',
    'Age: makes the range wider',
    'Type of item: pushes it up (sofas sell well)',
  ]);
});

test('long notes are cut to 100 characters, and notes stay plain text on one line', () => {
  const capped = (note: string) => readSuggestion(JSON.stringify({ ...price, drivers: [{ feature: 'brand', effect: 'lowers', note }] }))!.drivers[0].note;
  const long = capped('word '.repeat(200));
  assert.ok(Array.from(long).length <= DRIVER_NOTE_MAX && long.endsWith('…'), long);
  assert.equal(capped('x'.repeat(100)), 'x'.repeat(100));
  assert.equal(capped('x'.repeat(101)), `${'x'.repeat(99)}…`);
  // Characters outside the basic plane aren't split in half.
  assert.equal(capped('😀'.repeat(150)), `${'😀'.repeat(99)}…`);
  assert.equal(capped('  two\n\nlines\tand  spaces '), 'two lines and spaces');
  // Markup stays as text. React shows it literally, as it does the reason.
  assert.equal(capped('<b>bold</b> & <img src=x onerror=alert(1)>'), '<b>bold</b> & <img src=x onerror=alert(1)>');
  assert.equal(capNote('x'.repeat(5000)).length, DRIVER_NOTE_MAX);
});

test('a pricing reply that fails any check shows nothing', () => {
  const bad = [
    'not JSON', '', `Here you go: ${JSON.stringify(price)}`, `${JSON.stringify(price)} Done.`, `[${JSON.stringify(price)}]`,
    '```json\n' + JSON.stringify(price) + '\n```\n```json\n{}\n```',
    JSON.stringify({ ...price, low_usd: 200 }), JSON.stringify({ ...price, low_usd: 0 }), JSON.stringify({ ...price, high_usd: 180 }),
    JSON.stringify({ ...price, typical_usd: '180' }), JSON.stringify({ ...price, reason: ' ' }), JSON.stringify({ ...price, drivers: [] }),
    JSON.stringify({ ...price, drivers: [{ feature: 'price', effect: 'raises', note: '' }] }), JSON.stringify({ ...price, extra: 1 }),
    JSON.stringify({ low_usd: 1, typical_usd: 2, high_usd: 3, reason: 'r' }),
    // Python's check lets an infinite price through. The app adds one rule, so it never shows one.
    JSON.stringify(price).replace('260', '1e400'),
    JSON.stringify(price).replace('260', 'Infinity'), JSON.stringify(price).replace('120', 'NaN'),
  ];
  for (const text of bad) assert.equal(readSuggestion(text), null, text);
});

test('the guide gives a range with no claim about how often the price falls in it', () => {
  assert.equal(priceGuideHeadline(shown), 'Rough guide: about $180 (range $120–$260)');
  assert.equal(priceGuideHeadline({ low: 55.5, typical: 1200, high: 2500, reason: '', drivers: [] }), 'Rough guide: about $1,200 (range $55.5–$2,500)');
  // Claude was asked for an 8-in-10 range, but its range held only 72% of prices in the PC's comparison.
  for (const line of [priceGuideHeadline(shown), PRICE_GUIDE_NOTE]) {
    assert.doesNotMatch(line, /usually|likely|probab|chance|confiden|%|8 in 10|out of 10|most/i);
  }
  assert.match(PRICE_GUIDE_NOTE, /rough guide/);
  assert.match(PRICE_GUIDE_NOTE, /hasn’t been checked against Davis prices/);
  assert.match(PRICE_GUIDE_NOTE, /You choose the price\./);
});

// ---- Request body ----
const body = { title, description, photo };

test('route (d) takes a title, a description and one photo, and trims the text', async () => {
  assert.deepEqual(await readPriceRequest(json({ ...body, title: `  ${title}\n` }), 'd'), { title, description, photo });
  assert.deepEqual(await readPriceRequest(json({ title, description }), 'c'), { title, description, photo: null });
});

test("a bad body is refused, and the seller's price can't be sent", async () => {
  const invalid = { error: 'Invalid price request.', status: 400 };
  const cases: [Request, 'c' | 'd', unknown][] = [
    [json({ ...body, price: 50 }), 'd', invalid],
    [json({ title, description, price: 50 }), 'c', invalid],
    [json({ title, description }), 'd', invalid],
    [json(body), 'c', invalid],
    [json({ ...body, photos: [photo] }), 'd', invalid],
    [json([title, description, photo]), 'd', invalid],
    [post('not JSON'), 'd', invalid],
    [post(null), 'd', invalid],
    [json({ ...body, title: 'Sofa' }), 'd', { error: PRICE_DETAILS_NEEDED, status: 400 }],
    [json({ ...body, title: 'x'.repeat(101) }), 'd', { error: PRICE_DETAILS_NEEDED, status: 400 }],
    [json({ ...body, description: 'Too short.' }), 'd', { error: PRICE_DETAILS_NEEDED, status: 400 }],
    [json({ ...body, description: 5 }), 'd', { error: PRICE_DETAILS_NEEDED, status: 400 }],
    [json({ ...body, photo: 'https://example.com/photo.jpg' }), 'd', { error: 'Invalid photo request.', status: 400 }],
    [json({ ...body, photo: Buffer.from('not a jpeg').toString('base64') }), 'd', { error: 'Photos must be complete JPEG files.', status: 400 }],
    [json({ ...body, photo: jpeg(40, 1201, 900).toString('base64') }), 'd', { error: 'Photos must be 1,200 pixels or less on each side.', status: 400 }],
    [json({ ...body, photo: jpeg(1_048_577).toString('base64') }), 'd', { error: 'This photo is too large. Use one photo of 1 MB or less.', status: 413 }],
    [post('x', { 'content-length': '6000001' }), 'd', { error: 'This photo is too large. Use one photo of 1 MB or less.', status: 413 }],
  ];
  for (const [request, route, expected] of cases) assert.deepEqual(await readPriceRequest(request, route), expected);
});

test('the form and the server use the same title and description limits', () => {
  assert.equal(priceDetailsProblem(title, description), null);
  assert.equal(priceDetailsProblem('    Sofa    ', description), PRICE_DETAILS_NEEDED);
  assert.equal(priceDetailsProblem(title, ' '.repeat(30)), PRICE_DETAILS_NEEDED);
  assert.equal(priceDetailsProblem('x'.repeat(100), 'y'.repeat(2000)), null);
  assert.equal(priceDetailsProblem(title, 'y'.repeat(2001)), PRICE_DETAILS_NEEDED);
});

// ---- Daily limits: separate counts in priceUsage ----
/** Runs transactions one at a time and saves their writes when they finish (as in the listing-suggestions tests). */
function fakeDb(records: Record<string, unknown> = {}) {
  const reference = (path: string): object => ({ path, collection: (name: string) => reference(`${path}/${name}`), doc: (id: string) => reference(`${path}/${id}`) });
  let last: Promise<unknown> = Promise.resolve();
  const db = {
    collection: reference,
    runTransaction: (work: (tx: object) => Promise<unknown>) => {
      const result = last.then(async () => {
        const writes: [string, unknown][] = [];
        const value = await work({
          get: async ({ path }: { path: string }) => ({ exists: path in records, data: () => records[path] }),
          set: ({ path }: { path: string }, data: unknown) => { writes.push([path, data]); },
        });
        for (const [path, data] of writes) records[path] = data;
        return value;
      });
      last = result.catch(() => {});
      return result;
    },
  } as unknown as Db;
  return { db, records };
}

test('price requests have their own daily counts, with the same limits of 10 per student and 100 for the site', async () => {
  // Listing suggestions at both limits don't block prices, and the price count doesn't touch aiUsage.
  const full = { 'aiUsage/2026-12-01': { count: 100 }, 'aiUsage/2026-12-01/students/amy': { count: 10 } };
  const { db, records } = fakeDb({ ...full });
  assert.equal(await claimUsage(db, 'amy', noon, 'priceUsage'), 'ok');
  assert.deepEqual(records, { ...full, 'priceUsage/2026-12-01': { count: 1 }, 'priceUsage/2026-12-01/students/amy': { count: 1 } });
  assert.equal(await claimUsage(db, 'amy', noon), 'student-limit');

  const student = fakeDb({ 'priceUsage/2026-12-01/students/amy': { count: 9 } });
  assert.equal(await claimUsage(student.db, 'amy', noon, 'priceUsage'), 'ok');
  assert.equal(await claimUsage(student.db, 'amy', noon, 'priceUsage'), 'student-limit');
  assert.equal(await claimUsage(student.db, 'amy', noon), 'ok'); // Listing suggestions are separate.

  const site = fakeDb({ 'priceUsage/2026-12-01': { count: 99 } });
  assert.equal(await claimUsage(site.db, 'amy', noon, 'priceUsage'), 'ok');
  assert.equal(await claimUsage(site.db, 'ben', noon, 'priceUsage'), 'site-limit');
  await assert.rejects(claimUsage(fakeDb({ 'priceUsage/2026-12-01': { count: 1.5 } }).db, 'amy', noon, 'priceUsage'), /Invalid AI usage count/);
});

// ---- Request handler ----
const signedIn = { authorization: 'Bearer good-token' };
const access = { uid: 'amy', firebase: { sign_in_provider: 'custom' }, ucdavis: true };
type Call = ['verify', string] | ['usage', string] | ['claude', unknown];
/** Runs the handler with fakes that record each step. Each response must have the right headers. */
async function run(over: Partial<PriceDeps> = {}, request = json(body, signedIn), testedModels: readonly string[] = tested) {
  const calls: Call[] = [];
  const replies = [message(details), message(price)];
  // Failures log a line. It's dropped here unless a test passes its own `log`; `log: undefined` uses the handler's console.warn.
  const deps: PriceDeps = { enabled: true, now: () => noon, verifyToken: async () => access, claimUsage: async () => 'ok', callClaude: async () => replies.shift()!, log: () => {}, ...over };
  const response = await handlePriceRequest(request, {
    enabled: deps.enabled, now: deps.now, log: deps.log,
    verifyToken: token => { calls.push(['verify', token]); return deps.verifyToken(token); },
    claimUsage: uid => { calls.push(['usage', uid]); return deps.claimUsage(uid); },
    callClaude: params => { calls.push(['claude', params]); return deps.callClaude(params); },
  }, { testedModels, route: 'd' });
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('content-type')!, /^application\/json/);
  return { status: response.status, body: await response.json(), calls };
}
const verified: Call = ['verify', 'good-token'], counted: Call = ['usage', 'amy'];
const askedDetails: Call = ['claude', buildDetailsRequest(title, description)];
const expectedRecord = merge(PRICE_RECORD_ID, personPart(check(T2_FIELDS, JSON.stringify(details))[0]), blankExtraction());
const askedPrice: Call = ['claude', buildPricingRequest(expectedRecord, photo, context)];
const unavailable = { status: 503, body: { error: PRICE_UNAVAILABLE } };
/** Answers the two calls in turn. */
const answers = (...replies: Reply[]) => async () => replies.shift()!;

test('a valid request makes the two tested calls in order and shows only the guide', async () => {
  assert.deepEqual(await run(), { status: 200, body: shown, calls: [verified, counted, askedDetails, askedPrice] });
});

test("the handler returns the drivers in Claude's order, with long notes cut, and none on a miss", async () => {
  const drivers = [...ordered, { feature: 'defects', effect: 'lowers', note: `${'scuffs '.repeat(40)}` }];
  const { status, body: guide } = await run({ callClaude: answers(message(details), message({ ...price, drivers })) });
  assert.equal(status, 200);
  assert.deepEqual(guide.drivers.slice(0, 4), ordered);
  assert.equal(guide.drivers[4].feature, 'defects');
  assert.ok(Array.from(guide.drivers[4].note as string).length <= DRIVER_NOTE_MAX && guide.drivers[4].note.endsWith('…'));
  const missed = message(`Drivers first: ${JSON.stringify({ ...price, drivers })}`);
  const miss = await run({ callClaude: answers(message(details), missed, missed) });
  assert.deepEqual(miss.body, { error: PRICE_UNAVAILABLE });
});

test("the record follows the tested mapping: 0.7 for each detail, age 0 as unknown and a blank photo part", async () => {
  const { calls } = await run({ callClaude: answers(message({ ...details, age_years: 0, stated_material: [] }), message(price)) });
  const sent = (calls[3][1] as ReturnType<typeof buildPricingRequest>).messages[0].content as { type: string; text?: string }[];
  const record = JSON.parse(sent[1].text!.split('<feature_record>\n')[1].split('\n</feature_record>')[0]);
  assert.deepEqual(record.fields.item_type, { value: 'sofa', confidence: 0.7, source: 'person' });
  assert.deepEqual(record.fields.age_years, { value: 'unknown', confidence: 0, source: 'none' });
  assert.deepEqual(record.fields.stated_material, { value: [], confidence: 0.7, source: 'person' });
  assert.deepEqual(record.fields.visible_condition, { value: 'unknown', confidence: 0, source: 'none' });
  assert.equal(record.listing_id, 'listing-1');
  assert.deepEqual(record.flags, { photo_quality: 'unknown', personal_info_in_photos: false, text_in_photos: false, possible_injection: false, conflicts: [] });
});

test('sign-in, access and the switch are checked before the body is read', async () => {
  const cases: [Partial<PriceDeps>, Record<string, string>, number, string, Call[]][] = [
    [{}, {}, 401, 'Student sign-in required.', []],
    [{}, { authorization: 'Basic abc' }, 401, 'Student sign-in required.', []],
    [{ verifyToken: async () => { throw new Error('expired'); } }, signedIn, 401, 'Sign in again to continue.', [verified]],
    [{ verifyToken: async () => null }, signedIn, 503, PRICE_UNAVAILABLE, [verified]],
    [{ verifyToken: async () => ({ uid: 'amy', firebase: { sign_in_provider: 'custom' } }) }, signedIn, 403, SIGN_IN_WITH_GOOGLE, [verified]],
    [{ verifyToken: async () => ({ uid: 'amy', firebase: { sign_in_provider: 'password' }, ucdavis: true }) }, signedIn, 403, SIGN_IN_WITH_GOOGLE, [verified]],
    [{ enabled: false }, signedIn, 503, PRICE_UNAVAILABLE, [verified]],
  ];
  for (const [over, headers, status, error, calls] of cases) {
    let pulls = 0;
    const stream = new ReadableStream({ pull(controller) { pulls++; controller.close(); } }, { highWaterMark: 0 });
    assert.deepEqual(await run(over, post(stream, headers)), { status, body: { error }, calls });
    assert.equal(pulls, 0);
  }
});

test("a bad body doesn't use a request or call Claude", async () => {
  for (const request of [json({ ...body, price: 50 }, signedIn), json({ ...body, title: 'Sofa' }, signedIn), post('not JSON', signedIn), json({ ...body, photo: 'nope' }, signedIn)]) {
    const result = await run({}, request);
    assert.equal(result.status, 400);
    assert.deepEqual(result.calls, [verified]);
  }
});

test('each daily limit has its own message, and Claude is never called', async () => {
  const student = await run({ claimUsage: async () => 'student-limit' }), site = await run({ claimUsage: async () => 'site-limit' });
  for (const result of [student, site]) {
    assert.equal(result.status, 429);
    assert.match(result.body.error, /limit for .*price guides|price guides have reached/i);
    assert.match(result.body.error, /choose your own price/);
    assert.deepEqual(result.calls, [verified, counted]);
  }
  assert.notEqual(student.body.error, site.body.error);
  assert.deepEqual(await run({ claimUsage: async () => { throw new Error('Firestore is down'); } }), { ...unavailable, calls: [verified, counted] });
});

test('an unusable details reply stops before the pricing call, and still counts', async () => {
  // Refused, cut off or from an untested model: it stops after that one call.
  for (const reply of [message(details, { stop_reason: 'refusal' }), message(details, { stop_reason: 'max_tokens' }), message(details, { model: 'claude-opus-5' })]) {
    assert.deepEqual(await run({ callClaude: answers(reply, message(details), message(price)) }), { ...unavailable, calls: [verified, counted, askedDetails] });
  }
  // Not a JSON object: it's asked for once more, and never priced if that fails too.
  for (const reply of [message('no JSON here'), message('[1, 2]'), message('{"age_years": NaN, "item_type": "sofa"}')]) {
    assert.deepEqual(await run({ callClaude: answers(reply, reply, message(price)) }), { ...unavailable, calls: [verified, counted, askedDetails, askedDetails] });
  }
});

test('a details reply with nothing usable in it is still priced, as tested', async () => {
  const { status, calls } = await run({ callClaude: answers(message('{"item_type": "couch"}'), message(price)) });
  assert.equal(status, 200);
  assert.equal(calls.length, 4);
});

test('a pricing reply that fails any check shows nothing', async () => {
  // Refused, or answered by an untested fallback: it stops after both calls.
  for (const reply of [message(price, { stop_reason: 'refusal' }), message(price, { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } })]) {
    assert.deepEqual(await run({ callClaude: answers(message(details), reply, message(price)) }), { ...unavailable, calls: [verified, counted, askedDetails, askedPrice] });
  }
  // Failed parsing or validation: the pricing call is sent once more, and nothing shows if that fails too.
  for (const reply of [message({ ...price, low_usd: 500 }), message(`Sure: ${JSON.stringify(price)}`)]) {
    assert.deepEqual(await run({ callClaude: answers(message(details), reply, reply, message(price)) }), { ...unavailable, calls: [verified, counted, askedDetails, askedPrice, askedPrice] });
  }
  // A call that throws isn't sent again.
  assert.deepEqual(await run({ callClaude: async params => { if (params.messages[0].content === t2Prompt(title, description)) return message(details); throw new Error('timeout'); } }),
    { ...unavailable, calls: [verified, counted, askedDetails, askedPrice] });
});

test('a miss under the strict reply rule (3.6% of tested replies), twice in a row, shows no suggestion: no prices, only the message', async () => {
  const good = JSON.stringify(price);
  const misses = [
    `Here is my estimate:\n${good}`, `${good}\nLet me know if you need more.`, '```json\n' + good + '\n```\n```json\n{}\n```',
    good.slice(0, -1), '', '   ', `[${good}]`, JSON.stringify({ ...price, drivers: undefined }), JSON.stringify({ ...price, reason: '' }),
  ];
  for (const text of misses) {
    const result = await run({ callClaude: answers(message(details), message(text), message(text)) });
    assert.deepEqual(result, { ...unavailable, calls: [verified, counted, askedDetails, askedPrice, askedPrice] }, text);
    assert.deepEqual(Object.keys(result.body), ['error']);
  }
  // A reply split across two text blocks is a miss too.
  const split = message('', { content: [{ type: 'text', text: good.slice(0, 40) }, { type: 'text', text: 'and then ' + good.slice(40) }] });
  assert.deepEqual(await run({ callClaude: answers(message(details), split, split) }), { ...unavailable, calls: [verified, counted, askedDetails, askedPrice, askedPrice] });
  // One code fence around the object is allowed, as in the hand-off.
  assert.equal((await run({ callClaude: answers(message(details), message('```json\n' + good + '\n```')) })).status, 200);
});

test('with the real tested list, a valid request shows the guide; with an empty list, Claude replies are never used', async () => {
  assert.deepEqual(await run({}, undefined, PRICE_TESTED_MODELS), { status: 200, body: shown, calls: [verified, counted, askedDetails, askedPrice] });
  assert.deepEqual(await run({}, undefined, []), { ...unavailable, calls: [verified, counted, askedDetails] });
  // The real list still refuses a reply from another model.
  assert.deepEqual(await run({ callClaude: answers(message(details, { model: 'claude-opus-5' }), message(price)) }, undefined, PRICE_TESTED_MODELS),
    { ...unavailable, calls: [verified, counted, askedDetails] });
});

test("if the seller leaves before the count or between the calls, nothing more is used", async () => {
  const before = new AbortController();
  const early = await run({ verifyToken: async () => { before.abort(); return access; } }, new Request(json(body, signedIn), { signal: before.signal }));
  assert.deepEqual(early, { ...unavailable, calls: [verified] });
  const between = new AbortController();
  const late = await run({ callClaude: async () => { between.abort(); return message(details); } }, new Request(json(body, signedIn), { signal: between.signal }));
  assert.deepEqual(late, { ...unavailable, calls: [verified, counted, askedDetails] });
});

test('error text is never returned or logged: a failure logs one fixed reason code with console.warn', async t => {
  const [log, info, warn, error, debug] = (['log', 'info', 'warn', 'error', 'debug'] as const).map(name => t.mock.method(console, name, () => {}));
  const secret = 'sk-ant-test-secret';
  const boom = async () => { throw Object.assign(new Error(`${secret} Bearer good-token ${title} ${photo}`), { status: 401, headers: { 'x-api-key': secret } }); };
  for (const [name, expected] of [['verifyToken', 401], ['claimUsage', 503], ['callClaude', 503]] as const) {
    const { status, body: response } = await run({ [name]: boom, log: undefined });
    assert.equal(status, expected);
    assert.deepEqual(Object.keys(response), ['error']);
    for (const text of ['sk-ant', 'good-token', title, photo]) assert.equal(JSON.stringify(response).includes(text), false, text);
  }
  // One line each, and the only thing taken from an error is the Claude API's HTTP status.
  assert.deepEqual(warn.mock.calls.map(call => call.arguments), [
    ['price-suggestion: failed (bad-token)'], ['price-suggestion: failed (usage-error)'], ['price-suggestion: failed (details-call-error, status 401)'],
  ]);
  for (const other of [log, info, error, debug]) assert.equal(other.mock.callCount(), 0);
  // A guide that works logs nothing.
  assert.equal((await run({ log: undefined })).status, 200);
  assert.equal(warn.mock.callCount(), 3);
});

// ---- The failure log: one fixed reason code per failed request ----
/** Runs the handler and returns its result with the lines it logged. */
async function runLogged(over: Partial<PriceDeps> = {}, request?: Request, testedModels?: readonly string[]) {
  const lines: string[] = [];
  const result = await run({ ...over, log: line => { lines.push(line); } }, request, testedModels);
  return { result, lines };
}
const logged = async (...args: Parameters<typeof runLogged>) => (await runLogged(...args)).lines;
const failed = (reason: string) => [`price-suggestion: failed (${reason})`];
const retrying = (reason: string) => [`price-suggestion: retrying (${reason})`];
/** Answers the details call, then gives the pricing call each of these in turn. */
const pricingAnswers = (...replies: (Reply | Error)[]): PriceDeps['callClaude'] => async params => {
  if (params.messages[0].content === t2Prompt(title, description)) return message(details);
  const next = replies.shift()!;
  if (next instanceof Error) throw next;
  return next;
};
/** A stand-in for the SDK's APIError: the text must never be logged, and `status` is the HTTP status. */
const apiError = (status?: number) => Object.assign(new Error(`sk-ant-test-secret ${title} ${photo} $180`), status === undefined ? {} : { status });

test('a reply that can\'t be used has a fixed code: refused, cut off, not finished or an untested model', () => {
  assert.equal(replyProblem(message('{}'), tested), null);
  assert.equal(replyProblem(message('{}', { stop_reason: 'refusal' }), tested), 'refused');
  assert.equal(replyProblem(message('{}', { stop_reason: 'max_tokens' }), tested), 'cut-off');
  for (const stop_reason of ['pause_turn', 'tool_use', 'stop_sequence', 'model_context_window_exceeded', null]) assert.equal(replyProblem(message('{}', { stop_reason }), tested), 'not-finished');
  assert.equal(replyProblem(message('{}', { model: 'claude-opus-5' }), tested), 'untested-model');
  assert.equal(replyProblem(message('{}', { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } }), tested), 'untested-model');
  assert.equal(replyProblem(message('{}'), []), 'untested-model');
  // The stop reason is checked first, as before.
  assert.equal(replyProblem(message('{}', { stop_reason: 'refusal', model: 'claude-opus-5' }), tested), 'refused');
});

test('a pricing reply that shows nothing has a fixed code: not one JSON object, or the part that failed', () => {
  const good = JSON.stringify(price);
  const cases: [string, string][] = [
    ['not JSON', 'pricing-parse'], ['', 'pricing-parse'], [`Here you go: ${good}`, 'pricing-parse'], [`[${good}]`, 'pricing-parse'], [good.slice(0, -1), 'pricing-parse'],
    [JSON.stringify({ ...price, extra: 1 }), 'pricing-invalid-keys'], [JSON.stringify({ low_usd: 1, typical_usd: 2, high_usd: 3, reason: 'r' }), 'pricing-invalid-keys'],
    [JSON.stringify({ ...price, low_usd: 200 }), 'pricing-invalid-prices'], [JSON.stringify({ ...price, typical_usd: '180' }), 'pricing-invalid-prices'],
    [JSON.stringify({ ...price, reason: ' ' }), 'pricing-invalid-reason'],
    [JSON.stringify({ ...price, drivers: [] }), 'pricing-invalid-drivers'], [JSON.stringify({ ...price, drivers: [{ feature: 'price', effect: 'raises', note: '' }] }), 'pricing-invalid-drivers'],
    // The app's own rule: a price that isn't finite passes the hand-off's check.
    [good.replace('260', '1e400'), 'pricing-invalid-prices'],
    // Only the first failed part is named.
    [JSON.stringify({ ...price, low_usd: 200, reason: '', drivers: [] }), 'pricing-invalid-prices'],
  ];
  for (const [text, code] of cases) {
    assert.equal(readSuggestion(text), null, text);
    assert.equal(suggestionProblem(text), code, text);
  }
});

test('every failure logs one line with its reason, and a guide that works logs nothing', async () => {
  assert.deepEqual(await logged(), []);
  const gone = () => { const controller = new AbortController(); return { controller, request: new Request(json(body, signedIn), { signal: controller.signal }) }; };
  const early = gone(), between = gone(), during = gone();
  const broken = new ReadableStream({ pull() { throw new Error(`${title} ${photo}`); } });
  const cases: [string, Partial<PriceDeps>, Request?][] = [
    ['no-token', {}, json(body)],
    ['bad-token', { verifyToken: async () => { throw new Error('expired'); } }],
    ['auth-unavailable', { verifyToken: async () => null }],
    ['not-ucdavis-google', { verifyToken: async () => ({ uid: 'amy', firebase: { sign_in_provider: 'password' }, ucdavis: true }) }],
    ['switched-off', { enabled: false }],
    ['bad-body', {}, json({ ...body, price: 50 }, signedIn)],
    ['bad-body', {}, json({ ...body, title: 'Sofa' }, signedIn)],
    ['body-too-large', {}, json({ ...body, photo: jpeg(1_048_577).toString('base64') }, signedIn)],
    ['request-error', {}, post(broken, signedIn)],
    ['student-limit', { claimUsage: async () => 'student-limit' }],
    ['site-limit', { claimUsage: async () => 'site-limit' }],
    // Only a Claude call's error gives a status.
    ['usage-error', { claimUsage: async () => { throw apiError(503); } }],
    ['aborted', { verifyToken: async () => { early.controller.abort(); return access; } }, early.request],
    ['aborted', { callClaude: async () => { between.controller.abort(); return message(details); } }, between.request],
    ['aborted', { callClaude: async () => { during.controller.abort(); throw apiError(); } }, during.request],
    ['details-call-error, status 529', { callClaude: async () => { throw apiError(529); } }],
    ['details-call-error', { callClaude: async () => { throw apiError(); } }],
    ['details-refused', { callClaude: answers(message(details, { stop_reason: 'refusal' })) }],
    ['details-cut-off', { callClaude: answers(message(details, { stop_reason: 'max_tokens' })) }],
    ['details-not-finished', { callClaude: answers(message(details, { stop_reason: 'pause_turn' })) }],
    ['details-untested-model', { callClaude: answers(message(details, { model: 'claude-opus-5' })) }],
    ['details-reply-error', { callClaude: answers(message(details, { content: null })) }],
    ['pricing-call-error, status 429', { callClaude: pricingAnswers(apiError(429)) }],
    ['pricing-call-error', { callClaude: pricingAnswers(apiError()) }],
    ['pricing-refused', { callClaude: pricingAnswers(message(price, { stop_reason: 'refusal' })) }],
    ['pricing-cut-off', { callClaude: pricingAnswers(message(price, { stop_reason: 'max_tokens' })) }],
    ['pricing-untested-model', { callClaude: pricingAnswers(message(price, { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } })) }],
    ['pricing-reply-error', { callClaude: pricingAnswers(message(price, { content: null })) }],
  ];
  // A reply that fails parsing or validation is asked for again, so the same miss twice logs two lines.
  const twice = (reply: Reply) => pricingAnswers(reply, reply);
  const retried: typeof cases = [
    ['details-parse', { callClaude: answers(message('no JSON here'), message('no JSON here')) }],
    ['pricing-parse', { callClaude: twice(message(`Sure: ${JSON.stringify(price)}`)) }],
    ['pricing-invalid-keys', { callClaude: twice(message({ ...price, extra: 1 })) }],
    ['pricing-invalid-prices', { callClaude: twice(message({ ...price, low_usd: 500 })) }],
    ['pricing-invalid-reason', { callClaude: twice(message({ ...price, reason: '' })) }],
    ['pricing-invalid-drivers', { callClaude: twice(message({ ...price, drivers: [] })) }],
  ];
  for (const [reason, over, request] of [...cases, ...retried]) {
    const lines = await logged(over, request);
    assert.deepEqual(lines, cases.some(([code]) => code === reason) ? failed(reason) : [...retrying(reason), ...failed(reason)], reason);
    // Codes only: lower-case words, and at most the API's three-digit status.
    for (const line of lines) assert.match(line, /^price-suggestion: (failed|retrying) \([a-z]+(-[a-z]+)*(, status \d{3})?\)$/);
  }
  assert.deepEqual(await logged({}, undefined, []), failed('details-untested-model'));
});

// ---- One retry per request, for a reply that fails parsing or validation ----
const wordy = message(`Sure: ${JSON.stringify(price)}`);

test('a pricing reply that fails parsing or validation is asked for once more, and the guide shows if that works', async () => {
  const misses: [Reply, string][] = [[wordy, 'pricing-parse'], [message({ ...price, low_usd: 500 }), 'pricing-invalid-prices'], [message({ ...price, drivers: [] }), 'pricing-invalid-drivers']];
  for (const [miss, reason] of misses) {
    const { result, lines } = await runLogged({ callClaude: answers(message(details), miss, message(price)) });
    // The same pricing request is sent again, and the request is counted once.
    assert.deepEqual(result, { status: 200, body: shown, calls: [verified, counted, askedDetails, askedPrice, askedPrice] }, reason);
    // The miss stays in the log, though the seller got a guide.
    assert.deepEqual(lines, retrying(reason));
  }
});

test("a details reply that isn't a JSON object is asked for once more, then priced as usual", async () => {
  const { result, lines } = await runLogged({ callClaude: answers(message('no JSON here'), message(details), message(price)) });
  assert.deepEqual(result, { status: 200, body: shown, calls: [verified, counted, askedDetails, askedDetails, askedPrice] });
  assert.deepEqual(lines, retrying('details-parse'));
});

test('a request retries once at most, so it never makes more than 3 Claude calls', async () => {
  // The details retry is the request's one retry, so a pricing miss after it fails, even with a good reply waiting.
  const both = await runLogged({ callClaude: answers(message('no JSON here'), message(details), wordy, message(price)) });
  assert.deepEqual(both.result, { ...unavailable, calls: [verified, counted, askedDetails, askedDetails, askedPrice] });
  assert.deepEqual(both.lines, [...retrying('details-parse'), ...failed('pricing-parse')]);
  // Replies that never pass stop after the retry. The stand-in throws after 5 calls, so a retry loop would fail here, not hang.
  const never = (reply: (isDetails: boolean) => Reply): PriceDeps['callClaude'] => {
    let asked = 0;
    return async params => { if (++asked > 5) throw new Error('too many Claude calls'); return reply(params.messages[0].content === t2Prompt(title, description)); };
  };
  const neverDetails = await runLogged({ callClaude: never(() => message('no JSON here')) });
  assert.deepEqual(neverDetails.result, { ...unavailable, calls: [verified, counted, askedDetails, askedDetails] });
  assert.deepEqual(neverDetails.lines, [...retrying('details-parse'), ...failed('details-parse')]);
  const neverPricing = await runLogged({ callClaude: never(isDetails => isDetails ? message(details) : wordy) });
  assert.deepEqual(neverPricing.result, { ...unavailable, calls: [verified, counted, askedDetails, askedPrice, askedPrice] });
  assert.deepEqual(neverPricing.lines, [...retrying('pricing-parse'), ...failed('pricing-parse')]);
});

test("the retry's own failure is final, whatever it is", async () => {
  const cases: [Reply | Error, string][] = [
    [wordy, 'pricing-parse'], [message({ ...price, reason: '' }), 'pricing-invalid-reason'],
    [message(price, { stop_reason: 'refusal' }), 'pricing-refused'], [message(price, { stop_reason: 'max_tokens' }), 'pricing-cut-off'],
    [message(price, { model: 'claude-opus-5' }), 'pricing-untested-model'], [apiError(529), 'pricing-call-error, status 529'], [apiError(), 'pricing-call-error'],
  ];
  for (const [second, reason] of cases) {
    const { result, lines } = await runLogged({ callClaude: pricingAnswers(wordy, second, message(price)) });
    assert.deepEqual(result, { ...unavailable, calls: [verified, counted, askedDetails, askedPrice, askedPrice] }, reason);
    assert.deepEqual(lines, [...retrying('pricing-parse'), ...failed(reason)]);
  }
});

test('nothing else is sent again: a call that throws, a refused or cut-off reply, or an untested model', async () => {
  // A good reply is waiting each time, so a retry would show a guide.
  const once: [PriceDeps['callClaude'], Call[]][] = [
    [async () => { throw apiError(529); }, [askedDetails]],
    [async () => { throw apiError(); }, [askedDetails]],
    [answers(message(details, { stop_reason: 'refusal' }), message(details), message(price)), [askedDetails]],
    [answers(message(details, { stop_reason: 'max_tokens' }), message(details), message(price)), [askedDetails]],
    [answers(message(details, { model: 'claude-opus-5' }), message(details), message(price)), [askedDetails]],
    [pricingAnswers(apiError(500), message(price)), [askedDetails, askedPrice]],
    [pricingAnswers(apiError(), message(price)), [askedDetails, askedPrice]],
    [pricingAnswers(message(price, { stop_reason: 'refusal' }), message(price)), [askedDetails, askedPrice]],
    [pricingAnswers(message(price, { stop_reason: 'max_tokens' }), message(price)), [askedDetails, askedPrice]],
    [pricingAnswers(message(price, { usage: { iterations: [{ type: 'fallback_message', model: 'claude-opus-4-8' }] } }), message(price)), [askedDetails, askedPrice]],
  ];
  for (const [callClaude, asked] of once) {
    const { result, lines } = await runLogged({ callClaude });
    assert.deepEqual(result, { ...unavailable, calls: [verified, counted, ...asked] });
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^price-suggestion: failed /);
  }
});

test("a seller who left gets no retry", async () => {
  const left = new AbortController();
  let pricingCalls = 0;
  const { result, lines } = await runLogged({
    // The seller leaves as the first pricing reply comes back. A good reply is waiting, but it's never asked for.
    callClaude: async params => {
      if (params.messages[0].content === t2Prompt(title, description)) return message(details);
      if (pricingCalls++) return message(price);
      left.abort();
      return wordy;
    },
  }, new Request(json(body, signedIn), { signal: left.signal }));
  assert.deepEqual(result, { ...unavailable, calls: [verified, counted, askedDetails, askedPrice] });
  assert.deepEqual(lines, failed('pricing-parse'));
});

test("the log never holds the seller's text, the photo, a price, the token or an error's text", async () => {
  const leak = `sk-ant-test-secret good-token ${title} ${description} ${photo} 120 180 260`;
  const lines = [
    ...await logged({ verifyToken: async () => { throw new Error(leak); } }),
    ...await logged({ claimUsage: async () => { throw new Error(leak); } }),
    ...await logged({ callClaude: async () => { throw Object.assign(new Error(leak), { status: leak }); } }),
    ...await logged({ callClaude: async () => { throw Object.assign(new Error(leak), { status: 180.5, error: { message: leak }, headers: { 'x-api-key': leak } }); } }),
    ...await logged({ callClaude: async () => { throw leak; } }),
    ...await logged({ callClaude: async () => { throw null; } }),
    ...await logged({ callClaude: answers(message(`${leak} ${JSON.stringify(details)}`, { stop_reason: 'refusal' })) }),
    ...await logged({}, json({ ...body, title: leak }, signedIn)),
  ];
  assert.deepEqual(lines, ['bad-token', 'usage-error', 'details-call-error', 'details-call-error', 'details-call-error', 'details-call-error', 'details-refused', 'bad-body'].flatMap(failed));
  // The same for the replies that are asked for again.
  const wordyLeak = message(`${leak} ${JSON.stringify(price)}`), invalidLeak = message({ ...price, reason: '', drivers: [{ feature: leak, effect: leak, note: leak }] });
  assert.deepEqual(await logged({ callClaude: answers(message(leak), message(leak)) }), [...retrying('details-parse'), ...failed('details-parse')]);
  assert.deepEqual(await logged({ callClaude: pricingAnswers(wordyLeak, wordyLeak) }), [...retrying('pricing-parse'), ...failed('pricing-parse')]);
  assert.deepEqual(await logged({ callClaude: pricingAnswers(invalidLeak, invalidLeak) }), [...retrying('pricing-invalid-reason'), ...failed('pricing-invalid-reason')]);
});
