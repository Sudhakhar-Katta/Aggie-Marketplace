"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { claudePhoto } from "@/lib/claude-photo";
import { areas, categories, conditions, resolveCondition, validateListing, validatePhotos, type Condition, type ConditionChoice, type Listing, type ListingInput } from "@/lib/domain";
import { compareRating, featuresOff, fillEmpty, SUGGESTIONS_UNAVAILABLE, type SuggestedDetails, type Suggestions } from "@/lib/listing-suggestions";
import { useMarketplace } from "./marketplace-provider";
import { PriceGuide } from "./price-guide";
import { AccessGate, FurniturePhoto, Icon, Shell } from "./ui";

// The condition is kept separately: new listings start without one.
type Draft = Omit<ListingInput, "condition" | "conditionSource">;
const initial: Draft = { title: "", description: "", price: 0, category: "Seating", area: "Central Davis", dimensions: "" };
/** Claude's answer for one set of photos. */
type Answer = { result: Suggestions } | { error: string };
/** How long publishing waits for the photo check. */
const CHECK_WAIT_MS = 15_000;

async function requestSuggestions(listingId: string, files: File[], getToken: () => Promise<string>, signal: AbortSignal): Promise<Answer> {
  try {
    // One at a time, because full-size photos use a lot of memory.
    const photos: string[] = [];
    for (const file of files) photos.push(await claudePhoto(file));
    const token = await getToken();
    // Nothing has been sent yet. If the seller skipped, left or changed photos, fetch stops here without sending anything.
    const response = await fetch("/api/listing-suggestions", { method: "POST", cache: "no-store", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ listingId, photos }) });
    const body = await response.json();
    return response.ok ? { result: body } : { error: body.error ?? SUGGESTIONS_UNAVAILABLE };
  } catch { return { error: SUGGESTIONS_UNAVAILABLE }; }
}

export function ListingForm() {
  const { listings, uid, loading } = useMarketplace();
  const editId = useSearchParams().get("edit");
  const existing = listings.find(item => item.id === editId && item.ownerId === uid);
  return <Shell><div className="page-container narrow-page"><header className="page-heading"><span className="eyebrow">PASS THE COMFORT ON</span><h1>{editId ? "Give your listing a refresh." : "Make room for something new."}</h1><p>{editId ? "Keep your furniture details up to date." : "A few details. A few photos. A new home for your furniture."}</p></header><AccessGate>{editId && !existing && !loading ? <div className="info-note">This listing is unavailable or belongs to another student. <Link className="text-link" href="/profile">Back to your listings</Link></div>
    // Keyed by listing, so live updates to the listing don't erase what the seller is typing.
    : <ListingEditor key={existing?.id ?? "new"} existing={existing} />}</AccessGate></div></Shell>;
}

function ReasonList({ reasons }: { reasons: string[] }) {
  return reasons.length > 0 && <ul className="suggestion-list">{reasons.map((reason, i) => <li key={i}>{reason}</li>)}</ul>;
}
function SuggestionResult({ result, draft, onUse, onCopy }: { result: Suggestions; draft: Draft; onUse: (details: SuggestedDetails) => void; onCopy: (text: string) => void }) {
  if (result.photoProblem === "not-furniture") return <p>These photos don’t look like furniture, so there are no suggestions.</p>;
  if (result.photoProblem === "too-unclear") return <p>These photos aren’t clear enough. Try brighter photos that show the whole item.</p>;
  const { details, condition } = result;
  const suggested = (["title", "category", "description"] as const).filter(field => details[field]);
  const added = suggested.filter(field => details[field] === draft[field]);
  return <div className="suggestions">
    {added.length > 0 && <p>Added to your listing: {new Intl.ListFormat("en").format(added)}.</p>}
    {suggested.filter(field => !added.includes(field)).map(field => <div key={field}><strong>Suggested {field}</strong><p className="suggestion-text">{details[field]}</p>
      <div className="suggestion-actions"><button type="button" className="text-button" onClick={() => onUse({ [field]: details[field] })}>Use this {field}</button>
        {field === "description" && <button type="button" className="text-button" onClick={() => onCopy(details.description!)}>Copy</button>}</div></div>)}
    {condition && <div><strong>Suggested condition: {condition.rating === "cannot-tell" ? "can’t tell from these photos" : condition.rating === "worse-than-fair" ? "worse than Fair" : condition.rating}</strong>
      <ReasonList reasons={condition.reasons} /><p>Photos can’t show everything, so check the item yourself.</p></div>}
  </div>;
}

