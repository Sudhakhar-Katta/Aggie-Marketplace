// User trust scoring: event model + rule-based suspicion score.
//
// The score only ever puts a person in front of a human moderator. Nothing here bans, hides, or restricts
// anyone; `needsReview` is the strongest output and the /admin page decides what to do with it.
// Pure module (no Firebase), so it runs in the browser, in scripts and under `node --test`.
import { conditions, type Condition } from "./domain.ts";

// ---------- Events ----------

/** What the person being scored did (or is said to have done). Each maps to one of the three scam categories. */
export const trustBehaviors = ["overgrading", "no-show", "fake-payment", "pickup-price-change", "aggressive"] as const;
export type TrustBehavior = (typeof trustBehaviors)[number];
export type TrustCategory = "soft-scam" | "hard-scam" | "bad-behavior";
export const behaviorCategory: Record<TrustBehavior, TrustCategory> = {
  overgrading: "soft-scam",
  "no-show": "hard-scam",
  "fake-payment": "hard-scam",
  "pickup-price-change": "bad-behavior",
  aggressive: "bad-behavior",
};

/** Reasons a student can pick when reporting another student (not a listing). */
export const userReportReasons = {
  "condition-misrepresented": "The item was in worse condition than listed",
  "no-show": "They didn't show up to the meetup",
  "fake-payment": "The payment was fake or reversed",
  "price-changed-at-pickup": "They asked for more money at pickup",
  aggressive: "They were aggressive or made me feel unsafe",
} as const;
export type UserReportReason = keyof typeof userReportReasons;
export const reportBehavior: Record<UserReportReason, TrustBehavior> = {
  "condition-misrepresented": "overgrading",
  "no-show": "no-show",
  "fake-payment": "fake-payment",
  "price-changed-at-pickup": "pickup-price-change",
  aggressive: "aggressive",
};

/** Buyers can say the item was worse than the worst listing grade. */
export const receivedConditions = [...conditions, "Poor"] as const;
export type ReceivedCondition = (typeof receivedConditions)[number];

interface TrustEventBase {
  id: string;
  /** The student this event is about (the one being scored). */
  subjectId: string;
  /** Who observed or reported it (the other side of the exchange). Never equal to subjectId. */
  actorId: string;
  /** The subject's role in the exchange. */
  role: "buyer" | "seller";
  conversationId?: string;
  listingId?: string;
  /** Epoch milliseconds. */
  createdAt: number;
  /** "app" for real activity; "simulator" for generated data. */
  source: "app" | "simulator";
  /** True for anything generated (simulator / seed). Seed clear deletes exactly these. */
  demo: boolean;
}
export type TrustEvent = TrustEventBase & (
  /** Both sides confirmed the exchange. finalPrice is what changed hands. */
  | { type: "exchange-completed"; agreedPrice: number; finalPrice: number }
  /** The subject didn't arrive. */
  | { type: "no-show" }
  /** The subject (seller) asked for more than the price agreed in chat. */
  | { type: "price-change-at-pickup"; agreedPrice: number; demandedPrice: number }
  /** The subject (buyer) paid with a fake, reversed or never-arriving payment. */
  | { type: "payment-failed" }
  /** Buyer's post-meetup rating of the subject's (seller's) listing. */
  | { type: "condition-feedback"; listedCondition: Condition; receivedCondition: ReceivedCondition }
  /** The actor's answer to "Did you feel safe at the meetup?" about the subject. */
  | { type: "safety-feedback"; feltSafe: boolean }
  /** A report filed by the actor against the subject. */
  | { type: "user-report"; reason: UserReportReason; note?: string }
);
export type TrustEventType = TrustEvent["type"];
export const trustEventTypes: readonly TrustEventType[] = ["exchange-completed", "no-show", "price-change-at-pickup", "payment-failed", "condition-feedback", "safety-feedback", "user-report"];

