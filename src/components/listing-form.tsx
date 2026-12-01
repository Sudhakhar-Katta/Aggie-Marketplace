"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { areas, categories, conditions, resolveCondition, type Condition, type ConditionChoice, type Listing, type ListingInput } from "@/lib/domain";
import { useMarketplace } from "./marketplace-provider";
import { AccessGate, FurniturePhoto, Icon, Shell } from "./ui";

// The condition is kept separately: new listings start without one.
type Draft = Omit<ListingInput, "condition" | "conditionSource">;
const initial: Draft = { title: "", description: "", price: 0, category: "Seating", area: "Central Davis", dimensions: "" };
export function ListingForm() {
  const { listings, uid, loading } = useMarketplace();
  const editId = useSearchParams().get("edit");
  const existing = listings.find(item => item.id === editId && item.ownerId === uid);
  return <Shell><div className="page-container narrow-page"><header className="page-heading"><span className="eyebrow">PASS THE COMFORT ON</span><h1>{editId ? "Give your listing a refresh." : "Make room for something new."}</h1><p>{editId ? "Keep your furniture details up to date." : "A few details. A few photos. A new home for your furniture."}</p></header><AccessGate>{editId && !existing && !loading ? <div className="info-note">This listing is unavailable or belongs to another student. <Link className="text-link" href="/profile">Back to your listings</Link></div>
    // Keyed by listing, so live updates to the listing don't erase what the seller is typing.
    : <ListingEditor key={existing?.id ?? "new"} existing={existing} />}</AccessGate></div></Shell>;
}

function ListingEditor({ existing }: { existing?: Listing }) {
  const { demo, saveListing } = useMarketplace();
  const [input, setInput] = useState<Draft>(() => existing ? { title: existing.title, description: existing.description, price: existing.price, category: existing.category, area: existing.area, dimensions: existing.dimensions } : initial);
  const savedChoice: ConditionChoice = existing ? existing.conditionSource ?? existing.condition : "";
  const [choice, setChoice] = useState<ConditionChoice>(savedChoice);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => { const urls = files.map(file => URL.createObjectURL(file)); setPreviews(urls); return () => urls.forEach(url => URL.revokeObjectURL(url)); }, [files]);
  // Once an item is reserved or sold, firestore.rules lock its condition and where the rating came from.
  const locked = Boolean(existing && existing.status !== "available");
  const flagged = existing?.conditionSource === "ai-estimate";
  // An AI estimate only describes the photos it came from, so new photos need a new rating.
  const estimate: Condition | undefined = flagged && !files.length ? existing.condition : undefined;
  function update(values: Partial<Draft>) { setInput(current => ({ ...current, ...values })); }
  function choosePhotos(next: File[]) {
    setFiles(next);
    if (choice === "ai-estimate") setChoice("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (locked && flagged && files.length) { setError("This item was reserved or sold while you were editing, so its photos can’t be changed. Reload the page to edit the other details."); return; }
    const condition = resolveCondition(locked ? savedChoice : choice, estimate);
    if (!condition) { setError("Choose the item's condition."); return; }
    setBusy(true);
    try { const id = await saveListing({ ...input, ...condition }, files, existing); router.push(`/listings/${id}`); }
    catch (error) { setError((error as Error).message); }
    finally { setBusy(false); }
  }
  return <>
    {demo && <p className="info-note">Local preview: this listing stays in this browser and will not be published to other students.</p>}
    <form className="form-panel" onSubmit={submit}>{error && <div className="inline-error" role="alert">{error}</div>}<div className="form-grid"><div className="form-section-heading"><h2>First, the photos.</h2><p>Help someone picture it in their space.</p></div>
      <label className="form-field full">Photos <small>Use your own accurate photos. Up to 4 JPG, PNG, or WebP images, 5 MB each.</small><div className="upload-zone"><input type="file" accept="image/jpeg,image/png,image/webp" multiple required={!existing} disabled={locked && flagged} onChange={event => choosePhotos(Array.from(event.target.files ?? []))} /><p className="upload-feedback" role="status">{files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} selected` : existing ? "Your current photos" : "No photos selected yet"}</p><div className="upload-preview">{(previews.length ? previews : existing?.imageUrls ?? []).map((url, i) => <FurniturePhoto key={url} src={url} title={`Furniture photo ${i + 1}`} />)}</div></div></label>
      <div className="form-section-heading"><h2>A few thoughtful details.</h2><p>The essentials for a confident secondhand find.</p></div><label className="form-field full">Listing title<input required minLength={5} maxLength={100} value={input.title} onChange={event => update({ title: event.target.value })} placeholder="e.g. Solid wood study desk" /></label>
      <label className="form-field">Price ($)<input required type="number" min="0" max="10000" step="0.01" value={Number.isNaN(input.price) ? "" : input.price} onChange={event => update({ price: event.target.value === "" ? NaN : Number(event.target.value) })} /><small>Enter 0 to give it away for free.</small></label>
      <label className="form-field">Category<select value={input.category} onChange={event => update({ category: event.target.value as ListingInput["category"] })}>{categories.slice(1).map(category => <option key={category}>{category}</option>)}</select></label>
      <label className="form-field">Condition<select required disabled={locked} value={locked ? savedChoice : choice} onChange={event => setChoice(event.target.value as ConditionChoice)}><option value="">Choose a condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}{estimate && <option value="ai-estimate">Keep AI estimate ({estimate})</option>}</select>{locked && <small>{flagged ? "The condition and photos can’t be changed after an item is reserved or sold." : "The condition can’t be changed after an item is reserved or sold."}</small>}</label>
      <label className="form-field">General pickup area<select value={input.area} onChange={event => update({ area: event.target.value })}>{areas.map(area => <option key={area}>{area}</option>)}</select><small>Keep your exact address private.</small></label>
      <label className="form-field full">Dimensions<input required maxLength={100} value={input.dimensions} onChange={event => update({ dimensions: event.target.value })} placeholder="Width × depth × height, including units" /><small>Help another student know if it fits.</small></label>
      <label className="form-field full">Tell us about it<textarea required minLength={20} maxLength={2000} rows={5} value={input.description} onChange={event => update({ description: event.target.value })} placeholder="Materials, wear, and anything a buyer should know…" /></label>
    </div><div className="form-actions"><Link href={existing ? `/listings/${existing.id}` : "/"} className="button">Cancel</Link><button className="button primary" disabled={busy} type="submit">{busy ? "Saving…" : existing ? "Save changes" : demo ? "Create preview listing" : "Publish listing"}<Icon name="arrow" size={18} /></button></div></form>
  </>;
}
