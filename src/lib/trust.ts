// User trust scoring: shared types for the web app.
//
// The scoring, simulator and evaluation live in Python (ml/trust/). The Python job writes trustEvents and
// trustScores to Firestore; this app only reads trustScores on the /admin moderation page. A score only puts a
// person in front of a human moderator. Nothing bans, hides or restricts anyone automatically.
import type { Condition } from "./domain.ts";
import preview from "./trust-preview.json" with { type: "json" };

/** Keep in lockstep with BEHAVIORS / BEHAVIOR_LABELS in ml/trust/events.py. */
export const trustBehaviors = ["overgrading", "no-show", "fake-payment", "pickup-price-change", "aggressive"] as const;
export type TrustBehavior = (typeof trustBehaviors)[number];
export type TrustCategory = "soft-scam" | "hard-scam" | "bad-behavior";
export const behaviorLabels: Record<TrustBehavior, string> = {
  overgrading: "Condition overstated",
  "no-show": "No-shows",
  "fake-payment": "Fake payment",
  "pickup-price-change": "Price raised at pickup",
  aggressive: "Aggressive in person",
};

/** Report reasons (ml/trust/events.py USER_REPORT_REASONS), for a future report form. */
export const userReportReasons = {
  "condition-misrepresented": "The item was in worse condition than listed",
  "no-show": "They didn't show up to the meetup",
  "fake-payment": "The payment was fake or reversed",
  "price-changed-at-pickup": "They asked for more money at pickup",
  aggressive: "They were aggressive or made me feel unsafe",
} as const;
export type UserReportReason = keyof typeof userReportReasons;

/** A trustEvents document. Validated by validate_trust_event() in ml/trust/events.py. */
export type TrustEvent = {
  id: string; subjectId: string; actorId: string; role: "buyer" | "seller";
  conversationId?: string; listingId?: string; createdAt: number; source: "app" | "simulator"; demo: boolean;
} & (
  | { type: "exchange-completed"; agreedPrice: number; finalPrice: number }
  | { type: "no-show" }
  | { type: "price-change-at-pickup"; agreedPrice: number; demandedPrice: number }
  | { type: "payment-failed" }
  | { type: "condition-feedback"; listedCondition: Condition; receivedCondition: Condition | "Poor" }
  | { type: "safety-feedback"; feltSafe: boolean }
  | { type: "user-report"; reason: UserReportReason; note?: string }
);

export type TrustBand = "ok" | "watch" | "review";
/** A trustScores/{uid} document, written by score_document() in ml/trust/scoring.py. Never contains ground truth. */
export interface TrustScoreDoc {
  uid: string;
  displayName: string;
  /** 0 (nothing suspicious) to 100. Higher is more suspicious. */
  score: number;
  band: TrustBand;
  /** True when the person should appear on the moderation page. A moderator always decides. */
  needsReview: boolean;
  behaviors: TrustBehavior[];
  primaryCategory: TrustCategory | null;
  reasons: string[];
  eventCount: number;
  accountAgeDays: number;
  computedAt: number;
  source: "app" | "simulator";
  demo: boolean;
}

/** Flagged simulated students for the preview /admin page, exported by `python -m ml.trust.export_preview`. */
export const previewTrustScores = preview.scores as TrustScoreDoc[];
