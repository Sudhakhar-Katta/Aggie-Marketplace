"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { categories, conditions, meetupSpots, type ListingInput } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, FurniturePhoto, Icon, Shell } from "./ui";

const initial: ListingInput = { title: "", description: "", price: 0, category: "Seating", condition: "Good", area: meetupSpots[0], dimensions: "" };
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
  return <Shell><div className="page-container narrow-page"><header className="page-heading"><span className="eyebrow">PASS THE COMFORT ON</span><h1>{editId ? "Give your listing a refresh." : "Make room for something new."}</h1><p>{editId ? "Keep your furniture details up to date." : "A few details. A few photos. A new home for your furniture."}</p></header><AccessGate>{editId && !existing && !loading ? <div className="info-note">This listing is unavailable or belongs to another student. <Link className="text-link" href="/profile">Back to your listings</Link></div> : <>
    {demo && <p className="info-note">Local preview: this listing stays in this browser and will not be published to other students.</p>}
    <form className="form-panel" onSubmit={submit}>{error && <div className="inline-error" role="alert">{error}</div>}<div className="form-grid"><div className="form-section-heading"><h2>First, the photos.</h2><p>Help someone picture it in their space.</p></div>
      <label className="form-field full">Photos <small>Use your own accurate photos. Up to 4 JPG, PNG, or WebP images, 5 MB each.</small><div className="upload-zone"><input type="file" accept="image/jpeg,image/png,image/webp" multiple required={!existing} onChange={event => { setFiles(Array.from(event.target.files ?? [])); }} /><p className="upload-feedback" role="status">{files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} selected` : existing ? "Your current photos" : "No photos selected yet"}</p><div className="upload-preview">{(previews.length ? previews : existing?.imageUrls ?? []).map((url, i) => <FurniturePhoto key={url} src={url} title={`Furniture photo ${i + 1}`} />)}</div></div></label>
      <div className="form-section-heading"><h2>A few thoughtful details.</h2><p>The essentials for a confident secondhand find.</p></div><label className="form-field full">Listing title<input required minLength={5} maxLength={100} value={input.title} onChange={event => update({ title: event.target.value })} placeholder="e.g. Solid wood study desk" /></label>
      <label className="form-field">Price ($)<input required type="number" min="0" max="10000" step="0.01" value={Number.isNaN(input.price) ? "" : input.price} onChange={event => update({ price: event.target.value === "" ? NaN : Number(event.target.value) })} /><small>Enter 0 to give it away for free.</small></label>
      <label className="form-field">Category<select value={input.category} onChange={event => update({ category: event.target.value as ListingInput["category"] })}>{categories.slice(1).map(category => <option key={category}>{category}</option>)}</select></label>
      <label className="form-field">Condition<select value={input.condition} onChange={event => update({ condition: event.target.value as ListingInput["condition"] })}>{conditions.map(condition => <option key={condition}>{condition}</option>)}</select></label>
      <label className="form-field">Public meetup spot<select value={input.area} onChange={event => update({ area: event.target.value })}>{meetupSpots.map(spot => <option key={spot}>{spot}</option>)}</select><small>Pickup only, at a public campus spot. Never share your home address.</small></label>
      <label className="form-field full">Dimensions<input required maxLength={100} value={input.dimensions} onChange={event => update({ dimensions: event.target.value })} placeholder="Width × depth × height, including units" /><small>Help another student know if it fits.</small></label>
      <label className="form-field full">Tell us about it<textarea required minLength={20} maxLength={2000} rows={5} value={input.description} onChange={event => update({ description: event.target.value })} placeholder="Materials, wear, and anything a buyer should know…" /></label>
    </div><div className="form-actions"><Link href={existing ? `/listings/${existing.id}` : "/"} className="button">Cancel</Link><button className="button primary" disabled={busy} type="submit">{busy ? "Saving…" : existing ? "Save changes" : demo ? "Create preview listing" : "Publish listing"}<Icon name="arrow" size={18} /></button></div></form></>}
  </AccessGate></div></Shell>;
}