function ListingEditor({ existing }: { existing?: Listing }) {
  const { demo, user, saveListing, notify } = useMarketplace();
  /** AI estimates are saved for this ID, so a new listing needs one before it's published. */
  const [listingId] = useState(() => existing?.id ?? crypto.randomUUID());
  const [input, setInput] = useState<Draft>(() => existing ? { title: existing.title, description: existing.description, price: existing.price, category: existing.category, area: existing.area, dimensions: existing.dimensions } : initial);
  const savedChoice: ConditionChoice = existing ? existing.conditionSource ?? existing.condition : "";
  const [choice, setChoice] = useState<ConditionChoice>(savedChoice);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [features, setFeatures] = useState(featuresOff);
  /** The latest usable result for the current photos. "Suggest again" keeps it until a new one arrives. */
  const [result, setResult] = useState<Suggestions>();
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState("");
  const [damageDescribed, setDamageDescribed] = useState(false);
  /** The rating the seller has been warned about, so the next tap publishes it. */
  const [warnedChoice, setWarnedChoice] = useState<ConditionChoice>("");
  const [skipCheck, setSkipCheck] = useState(false);
  const [phase, setPhase] = useState<"editing" | "checking" | "saving">("editing");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState(0);
  const categoryChosen = useRef(Boolean(existing));
  const submitting = useRef(false);
  const mounted = useRef(true);
  const latest = useRef(existing);
  const warning = useRef<HTMLDivElement>(null);
  /** The call for the current photos. "Suggest details" and the check before publishing share it. */
  const call = useRef<{ answer: Promise<Answer>; controller: AbortController; done: boolean } | null>(null);
  /** True once publishing has checked, skipped or given up on these photos, so it won't wait again. */
  const checkDone = useRef(false);
  const skipNow = useRef<() => void>(() => undefined);
  const router = useRouter();
  useEffect(() => { latest.current = existing; }, [existing]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; call.current?.controller.abort(); }; }, []);
  useEffect(() => { if (warnings) warning.current?.focus(); }, [warnings]);
  useEffect(() => {
    if (demo) return; // Preview mode has no sign-in, so it never uses Claude.
    let active = true;
    fetch("/api/listing-suggestions", { cache: "no-store" }).then(response => response.ok ? response.json() : featuresOff)
      .then(value => { if (active) setFeatures(value); }, () => undefined);
    return () => { active = false; };
  }, [demo]);
  useEffect(() => { const urls = files.map(file => URL.createObjectURL(file)); setPreviews(urls); return () => urls.forEach(url => URL.revokeObjectURL(url)); }, [files]);
  // Once an item is reserved or sold, firestore.rules lock its condition and where the rating came from.
  const locked = Boolean(existing && existing.status !== "available");
  const flagged = existing?.conditionSource === "ai-estimate";
  const rating = result?.condition?.rating;
  // An AI estimate only describes the photos it came from, so new photos need a new rating.
  const estimate: Condition | undefined = files.length ? conditions.find(condition => condition === rating) : flagged ? existing.condition : undefined;
  const canAsk = !locked && files.length > 0 && (features.details || features.condition);
  const looksWorse = !locked && choice !== "" && choice !== "ai-estimate" && rating !== undefined && compareRating(choice, rating) === "worse-than-stated";
  function update(values: Partial<Draft>) { setInput(current => ({ ...current, ...values })); }
  function choosePhotos(next: File[]) {
    setFiles(next);
    stopAsking();
    checkDone.current = false;
    setResult(undefined); setAskError("");
    clearRating();
  }
  /** A new result or new photos mean the seller needs to choose again. */
  function clearRating() {
    setChoice(current => current === "ai-estimate" ? "" : current);
    setDamageDescribed(false); setWarnedChoice("");
  }
  /** Cancels a call that's still running. If its photos haven't been sent yet, they won't be. */
  function stopAsking() {
    call.current?.controller.abort();
    call.current = null;
    setAsking(false);
  }
  /** Shares the call for these photos. `again` starts a new one if the last one has finished. */
  function ask(again = false) {
    if (call.current && !(again && call.current.done)) return call.current;
    const controller = new AbortController();
    const current = { answer: requestSuggestions(listingId, files, () => user!.getIdToken(), controller.signal), controller, done: false };
    call.current = current;
    checkDone.current = false;
    setAsking(true); setAskError("");
    void current.answer.then(next => {
      current.done = true;
      if (call.current !== current) return;
      setAsking(false);
      if ("error" in next) setAskError(next.error);
      else { setResult(next.result); clearRating(); }
    });
    return current;
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); notify("Description copied."); }
    catch { notify("Couldn’t copy the description. Select the text and copy it instead."); }
  }
  async function suggest() {
    // Don't use a paid call on photos that can't be published.
    const problem = validatePhotos(files, true);
    if (problem) { setAskError(problem); return; }
    const current = ask(Boolean(result || askError));
    const next = await current.answer;
    // While publishing, leave the form alone so it matches what's being saved.
    if (call.current === current && "result" in next && !submitting.current) setInput(draft => fillEmpty(draft, next.result.details, categoryChosen.current));
  }
  /** Claude's rating of these photos. Waits up to 15 seconds, or until the seller skips. A failed check never blocks publishing. */
  async function photoRating() {
    if (rating || !features.condition || locked || !files.length || skipCheck || checkDone.current) return rating;
    setPhase("checking");
    const next = await Promise.race([ask().answer, new Promise<null>(resolve => { skipNow.current = () => resolve(null); setTimeout(() => resolve(null), CHECK_WAIT_MS); })]);
    checkDone.current = true;
    if (!next) stopAsking(); // The seller skipped, or it took too long.
    return next && "result" in next ? next.result.condition?.rating : undefined;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setError("");
    if (locked && flagged && files.length) { setError("This item was reserved or sold while you were editing, so its photos can’t be changed. Reload the page to edit the other details."); return; }
    const condition = resolveCondition(locked ? savedChoice : choice, estimate);
    if (!condition) { setError("Choose the item's condition."); return; }
    const listing = { ...input, ...condition };
    // Find mistakes before making a paid call.
    const problem = validateListing(listing) ?? validatePhotos(files, Boolean(existing?.imageUrls.length));
    if (problem) { setError(problem); return; }
    if (submitting.current) return;
    submitting.current = true;
    try {
      const found = await photoRating();
      if (!mounted.current) return; // The seller left the page, so don't publish.
      if (latest.current?.status !== existing?.status) throw new Error("This listing’s status just changed. Check your changes, then save again.");
      const worse = found && choice !== "" && choice !== "ai-estimate" && !locked && compareRating(choice, found) === "worse-than-stated";
      if (worse && (warnedChoice !== choice || (found === "worse-than-fair" && !damageDescribed))) {
        setWarnedChoice(choice); setWarnings(count => count + 1);
        return;
      }
      setPhase("saving");
      const id = await saveListing(listingId, listing, files, latest.current);
      router.push(`/listings/${id}`);
    } catch (error) { setError((error as Error).message); }
    finally { submitting.current = false; setPhase("editing"); }
  }
  return <>
    {demo && <p className="info-note">Local preview: this listing stays in this browser and will not be published to other students.</p>}
    <form className="form-panel" onSubmit={submit}>{error && <div className="inline-error" role="alert">{error}</div>}<fieldset className="form-grid" style={{ border: 0, margin: "0 0 24px", minWidth: 0, padding: 0 }} disabled={phase !== "editing"}><div className="form-section-heading"><h2>First, the photos.</h2><p>Help someone picture it in their space.</p></div>
      <label className="form-field full">Photos <small>Use your own accurate photos. Up to 4 JPG, PNG, or WebP images, 5 MB each.</small><div className="upload-zone"><input type="file" accept="image/jpeg,image/png,image/webp" multiple required={!existing} disabled={locked && flagged} onChange={event => choosePhotos(Array.from(event.target.files ?? []))} /><p className="upload-feedback" role="status">{files.length ? `${files.length} photo${files.length === 1 ? "" : "s"} selected` : existing ? "Your current photos" : "No photos selected yet"}</p><div className="upload-preview">{(previews.length ? previews : existing?.imageUrls ?? []).map((url, i) => <FurniturePhoto key={url} src={url} title={`Furniture photo ${i + 1}`} />)}</div></div></label>
      {canAsk && <div className="form-field full">
        <div><button type="button" className="button" disabled={asking} onClick={() => void suggest()}>{asking ? "Looking at your photos…" : result || askError ? "Suggest again" : features.details ? "Suggest details" : "Get AI estimate"}</button></div>
        <small>This sends copies of these photos to Claude, Anthropic’s AI. You can change or ignore anything it suggests.{features.condition && " We save its condition rating, but only to confirm AI estimates."}</small>
        <div role="status">{asking ? <p>Claude is looking at your photos…</p> : askError && <p>{askError}{result && " The last result is still shown below."}</p>}{!asking && result && <SuggestionResult result={result} draft={input} onCopy={text => void copy(text)} onUse={details => { if (details.category) categoryChosen.current = true; update(details); }} />}</div>
      </div>}
      <div className="form-section-heading"><h2>A few thoughtful details.</h2><p>The essentials for a confident secondhand find.</p></div><label className="form-field full">Listing title<input required minLength={5} maxLength={100} value={input.title} onChange={event => update({ title: event.target.value })} placeholder="e.g. Solid wood study desk" /></label>
      <label className="form-field">Price ($)<input required type="number" min="0" max="10000" step="0.01" value={Number.isNaN(input.price) ? "" : input.price} onChange={event => update({ price: event.target.value === "" ? NaN : Number(event.target.value) })} /><small>Enter 0 to give it away for free.</small></label>
      <label className="form-field">Category<select value={input.category} onChange={event => { categoryChosen.current = true; update({ category: event.target.value as ListingInput["category"] }); }}>{categories.slice(1).map(category => <option key={category}>{category}</option>)}</select></label>
      <label className="form-field">Condition<select required disabled={locked} value={locked ? savedChoice : choice} onChange={event => setChoice(event.target.value as ConditionChoice)}><option value="">Choose a condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}{estimate && <option value="ai-estimate">{files.length ? "Not sure, use AI estimate" : "Keep AI estimate"} ({estimate})</option>}</select>{!locked && choice === "ai-estimate" && <small>Buyers will see that this is an AI estimate and should confirm it with you.</small>}{canAsk && features.condition && !result && !asking && !askError && <small>Not sure? Tap “{features.details ? "Suggest details" : "Get AI estimate"}” for an AI estimate.</small>}{locked && <small>{flagged ? "The condition and photos can’t be changed after an item is reserved or sold." : "The condition can’t be changed after an item is reserved or sold."}</small>}</label>
      <label className="form-field">General pickup area<select value={input.area} onChange={event => update({ area: event.target.value })}>{areas.map(area => <option key={area}>{area}</option>)}</select><small>Keep your exact address private.</small></label>
      <label className="form-field full">Dimensions<input required maxLength={100} value={input.dimensions} onChange={event => update({ dimensions: event.target.value })} placeholder="Width × depth × height, including units" /><small>Help another student know if it fits.</small></label>
      <label className="form-field full">Tell us about it<textarea required minLength={20} maxLength={2000} rows={5} value={input.description} onChange={event => update({ description: event.target.value })} placeholder="Materials, wear, and anything a buyer should know…" /></label>
      <PriceGuide title={input.title} description={input.description} photo={files[0]} />
    </fieldset>
    {canAsk && features.condition && !result && !asking && !askError && <div className="info-note"><p>When you publish or save, copies of these photos are sent to Claude, Anthropic’s AI, to check the condition. Other students can’t see the result. We save the rating, but only to confirm AI estimates.</p>
      <label className="onboarding-agree"><input type="checkbox" disabled={phase !== "editing"} checked={skipCheck} onChange={event => setSkipCheck(event.target.checked)} />Skip photo check</label></div>}
    {looksWorse && <div className="info-note" role="alert" tabIndex={-1} ref={warning}><p><strong>Only you can see this.</strong> You chose “{choice}”, but the photos look {rating === "worse-than-fair" ? "worse than Fair" : `more like “${rating}”`}.</p><ReasonList reasons={result?.condition?.reasons ?? []} /><p>You can change the condition, or publish with your rating.</p></div>}
    {!locked && rating === "worse-than-fair" && <label className="onboarding-agree"><input type="checkbox" required disabled={phase !== "editing"} checked={damageDescribed} onChange={event => setDamageDescribed(event.target.checked)} />I’ve described all the damage in my listing.</label>}
    <div className="form-actions">{phase === "checking" && <button type="button" className="button" onClick={() => { setSkipCheck(true); skipNow.current(); }}>Skip photo check</button>}<Link href={existing ? `/listings/${existing.id}` : "/"} className="button">Cancel</Link><button className="button primary" disabled={phase !== "editing"} type="submit">{phase === "checking" ? "Checking photos…" : phase === "saving" ? "Saving…" : looksWorse && warnedChoice === choice ? existing ? "Save anyway" : "Publish anyway" : existing ? "Save changes" : demo ? "Create preview listing" : "Publish listing"}<Icon name="arrow" size={18} /></button></div></form>
  </>;
}