/** Every key an event document may have. Keep in lockstep with `validTrustEvent()` in firestore.rules. */
export const TRUST_EVENT_KEYS = ["id", "type", "subjectId", "actorId", "role", "conversationId", "listingId", "createdAt", "source", "demo",
  "agreedPrice", "finalPrice", "demandedPrice", "listedCondition", "receivedCondition", "feltSafe", "reason", "note"] as const;

const price = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10000;
const id = (value: unknown) => typeof value === "string" && value.length > 0 && value.length <= 128;

/** Why `value` isn't a valid trust event, or null. */
export function validateTrustEvent(value: unknown): string | null {
  if (!value || typeof value !== "object") return "Event must be an object.";
  const event = value as Record<string, unknown>;
  const extra = Object.keys(event).find(key => !(TRUST_EVENT_KEYS as readonly string[]).includes(key));
  if (extra) return `Unknown field "${extra}".`;
  if (!id(event.id) || !id(event.subjectId) || !id(event.actorId)) return "Event needs id, subjectId and actorId.";
  if (event.subjectId === event.actorId) return "Students can't create trust events about themselves.";
  if (event.role !== "buyer" && event.role !== "seller") return "Role must be buyer or seller.";
  if (event.conversationId !== undefined && !id(event.conversationId)) return "conversationId must be a string.";
  if (event.listingId !== undefined && !id(event.listingId)) return "listingId must be a string.";
  if (typeof event.createdAt !== "number" || !Number.isFinite(event.createdAt) || event.createdAt <= 0) return "createdAt must be epoch milliseconds.";
  if (event.source !== "app" && event.source !== "simulator") return "source must be app or simulator.";
  if (typeof event.demo !== "boolean") return "demo must be a boolean.";
  if (event.source === "simulator" && !event.demo) return "Simulated events must be tagged demo: true.";
  switch (event.type) {
    case "exchange-completed": return price(event.agreedPrice) && price(event.finalPrice) ? null : "Completed exchanges need agreedPrice and finalPrice.";
    case "no-show": case "payment-failed": return null;
    case "price-change-at-pickup":
      if (event.role !== "seller") return "Only a seller can change the price at pickup.";
      return price(event.agreedPrice) && price(event.demandedPrice) && (event.demandedPrice as number) > (event.agreedPrice as number) ? null : "demandedPrice must be above agreedPrice.";
    case "condition-feedback":
      if (event.role !== "seller") return "Condition feedback is about the seller.";
      return (conditions as readonly unknown[]).includes(event.listedCondition) && (receivedConditions as readonly unknown[]).includes(event.receivedCondition) ? null : "Unknown condition.";
    case "safety-feedback": return typeof event.feltSafe === "boolean" ? null : "feltSafe must be a boolean.";
    case "user-report":
      if (typeof event.reason !== "string" || !Object.prototype.hasOwnProperty.call(userReportReasons, event.reason)) return "Choose a report reason.";
      return event.note === undefined || (typeof event.note === "string" && event.note.length <= 1000) ? null : "Notes are up to 1,000 characters.";
    default: return "Unknown event type.";
  }
}

/** How many grades worse than listed the item arrived (0 when it matched or was better). */
export function conditionGap(listed: Condition, received: ReceivedCondition): number {
  return Math.max(0, receivedConditions.indexOf(received) - receivedConditions.indexOf(listed));
}

// ---------- Scoring ----------

export interface TrustConfig {
  /** Points halve every this many days. */
  halfLifeDays: number;
  /** Base points per incident. A pattern matters more than a one-off: the first incident of each behavior counts at `firstIncidentFactor`. */
  points: { noShow: number; paymentFailed: number; priceChangeBase: number; priceChangePerPercent: number; priceChangeMax: number; conditionPerGrade: number; unsafe: number; report: number };
  firstIncidentFactor: number;
  /** Each clean completed exchange earns this much credit, up to `maxCredit`. */
  cleanExchangeCredit: number;
  maxCredit: number;
  /** Penalty multiplier for young accounts: [maxAgeDays, factor], youngest first. */
  newAccount: [number, number][];
  /** score = 100 · (1 − e^(−raw/scale)). */
  scale: number;
  /** Score bands. `review` puts the person on the moderation page. */
  watchAt: number;
  reviewAt: number;
  /** A behavior is named as a reason once its points reach this. */
  behaviorTagAt: number;
}

