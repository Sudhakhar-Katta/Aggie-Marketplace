"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { areas, categories, conditions, type ListingInput } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, FurniturePhoto, Icon, Shell } from "./ui";

const initial: ListingInput = { title: "", description: "", price: 0, category: "Seating", condition: "Good", area: "Central Davis", dimensions: "" };
export function ListingForm() {
  const { listings, uid, demo, loading, saveListing } = useMarketplace();
  const editId = useSearchParams().get("edit");
  const existing = listings.find(item => item.id === editId && item.ownerId === uid);
  const [input, setInput] = useState<ListingInput>(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => { if (existing) setInput({ title: existing.title, description: existing.description, price: existing.price, category: existing.category, condition: existing.condition, area: existing.area, dimensions: existing.dimensions }); }, [existing]);
  useEffect(() => { const urls = files.map(file => URL.createObjectURL(file)); setPreviews(urls); return () => urls.forEach(url => URL.revokeObjectURL(url)); }, [files]);
  function update(values: Partial<ListingInput>) { setInput(current => ({ ...current, ...values })); }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try { const id = await saveListing(input, files, existing); router.push(`/listings/${id}`); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <Shell><div className="page-container narrow-page"><header className="page-heading"><h1>{editId ? "Edit your listing" : "Sell furniture"}</h1><p>{editId ? "Update the details students see." : "Photos, the basics, and where to pick it up."}</p></header><AccessGate>{editId && !existing && !loading ? <div className="info-note">This listing is unavailable or belongs to another student. <Link className="text-link" href="/profile">Back to your listings</Link></div> : <>
    {demo && <p className="info-note">Preview: this listing stays in this browser and isn't shown to other students.</p>}
    <form className="sell-form" onSubmit={submit}>{error && <div className="inline-error" role="alert">{error}</div>}
      <section className="form-panel sell-card" aria-labelledby="sell-photos"><div className="form-section-heading"><h2 id="sell-photos">Your photos</h2><p>Use your own photos of the actual piece. The first one is the cover.</p></div>
        <label className="upload-zone" htmlFor="listing-photos"><input id="listing-photos" className="upload-input" type="file" accept="image/jpeg,image/png,image/webp" multiple required={!existing} aria-label="Photos, up to 4" aria-describedby="listing-photos-help listing-photos-status" onChange={event => { setFiles(Array.from(event.target.files ?? [])); }} />
          <span className="upload-icon" aria-hidden="true"><Icon name="plus" size={26} /></span><span className="upload-title">{files.length || existing ? "Replace photos" : "Add photos"}</span><span className="upload-help" id="listing-photos-help">Up to 4 JPG, PNG or WebP images, 5 MB each.</span></label>
        <p className="upload-feedback" id="listing-photos-status" role="status">{files.length ? `${files.length} of 4 photos selected` : existing ? "Showing your current photos" : "No photos selected yet"}</p>
        {(previews.length > 0 || (existing?.imageUrls.length ?? 0) > 0) && <div className="upload-preview">{(previews.length ? previews : existing?.imageUrls ?? []).map((url, i) => <figure key={url}><FurniturePhoto src={url} title={`Furniture photo ${i + 1}`} />{i === 0 && <figcaption>Cover</figcaption>}</figure>)}</div>}
      </section>
      <section className="form-panel sell-card" aria-labelledby="sell-details"><div className="form-section-heading"><h2 id="sell-details">The basics</h2></div><div className="form-grid">
        <label className="form-field full">Listing title<input required minLength={5} maxLength={100} value={input.title} onChange={event => update({ title: event.target.value })} placeholder="e.g. Solid wood study desk" /></label>
        <label className="form-field">Price ($)<input required type="number" inputMode="decimal" min="0" max="10000" step="0.01" value={Number.isNaN(input.price) ? "" : input.price} onChange={event => update({ price: event.target.value === "" ? NaN : Number(event.target.value) })} /><small>Enter 0 to give it away for free.</small></label>
        <label className="form-field">Category<select value={input.category} onChange={event => update({ category: event.target.value as ListingInput["category"] })}>{categories.slice(1).map(category => <option key={category}>{category}</option>)}</select></label>
        <label className="form-field full">Condition<select value={input.condition} onChange={event => update({ condition: event.target.value as ListingInput["condition"] })}>{conditions.map(condition => <option key={condition}>{condition}</option>)}</select></label>
      </div></section>
      <section className="form-panel sell-card" aria-labelledby="sell-pickup"><div className="form-section-heading"><h2 id="sell-pickup">Pickup and details</h2></div><div className="form-grid">
        <label className="form-field">General pickup area<select value={input.area} onChange={event => update({ area: event.target.value })}>{areas.map(area => <option key={area}>{area}</option>)}</select><small>Keep your exact address private.</small></label>
        <label className="form-field">Dimensions<input required maxLength={100} value={input.dimensions} onChange={event => update({ dimensions: event.target.value })} placeholder="W × D × H, with units" /><small>Helps a buyer know if it fits.</small></label>
        <label className="form-field full">Tell us about it<textarea required minLength={20} maxLength={2000} rows={5} value={input.description} onChange={event => update({ description: event.target.value })} placeholder="Materials, wear, and anything a buyer should know…" /></label>
      </div></section>
      <div className="form-actions sell-actions"><Link href={existing ? `/listings/${existing.id}` : "/"} className="button">Cancel</Link><button className="button primary" disabled={busy} type="submit">{busy ? "Saving…" : existing ? "Save changes" : demo ? "Create preview listing" : "Publish listing"}<Icon name="arrow" size={18} /></button></div></form></>}
  </AccessGate></div></Shell>;
}
