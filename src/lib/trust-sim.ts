// Trust simulator: fake students with known behavior profiles and the events their exchanges produce.
// Deterministic for a given seed, so the same seed is a stable offline fixture. Everything is tagged
// `source: "simulator", demo: true`. There is no real data yet; this is what the score is tested against.
import { conditions, type Condition } from "./domain.ts";
import { receivedConditions, userReportReasons, type ReceivedCondition, type TrustBehavior, type TrustEvent, type UserReportReason } from "./trust.ts";

export const behaviorProfiles = ["honest", "overgrader", "no-show", "fake-payer", "pickup-haggler", "aggressive"] as const;
export type BehaviorProfile = (typeof behaviorProfiles)[number];
/** The behavior a bad-actor profile should be caught for. */
export const profileBehavior: Record<Exclude<BehaviorProfile, "honest">, TrustBehavior> = {
  overgrader: "overgrading",
  "no-show": "no-show",
  "fake-payer": "fake-payment",
  "pickup-haggler": "pickup-price-change",
  aggressive: "aggressive",
};

/** Per-exchange probabilities. Honest students aren't perfect: they occasionally miss a meetup or misjudge condition. */
export interface ProfileRates {
  /** Share of exchanges where this person is the seller. */
  sellShare: number;
  noShow: number;
  /** As buyer. */
  fakePayment: number;
  /** As seller: item arrives at least one grade worse than listed. */
  overgrade: number;
  /** As seller: demands more than the agreed price at pickup. */
  haggle: number;
  /** The other person doesn't feel safe. */
  unsafe: number;
}
const honest: ProfileRates = { sellShare: 0.5, noShow: 0.03, fakePayment: 0.003, overgrade: 0.06, haggle: 0.02, unsafe: 0.01 };
export const PROFILE_RATES: Record<BehaviorProfile, ProfileRates> = {
  honest,
  overgrader: { ...honest, sellShare: 0.85, overgrade: 0.65 },
  "no-show": { ...honest, noShow: 0.45 },
  "fake-payer": { ...honest, sellShare: 0.15, fakePayment: 0.4 },
  "pickup-haggler": { ...honest, sellShare: 0.85, haggle: 0.55 },
  aggressive: { ...honest, unsafe: 0.45, haggle: 0.08 },
};

/** Default mix for 200 students: 70% honest, 6% each of five bad-actor types. */
export const DEFAULT_MIX: Record<BehaviorProfile, number> = { honest: 0.7, overgrader: 0.06, "no-show": 0.06, "fake-payer": 0.06, "pickup-haggler": 0.06, aggressive: 0.06 };

export interface SimulatedUser { uid: string; displayName: string; profile: BehaviorProfile; createdAt: number; demo: true }
export interface Simulation {
  meta: { seed: number; users: number; days: number; now: number; exchanges: number; version: 1 };
  users: SimulatedUser[];
  events: TrustEvent[];
}
export interface SimulationOptions {
  seed?: number;
  users?: number;
  /** How far back exchanges go. */
  days?: number;
  now?: number;
  mix?: Record<BehaviorProfile, number>;
  rates?: Record<BehaviorProfile, ProfileRates>;
  /** Per exchange: chance the other side files a groundless report (misunderstanding or retaliation). */
  falseReportRate?: number;
}

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;
/** Fixed default clock so the default simulation is identical on every machine. */
export const SIM_EPOCH = Date.UTC(2026, 10, 1);