export const DEFAULT_TRUST_CONFIG: TrustConfig = {
  halfLifeDays: 90,
  points: { noShow: 26, paymentFailed: 45, priceChangeBase: 16, priceChangePerPercent: 0.4, priceChangeMax: 40, conditionPerGrade: 16, unsafe: 26, report: 9 },
  firstIncidentFactor: 0.6,
  cleanExchangeCredit: 3,
  maxCredit: 18,
  newAccount: [[14, 1.5], [30, 1.25]],
  scale: 40,
  watchAt: 25,
  reviewAt: 50,
  behaviorTagAt: 16,
};

export interface TrustSubject { uid: string; createdAt: number }
export type TrustBand = "ok" | "watch" | "review";
export interface BehaviorSignal { behavior: TrustBehavior; category: TrustCategory; points: number; incidents: number; reports: number; reporters: number }
export interface TrustScore {
  uid: string;
  /** 0 (nothing suspicious) to 100. A suspicion score, not a trust score: higher is worse. */
  score: number;
  band: TrustBand;
  /** True when the person should appear on the moderation page. A moderator always makes the decision. */
  needsReview: boolean;
  /** Behaviors with enough evidence to be named, strongest first. */
  behaviors: TrustBehavior[];
  /** The category of the strongest behavior, if any. */
  primaryCategory: TrustCategory | null;
  /** Plain-language reasons for the moderator, strongest first. */
  reasons: string[];
  signals: BehaviorSignal[];
  exchanges: { completed: number; clean: number; asSeller: number; asBuyer: number };
  accountAgeDays: number;
  newAccountFactor: number;
  raw: number;
  eventCount: number;
  computedAt: number;
}

const DAY = 86_400_000;
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

/** Points an event adds for one behavior, before decay and pattern weighting. Null when it isn't evidence. */
function eventEvidence(event: TrustEvent, config: TrustConfig): { behavior: TrustBehavior; points: number; report: boolean } | null {
  const p = config.points;
  switch (event.type) {
    case "no-show": return { behavior: "no-show", points: p.noShow, report: false };
    case "payment-failed": return { behavior: "fake-payment", points: p.paymentFailed, report: false };
    case "price-change-at-pickup": {
      const percent = event.agreedPrice > 0 ? ((event.demandedPrice - event.agreedPrice) / event.agreedPrice) * 100 : 100;
      return { behavior: "pickup-price-change", points: Math.min(p.priceChangeMax, p.priceChangeBase + percent * p.priceChangePerPercent), report: false };
    }
    case "condition-feedback": {
      const gap = conditionGap(event.listedCondition, event.receivedCondition);
      return gap > 0 ? { behavior: "overgrading", points: gap * p.conditionPerGrade, report: false } : null;
    }
    case "safety-feedback": return event.feltSafe ? null : { behavior: "aggressive", points: p.unsafe, report: false };
    case "user-report": return { behavior: reportBehavior[event.reason], points: p.report, report: true };
    default: return null;
  }
}

/**
 * Score one student from the events about them. Rules, in order:
 * 1. Each event that is evidence of a behavior gets points, decayed by age (half-life `halfLifeDays`).
 * 2. Evidence about the same incident (same behavior + conversation) counts once, at its strongest;
 *    reports without a conversation count once per reporter per behavior. So a report that repeats an
 *    observed no-show doesn't double it, and one angry person can't stack reports.
 * 3. The first incident of each behavior counts at `firstIncidentFactor`; repeats count in full.
 * 4. Penalties are multiplied for young accounts, then clean completed exchanges are subtracted (capped).
 * 5. The result maps onto 0–100 and a band. `review` means "a moderator should look", never an automatic action.
 */
