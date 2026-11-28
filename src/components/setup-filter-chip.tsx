"use client";

import { onboardingToFilters, type Onboarding } from "@/lib/onboarding";
import { Icon } from "./ui";

/**
 * Shows that Browse/Discover are pre-filtered from the member's saved setup, with a Reset that only
 * clears the live filters — never the saved onboarding. Hidden once the setup defaults no longer apply.
 */
export function SetupFilterChip({ onboarding, current, onReset }: {
  onboarding: Onboarding | null;
  current: { maxPrice: number | null; area: string; condition: string };
  onReset: () => void;
}) {
  const setup = onboardingToFilters(onboarding);
  const hasDefaults = setup.maxPrice !== null || setup.area !== "" || setup.condition !== "";
  const applied = current.maxPrice === setup.maxPrice && current.area === setup.area && current.condition === setup.condition;
  if (!hasDefaults || !applied) return null;
  return (
    <div className="setup-chip-row">
      <span className="chip selected"><Icon name="sparkles" size={14} />From your setup</span>
      <button type="button" className="text-button" onClick={onReset}>Reset</button>
    </div>
  );
}
