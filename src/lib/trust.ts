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
  /** conditionSource is saved when the report is made. "Worse condition" reports about an AI-estimated condition add no points. */
  | { type: "user-report"; reason: UserReportReason; note?: string; conditionSource?: "ai-estimate" }
);

/** A "worse condition" report about an AI-estimated condition. It adds no points, so /admin always lists it separately. */
export type AiConditionReport = Extract<TrustEvent, { type: "user-report" }>;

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

export type SuggestedAction = "no-action" | "review" | "warn";
export type ModeratorDecision = "warned" | "needs-review" | "no-action";
export const suggestedActionLabels: Record<SuggestedAction, string> = { "no-action": "No action", review: "Look closer", warn: "Warn" };
export const decisionLabels: Record<ModeratorDecision, string> = { warned: "Warned", "needs-review": "Needs more review", "no-action": "No action" };

/** trustFindings/{uid}: Claude's review of a flagged student (ml/trust/reviewer.py) plus the moderator's decision. */
export interface TrustFinding {
  uid: string;
  displayName: string;
  summary: string;
  suggestedAction: SuggestedAction;
  confidence: "low" | "medium" | "high";
  behaviors: TrustBehavior[];
  evidence: { conversation: string; conversationId?: string; quote: string; why: string }[];
  conditionChecks: { listing: string; statedCondition: string; assessment: "matches" | "worse-than-stated" | "cannot-tell"; note: string }[];
  caveats: string;
  model?: string;
  scoreAtReview: number;
  reviewedAt: number;
  status: "open" | "decided";
  moderatorDecision: ModeratorDecision | null;
  decidedBy: string | null;
  decidedAt: number | null;
  demo: boolean;
}

/** chatFlags/{conversationId}_{messageId}: a message the chat monitor (ml/trust/chat_monitor.py) thinks a moderator should see. */
export interface ChatFlag {
  conversationId: string;
  messageId: string;
  senderId: string;
  text: string;
  category: "price-pressure" | "payment-scam" | "aggressive" | "off-platform" | "personal-info" | "other";
  severity: "low" | "medium" | "high";
  explanation: string;
  status: "open" | "dismissed" | "handled";
  demo: boolean;
}
export const chatFlagLabels: Record<ChatFlag["category"], string> = {
  "price-pressure": "Price pressure", "payment-scam": "Payment scam", aggressive: "Aggressive", "off-platform": "Unsafe meetup or off-app",
  "personal-info": "Asking for private info", other: "Other risk",
};

/** Preview /admin data, exported by Python (`python -m ml.trust.export_preview`). Findings and chat flags are present
 * only after a real Claude run (`python -m ml.trust.agent --offline --export-preview`); they're never made up. */
export const previewTrustScores = preview.scores as TrustScoreDoc[];
export const previewFindings = (preview as { findings?: unknown[] }).findings as TrustFinding[] ?? [];
export const previewChatFlags = (preview as { chatFlags?: unknown[] }).chatFlags as ChatFlag[] ?? [];