export function scoreUser(subject: TrustSubject, allEvents: readonly TrustEvent[], options: { now?: number; config?: TrustConfig } = {}): TrustScore {
  const config = options.config ?? DEFAULT_TRUST_CONFIG;
  const now = options.now ?? Date.now();
  const events = allEvents.filter(event => event.subjectId === subject.uid && event.actorId !== subject.uid && event.createdAt <= now);
  const decay = (event: TrustEvent) => 0.5 ** (Math.max(0, now - event.createdAt) / DAY / config.halfLifeDays);

  // 1–2. Group evidence into incidents.
  const incidents = new Map<string, { behavior: TrustBehavior; points: number; at: number }>();
  const reportStats = new Map<TrustBehavior, { reports: number; reporters: Set<string> }>();
  const troubled = new Set<string>();
  for (const event of events) {
    const evidence = eventEvidence(event, config);
    if (!evidence) continue;
    if (event.conversationId) troubled.add(event.conversationId);
    if (evidence.report) {
      const stats = reportStats.get(evidence.behavior) ?? { reports: 0, reporters: new Set() };
      stats.reports += 1; stats.reporters.add(event.actorId); reportStats.set(evidence.behavior, stats);
    }
    const key = event.conversationId ? `${evidence.behavior}:c:${event.conversationId}` : evidence.report ? `${evidence.behavior}:r:${event.actorId}` : `${evidence.behavior}:e:${event.id}`;
    const points = evidence.points * decay(event);
    const existing = incidents.get(key);
    if (!existing || points > existing.points) incidents.set(key, { behavior: evidence.behavior, points, at: event.createdAt });
  }

  // 3. Pattern weighting per behavior (strongest incident is the "first" so order of arrival doesn't matter).
  const ageDays = Math.max(0, (now - subject.createdAt) / DAY);
  const newAccountFactor = config.newAccount.find(([maxAge]) => ageDays < maxAge)?.[1] ?? 1;
  const signals: BehaviorSignal[] = [];
  for (const behavior of trustBehaviors) {
    const list = [...incidents.values()].filter(incident => incident.behavior === behavior).sort((a, b) => b.points - a.points);
    if (!list.length) continue;
    const points = list.reduce((sum, incident, index) => sum + incident.points * (index === 0 ? config.firstIncidentFactor : 1), 0) * newAccountFactor;
    const stats = reportStats.get(behavior);
    signals.push({ behavior, category: behaviorCategory[behavior], points: round(points), incidents: list.length, reports: stats?.reports ?? 0, reporters: stats?.reporters.size ?? 0 });
  }
  signals.sort((a, b) => b.points - a.points);

  // 4. Credit for clean trades.
  const completed = events.filter((event): event is Extract<TrustEvent, { type: "exchange-completed" }> => event.type === "exchange-completed");
  const clean = completed.filter(event => !event.conversationId || !troubled.has(event.conversationId));
  const credit = Math.min(config.maxCredit, clean.reduce((sum, event) => sum + config.cleanExchangeCredit * decay(event), 0));
  const penalty = signals.reduce((sum, signal) => sum + signal.points, 0);
  const raw = Math.max(0, penalty - credit);

  // 5. Score and band.
  const score = Math.round(100 * (1 - Math.exp(-raw / config.scale)));
  const band: TrustBand = score >= config.reviewAt ? "review" : score >= config.watchAt ? "watch" : "ok";
  const behaviors = signals.filter(signal => signal.points >= config.behaviorTagAt).map(signal => signal.behavior);
  const exchanges = {
    completed: completed.length, clean: clean.length,
    asSeller: new Set(events.filter(event => event.role === "seller" && event.conversationId).map(event => event.conversationId)).size,
    asBuyer: new Set(events.filter(event => event.role === "buyer" && event.conversationId).map(event => event.conversationId)).size,
  };
  return {
    uid: subject.uid, score, band, needsReview: band === "review", behaviors,
    primaryCategory: behaviors.length ? behaviorCategory[behaviors[0]] : null,
    reasons: explain(signals.filter(signal => signal.points >= config.behaviorTagAt), events, exchanges, ageDays, newAccountFactor),
    signals, exchanges, accountAgeDays: Math.floor(ageDays), newAccountFactor, raw: round(raw), eventCount: events.length, computedAt: now,
  };
}

