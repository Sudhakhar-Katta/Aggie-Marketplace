import { areas, categories, conditions, type ShoppingFilters } from "./domain.ts";

/** Bump only with an explicit migration; firestore.rules pins onboardingVersion to this value. */
export const ONBOARDING_VERSION = 1;

/** One screen per step; progress reads "Step N of 5". Step 2 is UC Davis Google sign-in, then the first name. */
export const onboardingSteps = ["welcome", "account", "intent", "setup", "guidelines"] as const;
export type OnboardingStepId = (typeof onboardingSteps)[number];
export const STEP_COUNT = onboardingSteps.length;
/** 1-based step number for a step id. */
export const stepNumber = (id: OnboardingStepId): number => onboardingSteps.indexOf(id) + 1;

export const intents = ["buy", "sell", "both"] as const;
export type Intent = (typeof intents)[number];

export const moveTimings = ["this-quarter", "next-quarter", "browsing"] as const;
export type MoveTiming = (typeof moveTimings)[number];

/** Steps 3 (intent) and 4 (setup) may be skipped; the id is recorded in skippedSteps. */
export const skippableSteps = ["intent", "setup"] as const;
export type SkippableStep = (typeof skippableSteps)[number];

/**
 * skippedSteps also records a step answered with Continue ("intent:answered"), so a resume never shows it again,
 * even when every answer matches the defaults. At most four distinct ids, well inside the rules' limit of 6.
 */
export const answeredMarker = (id: SkippableStep) => `${id}:answered` as const;
const stepMarkers: readonly string[] = skippableSteps.flatMap(id => [id, answeredMarker(id)]);

/** skippedSteps after skipping or answering `id`: known ids only, deduplicated, never more than 6. */
export function recordStep(skippedSteps: readonly string[], id: SkippableStep, how: "skipped" | "answered"): string[] {
  const add = how === "skipped" ? id : answeredMarker(id);
  const drop = how === "skipped" ? answeredMarker(id) : id;
  return [...new Set([...skippedSteps, add])].filter(step => step !== drop && stepMarkers.includes(step)).slice(0, 6);
}

/** The five real categories (domain's first entry is the "All furniture" sentinel). */
export const onboardingCategories = categories.slice(1) as readonly string[];

/** Budget choices map to the maxPrice stored on the profile (null = "Any"). */
export const budgetOptions = [
  { label: "Free", value: 0 },
  { label: "Under $25", value: 25 },
  { label: "Under $50", value: 50 },
  { label: "Under $100", value: 100 },
  { label: "Any", value: null },
] as const;
export const validMaxPrices = [0, 25, 50, 100] as const;

export const moveTimingLabels: Record<MoveTiming, string> = {
  "this-quarter": "This quarter",
  "next-quarter": "Next quarter",
  browsing: "Just browsing",
};

export interface Onboarding {
  onboardingVersion: number;
  intent: Intent;
  moveTiming?: MoveTiming;
  categories: string[];
  maxPrice: number | null;
  area: string;
  minCondition: string;
  guidelinesAcceptedAt: number;
  completedAt: number | null;
  skippedSteps: string[];
  checklistDismissed: boolean;
  updatedAt: number;
}

/** Every writable key — kept in lockstep with validOnboarding() in firestore.rules. */
export const ONBOARDING_KEYS = [
  "onboardingVersion",
  "intent",
  "moveTiming",
  "categories",
  "maxPrice",
  "area",
  "minCondition",
  "guidelinesAcceptedAt",
  "completedAt",
  "skippedSteps",
  "checklistDismissed",
  "updatedAt",
] as const;

export const defaultOnboarding: Onboarding = {
  onboardingVersion: ONBOARDING_VERSION,
  intent: "both",
  categories: [],
  maxPrice: null,
  area: "",
  minCondition: "",
  guidelinesAcceptedAt: 0,
  completedAt: null,
  skippedSteps: [],
  checklistDismissed: false,
  updatedAt: 0,
};

const isIntent = (value: unknown): value is Intent => intents.includes(value as Intent);
const isMoveTiming = (value: unknown): value is MoveTiming => moveTimings.includes(value as MoveTiming);
const isValidMaxPrice = (value: unknown): value is number | null => value === null || validMaxPrices.includes(value as 0 | 25 | 50 | 100);
const isValidArea = (value: unknown): value is string => value === "" || areas.includes(value as (typeof areas)[number]);
const isValidCondition = (value: unknown): value is string => value === "" || conditions.includes(value as (typeof conditions)[number]);
const isValidCategoryList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 5 && value.every(item => onboardingCategories.includes(item));