const notes: Record<UserReportReason, string[]> = {
  "condition-misrepresented": ["Listed as like new but the legs were wobbly and there was a big stain.", "Photos hid a crack across the top.", "Drawer was broken, not mentioned anywhere."],
  "no-show": ["Waited 30 minutes at the MU and they never came or replied.", "Confirmed an hour before, then stopped answering.", "Didn't show up and blocked me."],
  "fake-payment": ["Sent a screenshot of a payment that never arrived.", "Payment was reversed the next day.", "Venmo request showed paid but nothing came through."],
  "price-changed-at-pickup": ["We agreed on a price in chat, then they wanted more when I got there.", "Said someone else offered more, so I had to pay extra.", "Added a surprise 'moving fee' at pickup."],
  aggressive: ["Got angry and yelled when I asked about a scratch.", "Stood too close and wouldn't let me leave until I paid.", "Swore at me in the parking lot."],
};

/** An event before the simulator stamps id/source/demo (distributes over the union so each type keeps its fields). */
type NewEvent = TrustEvent extends infer E ? E extends TrustEvent ? Omit<E, "id" | "source" | "demo"> : never : never;

/** Generate a deterministic population and its event history. */
export function simulate(options: SimulationOptions = {}): Simulation {
  const seed = options.seed ?? 1;
  const count = options.users ?? 200;
  const days = options.days ?? 120;
  const now = options.now ?? SIM_EPOCH;
  const mix = options.mix ?? DEFAULT_MIX;
  const rates = options.rates ?? PROFILE_RATES;
  const falseReportRate = options.falseReportRate ?? 0.015;
  const random = rng(seed);
  const chance = (p: number) => random() < p;
  const between = (min: number, max: number) => min + random() * (max - min);
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];

  // Profiles: exact counts from the mix (largest remainder), then shuffled.
  const raw = behaviorProfiles.map(profile => ({ profile, exact: mix[profile] * count }));
  const counts = raw.map(item => ({ ...item, n: Math.floor(item.exact) }));
  for (const item of [...counts].sort((a, b) => (b.exact - b.n) - (a.exact - a.n)).slice(0, count - counts.reduce((sum, item) => sum + item.n, 0))) item.n += 1;
  const profiles = counts.flatMap(item => Array<BehaviorProfile>(item.n).fill(item.profile));
  for (let i = profiles.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [profiles[i], profiles[j]] = [profiles[j], profiles[i]]; }

  const pad = String(count).length < 3 ? 3 : String(count).length;
  const users: SimulatedUser[] = profiles.map((profile, index) => {
    // Some honest students are new too, so a young account alone isn't proof of anything.
    const young = chance(profile === "honest" ? 0.15 : 0.35);
    const ageDays = young ? between(1, 21) : between(21, 400);
    const number = String(index + 1).padStart(pad, "0");
    return { uid: `sim-user-${number}`, displayName: `Simulated student ${number}`, profile, createdAt: Math.round(now - ageDays * DAY), demo: true };
  });

  const events: TrustEvent[] = [];
  let exchangeCount = 0;
  const add = (event: NewEvent) => {
    events.push({ ...event, id: `sim-${seed}-e${String(events.length + 1).padStart(6, "0")}`, source: "simulator", demo: true } as TrustEvent);
  };
  const report = (subject: SimulatedUser, actor: SimulatedUser, role: "buyer" | "seller", reason: UserReportReason, base: { conversationId: string; listingId: string; createdAt: number }) =>
    add({ type: "user-report", subjectId: subject.uid, actorId: actor.uid, role, reason, note: pick(notes[reason]), ...base, createdAt: Math.min(now, base.createdAt + Math.round(between(1, 48) * 3_600_000)) });

  for (const user of users) {
    const young = now - user.createdAt < 21 * DAY;
    const exchanges = young ? 1 + Math.floor(random() * 3) : 2 + Math.floor(random() * 7);
    for (let n = 0; n < exchanges; n++) {
      let other = pick(users);
      while (other.uid === user.uid) other = pick(users);
      const userSells = chance(rates[user.profile].sellShare);
      const seller = userSells ? user : other;
      const buyer = userSells ? other : user;
      const s = rates[seller.profile];
      const b = rates[buyer.profile];
      const start = Math.max(seller.createdAt, buyer.createdAt, now - days * DAY);
      const createdAt = Math.round(between(start, now - 3_600_000));
      const id = `sim-${seed}-x${String(++exchangeCount).padStart(5, "0")}`;
      const base = { conversationId: id, listingId: `${id}-listing`, createdAt };
      const agreedPrice = pick([0, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 120, 150, 200, 400]);

      // 1. Does everyone show up?
      const sellerNoShow = chance(s.noShow);
      const buyerNoShow = !sellerNoShow && chance(b.noShow);
      if (sellerNoShow || buyerNoShow) {
        const absent = sellerNoShow ? seller : buyer;
        const waiting = sellerNoShow ? buyer : seller;
        const role = sellerNoShow ? "seller" : "buyer";
        add({ type: "no-show", subjectId: absent.uid, actorId: waiting.uid, role, ...base });
        if (chance(0.5)) report(absent, waiting, role, "no-show", base);
        continue;
      }

      // 2. In person: safety (each side may answer the post-meetup question about the other).
      for (const [subject, actor, role] of [[seller, buyer, "seller"], [buyer, seller, "buyer"]] as const) {
        const unsafe = chance(rates[subject.profile].unsafe);
        if (chance(0.7) || unsafe) add({ type: "safety-feedback", subjectId: subject.uid, actorId: actor.uid, role, feltSafe: !unsafe, ...base });
        if (unsafe && chance(0.5)) report(subject, actor, role, "aggressive", base);
      }

      // 3. Price raised at pickup? Some buyers walk away, some pay.
      let finalPrice = agreedPrice;
      if (agreedPrice > 0 && chance(s.haggle)) {
        const demandedPrice = Math.round(agreedPrice * between(1.15, 1.6));
        add({ type: "price-change-at-pickup", subjectId: seller.uid, actorId: buyer.uid, role: "seller", agreedPrice, demandedPrice, ...base });
        if (chance(0.4)) report(seller, buyer, "seller", "price-changed-at-pickup", base);
        if (chance(0.5)) continue;
        finalPrice = demandedPrice;
      }

      // 4. Payment.
      if (finalPrice > 0 && chance(b.fakePayment)) {
        add({ type: "payment-failed", subjectId: buyer.uid, actorId: seller.uid, role: "buyer", ...base });
        if (chance(0.6)) report(buyer, seller, "buyer", "fake-payment", base);
        continue;
      }

      // 5. Completed: both sides get credit for the exchange.
      add({ type: "exchange-completed", subjectId: seller.uid, actorId: buyer.uid, role: "seller", agreedPrice, finalPrice, ...base });
      add({ type: "exchange-completed", subjectId: buyer.uid, actorId: seller.uid, role: "buyer", agreedPrice, finalPrice, ...base });

      // 6. Buyer rates the condition.
      const listedCondition: Condition = pick(conditions);
      let gap = chance(s.overgrade) ? (chance(0.75) ? 1 : 2) : 0;
      const listedIndex = receivedConditions.indexOf(listedCondition);
      gap = Math.min(gap, receivedConditions.length - 1 - listedIndex);
      const receivedCondition: ReceivedCondition = receivedConditions[listedIndex + gap];
      if (chance(0.75) || gap > 1) add({ type: "condition-feedback", subjectId: seller.uid, actorId: buyer.uid, role: "seller", listedCondition, receivedCondition, ...base });
      if (gap > 0 && chance(0.35)) report(seller, buyer, "seller", "condition-misrepresented", base);

      // 7. Noise: a groundless report about either side.
      for (const [subject, actor, role] of [[seller, buyer, "seller"], [buyer, seller, "buyer"]] as const) {
        if (chance(falseReportRate)) report(subject, actor, role, pick(Object.keys(userReportReasons) as UserReportReason[]), base);
      }
    }
  }
  events.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  return { meta: { seed, users: count, days, now, exchanges: exchangeCount, version: 1 }, users, events };
}