function explain(signals: BehaviorSignal[], events: TrustEvent[], exchanges: TrustScore["exchanges"], ageDays: number, factor: number): string[] {
  const reasons = signals.map(signal => {
    const reports = signal.reports ? ` (${plural(signal.reports, "report")} from ${plural(signal.reporters, "person", "people")})` : "";
    switch (signal.behavior) {
      case "overgrading": {
        const feedback = events.filter((event): event is Extract<TrustEvent, { type: "condition-feedback" }> => event.type === "condition-feedback");
        const worse = feedback.filter(event => conditionGap(event.listedCondition, event.receivedCondition) > 0);
        const most = Math.max(0, ...worse.map(event => conditionGap(event.listedCondition, event.receivedCondition)));
        return worse.length
          ? `Buyers said the item was worse than listed in ${worse.length} of ${plural(feedback.length, "rated sale")}, by up to ${plural(most, "grade")}${reports}.`
          : `Reported for misrepresenting condition${reports}.`;
      }
      case "no-show": {
        const count = events.filter(event => event.type === "no-show").length;
        return count ? `Didn't show up to ${plural(count, "meetup")}${reports}.` : `Reported for not showing up${reports}.`;
      }
      case "fake-payment": {
        const count = events.filter(event => event.type === "payment-failed").length;
        return count ? `${plural(count, "payment")} marked as fake or reversed${reports}.` : `Reported for fake payment${reports}.`;
      }
      case "pickup-price-change": {
        const changes = events.filter((event): event is Extract<TrustEvent, { type: "price-change-at-pickup" }> => event.type === "price-change-at-pickup");
        if (!changes.length) return `Reported for raising the price at pickup${reports}.`;
        const extra = Math.round(changes.reduce((sum, event) => sum + event.demandedPrice - event.agreedPrice, 0) / changes.length);
        return `Asked for more than the agreed price at pickup in ${changes.length} of ${plural(Math.max(exchanges.asSeller, changes.length), "sale")} (about $${extra} more on average)${reports}.`;
      }
      case "aggressive": {
        const count = events.filter(event => event.type === "safety-feedback" && !event.feltSafe).length;
        return count ? `${plural(count, "person", "people")} said they didn't feel safe at the meetup${reports}.` : `Reported for aggressive behavior${reports}.`;
      }
    }
  });
  if (reasons.length && factor > 1) reasons.push(`New account (${plural(Math.floor(ageDays), "day")} old), so each issue counts more.`);
  if (reasons.length && exchanges.clean) reasons.push(`${plural(exchanges.clean, "exchange")} went smoothly.`);
  return reasons;
}

/** Score every subject and return them most suspicious first. */
export function scoreAll(subjects: readonly TrustSubject[], events: readonly TrustEvent[], options: { now?: number; config?: TrustConfig } = {}): TrustScore[] {
  const bySubject = new Map<string, TrustEvent[]>();
  for (const event of events) {
    const list = bySubject.get(event.subjectId) ?? [];
    list.push(event); bySubject.set(event.subjectId, list);
  }
  return subjects.map(subject => scoreUser(subject, bySubject.get(subject.uid) ?? [], options)).sort((a, b) => b.score - a.score || a.uid.localeCompare(b.uid));
}

export const behaviorLabels: Record<TrustBehavior, string> = {
  overgrading: "Condition overstated",
  "no-show": "No-shows",
  "fake-payment": "Fake payment",
  "pickup-price-change": "Price raised at pickup",
  aggressive: "Aggressive in person",
};
