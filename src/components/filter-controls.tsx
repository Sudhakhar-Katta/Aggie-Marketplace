"use client";
import { useId } from "react";
import { areas, categories, conditions, type Filters } from "@/lib/domain";
import { Icon } from "./ui";

type FilterValues = Pick<Filters, "category" | "maxPrice" | "area"> & Partial<Pick<Filters, "condition">>;

export function FilterControls({ filters, update, reset, showCondition = true }: {
  filters: FilterValues;
  update: (value: Partial<Filters>) => void;
  reset: () => void;
  showCondition?: boolean;
}) {
  const id = useId();
  return <div className="filter-controls">
    <div className="filter-heading"><h2>Filters</h2><button type="button" className="text-button" onClick={reset}>Reset all</button></div>
    <fieldset><legend>Category</legend>{categories.map(category => <label className="radio-row" key={category}><input type="radio" name={`category-${id}`} checked={filters.category === category} onChange={() => update({ category })} /><span>{category}</span></label>)}</fieldset>
    <fieldset><legend>Price range</legend><label htmlFor={`max-price-${id}`} className="field-label">Maximum price</label><div className="price-input"><span>$</span><input id={`max-price-${id}`} type="number" min="0" max="10000" placeholder="Any price" value={filters.maxPrice ?? ""} onChange={event => update({ maxPrice: event.target.value === "" ? null : Number(event.target.value) })} /></div></fieldset>
    {showCondition && <fieldset><legend>Condition</legend><select aria-label="Filter by condition" value={filters.condition ?? ""} onChange={event => update({ condition: event.target.value })}><option value="">Any condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}</select></fieldset>}
    <fieldset><legend>Pickup area</legend><select aria-label="Filter by pickup area" value={filters.area} onChange={event => update({ area: event.target.value })}><option value="">Anywhere in Davis</option>{areas.map(area => <option key={area}>{area}</option>)}</select></fieldset>
    <div className="sidebar-note"><Icon name="leaf" size={23} /><h3>A little less new.<br />A little more you.</h3><p>Give good furniture another chapter.</p></div>
  </div>;
}