/**
 * Strict predicate mirroring firestore.rules#validOnboarding. A value that passes here is
 * exactly what the owner is allowed to create/update on users/{uid}.
 */
export function validateOnboarding(data: unknown): data is Onboarding {
  if (typeof data !== "object" || data === null) return false;
  const value = data as Record<string, unknown>;
  if (Object.keys(value).some(key => !(ONBOARDING_KEYS as readonly string[]).includes(key))) return false;
  if (value.onboardingVersion !== ONBOARDING_VERSION) return false;
  if (!isIntent(value.intent)) return false;
  if ("moveTiming" in value && value.moveTiming !== undefined && !isMoveTiming(value.moveTiming)) return false;
  if (!isValidCategoryList(value.categories)) return false;
  if (!isValidMaxPrice(value.maxPrice)) return false;
  if (!isValidArea(value.area)) return false;
  if (!isValidCondition(value.minCondition)) return false;
  if (typeof value.guidelinesAcceptedAt !== "number") return false;
  if (!(value.completedAt === null || typeof value.completedAt === "number")) return false;
  if (!Array.isArray(value.skippedSteps) || value.skippedSteps.length > 6 || !value.skippedSteps.every(step => typeof step === "string")) return false;
  if (typeof value.checklistDismissed !== "boolean") return false;
  if (typeof value.updatedAt !== "number") return false;
  return true;
}

/** Coerce any stored/partial value into a valid, complete Onboarding (invalid fields fall back to defaults). */
export function normalizeOnboarding(input: unknown): Onboarding {
  const value = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const result: Onboarding = {
    onboardingVersion: ONBOARDING_VERSION,
    intent: isIntent(value.intent) ? value.intent : defaultOnboarding.intent,
    categories: Array.isArray(value.categories)
      ? value.categories.filter((item): item is string => typeof item === "string" && onboardingCategories.includes(item)).slice(0, 5)
      : [],
    maxPrice: isValidMaxPrice(value.maxPrice) ? value.maxPrice : null,
    area: isValidArea(value.area) ? value.area : "",
    minCondition: isValidCondition(value.minCondition) ? value.minCondition : "",
    guidelinesAcceptedAt: typeof value.guidelinesAcceptedAt === "number" ? value.guidelinesAcceptedAt : 0,
    completedAt: typeof value.completedAt === "number" ? value.completedAt : null,
    skippedSteps: Array.isArray(value.skippedSteps)
      ? value.skippedSteps.filter((step): step is string => typeof step === "string").slice(0, 6)
      : [],
    checklistDismissed: value.checklistDismissed === true,
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
  };
  if (isMoveTiming(value.moveTiming)) result.moveTiming = value.moveTiming;
  return result;
}

/** Shopping defaults derived from a saved setup: budget, area and condition (not category). */
export function onboardingToFilters(onboarding: Onboarding | null): Pick<ShoppingFilters, "maxPrice" | "area" | "condition"> {
  if (!onboarding) return { maxPrice: null, area: "", condition: "" };
  return { maxPrice: onboarding.maxPrice, area: onboarding.area, condition: onboarding.minCondition };
}

/** True when the owner has chosen any setup value (used to tell a touched step 5 from an untouched one). */
export function isSetupTouched(onboarding: Onboarding): boolean {
  return (
    onboarding.categories.length > 0 ||
    onboarding.maxPrice !== null ||
    onboarding.area !== "" ||
    onboarding.minCondition !== ""
  );
}

/**
 * Resume point for a member who hasn't finished. Steps 1–2 are welcome/account and are complete
 * once signed in with UC Davis Google and named (`named: false` goes back to the name box in step 2);
 * the later steps are inferred from saved data.
 */
export function firstUnfinishedStep(onboarding: Onboarding, context: { signedIn: boolean; member: boolean; named?: boolean }): number {
  if (!context.signedIn) return stepNumber("welcome");
  if (!context.member || context.named === false) return stepNumber("account");
  if (onboarding.completedAt !== null || onboarding.guidelinesAcceptedAt > 0) return stepNumber("guidelines");
  const marked = (id: SkippableStep) => onboarding.skippedSteps.includes(id) || onboarding.skippedSteps.includes(answeredMarker(id));
  const setupDone = marked("setup") || isSetupTouched(onboarding);
  const intentDone = marked("intent") || setupDone;
  if (!intentDone) return stepNumber("intent");
  if (!setupDone) return stepNumber("setup");
  return stepNumber("guidelines");
}

export function isOnboardingComplete(onboarding: Onboarding | null): boolean {
  return onboarding?.completedAt != null;
}
