"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { categories, type Category, type ShoppingFilters } from "@/lib/domain";
import { activeFilterChips, priceChoices, priceRangeLabel, setupApplied, setupHasFilters } from "@/lib/filter-chips";
import { FilterControls } from "./filter-controls";
import { Icon } from "./ui";

/**
 * One filter model for Browse, Saved and Discover (DESIGN.md "Filter bar"): a compact bar with the two
 * filters people change most (category, budget) and a "Filters" button that opens every filter in a sheet,
 * then one row of removable chips that shows what is narrowing the results. Nothing is shown twice.
 */
export interface FilterBarProps {
  filters: ShoppingFilters;
  update: (value: Partial<ShoppingFilters>) => void;
  reset: () => void;
  /** Browse and Saved search from the bar. */
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  showMinimumPrice?: boolean;
  /** The sheet's closing button, e.g. "Show 12 results". */
  doneLabel: string;
}

export function FilterBar({ filters, update, reset, search, showMinimumPrice = false, doneLabel }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const count = activeFilterChips(filters).length;
  const min = filters.minPrice ?? null;
  const preset = min === null && priceChoices.some(choice => choice.value === filters.maxPrice);
  return <div className={`filter-bar${search ? " has-search" : ""}`}>
    {search && <label className="search-box"><Icon name="search" size={20} /><span className="sr-only">Search furniture</span><input type="search" placeholder={search.placeholder} value={search.value} onChange={event => search.onChange(event.target.value)} />{search.value && <button type="button" aria-label="Clear search" onClick={() => search.onChange("")}><Icon name="close" size={18} /></button>}</label>}
    <div className="filter-bar-controls">
      <div className="bar-select">
        <select aria-label="Category" value={filters.category} onChange={event => update({ category: event.target.value as Category | "All furniture" })}>{categories.map(category => <option key={category} value={category}>{category}</option>)}</select>
      </div>
      <div className="bar-select">
        <select aria-label="Price" value={preset ? String(filters.maxPrice) : "custom"} onChange={event => { const value = event.target.value; if (value !== "custom") update({ minPrice: null, maxPrice: value === "null" ? null : Number(value) }); }}>
          {priceChoices.map(choice => <option key={choice.label} value={String(choice.value)}>{choice.label}</option>)}
          {!preset && <option value="custom">{priceRangeLabel(min, filters.maxPrice)}</option>}
        </select>
      </div>
      <button ref={trigger} type="button" className="button filter-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Icon name="filter" size={18} />Filters{count > 0 && <> <span className="count">{count}<span className="sr-only"> active</span></span></>}
      </button>
    </div>
    {open && <FilterSheet filters={filters} update={update} reset={reset} showMinimumPrice={showMinimumPrice} doneLabel={doneLabel} onClose={() => { setOpen(false); trigger.current?.focus(); }} />}
  </div>;
}

/** Every filter in a modal sheet: bottom sheet on phones, side panel from tablet up. Focus is trapped, Esc closes. */
function FilterSheet({ filters, update, reset, showMinimumPrice, doneLabel, onClose }: Omit<FilterBarProps, "search"> & { onClose: () => void }) {
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("button")?.focus();
    return () => { document.body.style.overflow = overflow; };
  }, []);
  return <>
    <button type="button" className="sheet-scrim" aria-label="Close filters" tabIndex={-1} onClick={onClose} />
    <aside ref={sheet} role="dialog" aria-modal="true" aria-label="Furniture filters" className="filter-sheet" onKeyDown={event => {
      if (event.key === "Escape") { event.stopPropagation(); onClose(); return; }
      if (event.key !== "Tab") return;
      const focusable = sheet.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input,select");
      if (!focusable?.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <FilterControls filters={filters} update={update} reset={reset} showMinimumPrice={showMinimumPrice} onClose={onClose} />
      <button type="button" className="button primary sheet-done" onClick={onClose}>{doneLabel}</button>
    </aside>
  </>;
}

/**
 * The removable chips. When the live budget/area/condition are the saved setup's, the row says so once
 * ("From your setup"); "Reset to my setup" brings them back after a change. Clearing never edits the saved setup.
 */
export function ActiveFilters({ filters, update, setup, onClearAll, onResetToSetup, trailing }: {
  filters: ShoppingFilters;
  update: (value: Partial<ShoppingFilters>) => void;
  setup: Pick<ShoppingFilters, "maxPrice" | "area" | "condition">;
  onClearAll: () => void;
  onResetToSetup: () => void;
  trailing?: ReactNode;
}) {
  const chips = activeFilterChips(filters);
  const fromSetup = setupApplied(filters, setup);
  const canRestore = setupHasFilters(setup) && !fromSetup;
  if (!chips.length && !canRestore && !trailing) return null;
  return <div className={`active-filters${fromSetup ? " setup-chip-row" : ""}`}>
    {(chips.length > 0 || canRestore) && <div className="active-filter-list" role="group" aria-label="Active filters">
      {fromSetup && <span className="setup-label"><Icon name="sparkles" size={14} />From your setup</span>}
      {chips.map(chip => <button key={chip.key} type="button" className="chip filter-chip" aria-label={`Remove filter: ${chip.label}`} onClick={() => update(chip.clear)}>{chip.label}<Icon name="close" size={14} /></button>)}
      {chips.length > 0 && <button type="button" className="text-button" onClick={onClearAll}>Clear all</button>}
      {canRestore && <button type="button" className="text-button" onClick={onResetToSetup}>Reset to my setup</button>}
    </div>}
    {trailing && <div className="active-filters-trailing">{trailing}</div>}
  </div>;
}
