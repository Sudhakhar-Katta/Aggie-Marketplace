"use client";

import { useId } from 'react';
import { areas, categories, conditions, filterPriceError, type ShoppingFilters } from '@/lib/domain';
import { Icon } from './ui';

export interface FilterControlsProps {
  filters: ShoppingFilters;
  update: (value: Partial<ShoppingFilters>) => void;
  reset: () => void;
  showMinimumPrice?: boolean;
  onClose?: () => void;
}

export function FilterControls({ filters, update, reset, showMinimumPrice = false, onClose }: FilterControlsProps) {
  const id = useId();
  const priceError = filterPriceError(filters);
  return <div className="filter-controls">
    <div className="filter-heading"><h2>Filters</h2><button type="button" className="text-button" onClick={reset}>Reset all</button>{onClose && <button type="button" className="button close-filters" aria-label="Close filters" onClick={onClose}><Icon name="close" size={18} /></button>}</div>
    <fieldset><legend>Category</legend>{categories.map(category => <label className="radio-row" key={category}><input type="radio" name={`${id}-category`} checked={filters.category === category} onChange={() => update({ category })} /><span>{category}</span></label>)}</fieldset>
    <fieldset><legend>Price range</legend>
      {showMinimumPrice && <><label htmlFor={`${id}-min-price`} className="field-label">Minimum price</label><div className="price-input"><span aria-hidden="true">$</span><input id={`${id}-min-price`} type="number" min="0" max="10000" step="0.01" placeholder="Any minimum" value={filters.minPrice ?? ''} aria-invalid={!!priceError} aria-describedby={priceError ? `${id}-price-error` : undefined} onChange={event => update({ minPrice: event.target.value === '' ? null : Number(event.target.value) })} /></div></>}
      <label htmlFor={`${id}-max-price`} className="field-label">Maximum price</label><div className="price-input"><span aria-hidden="true">$</span><input id={`${id}-max-price`} type="number" min="0" max="10000" step="0.01" placeholder="Any price" value={filters.maxPrice ?? ''} aria-invalid={!!priceError} aria-describedby={priceError ? `${id}-price-error` : undefined} onChange={event => update({ maxPrice: event.target.value === '' ? null : Number(event.target.value) })} /></div>
      {priceError && <p className="inline-error" id={`${id}-price-error`} role="alert">{priceError}</p>}
    </fieldset>
    <fieldset><legend>Condition</legend><select aria-label="Filter by condition" value={filters.condition} onChange={event => update({ condition: event.target.value })}><option value="">Any condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}</select></fieldset>
    <fieldset><legend>Pickup area</legend><select aria-label="Filter by pickup area" value={filters.area} onChange={event => update({ area: event.target.value })}><option value="">Anywhere in Davis</option>{areas.map(area => <option key={area}>{area}</option>)}</select></fieldset>
  </div>;
}
