"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { claudePhoto } from "@/lib/claude-photo";
import { areas, categories, conditions, resolveCondition, validateListing, validatePhotos, type Condition, type ConditionChoice, type Listing, type ListingInput } from "@/lib/domain";
import { descriptionCount, listingFieldErrors, listingFields, type ListingField } from "@/lib/listing-fields";
import { addPhotos, listingPhoto, makeCover, PHOTO_ACCEPT, tooManyPhotosMessage } from "@/lib/listing-photo";
import { compareRating, featuresOff, fillEmpty, SUGGESTIONS_UNAVAILABLE, type SuggestedDetails, type Suggestions } from "@/lib/listing-suggestions";
import { useMarketplace } from "./marketplace-provider";
import { PriceGuide } from "./price-guide";
import { useLaunch } from "./launch";
import { OpensSoon } from "./opens-soon";
import { AccessGate, FurniturePhoto, Icon, LoadingState, Shell } from "./ui";
import { useUrlParams } from "./url-params";

// The condition is kept separately: new listings start without one.
type Draft = Omit<ListingInput, "condition" | "conditionSource">;
// The price starts empty so the seller types one; 0 still means free. NaN stands for "not typed yet".
const initial: Draft = { title: "", description: "", price: NaN, category: "Seating", area: "Central Davis", dimensions: "" };
/** Unsaved text fields live in sessionStorage per listing ("new" for a new one), so a reload or a wrong tap doesn't lose them. */
const draftKey = (id?: string) => `aggie-listing-draft-v1-${id ?? "new"}`;
type SavedDraft = Partial<Draft>;
function readDraft(key: string): SavedDraft | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(key) ?? "null") as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") return null;
    const draft: SavedDraft = {};
    for (const field of ["title", "description", "dimensions"] as const) if (typeof raw[field] === "string") draft[field] = raw[field] as string;
    if (raw.price === null || typeof raw.price === "number") draft.price = typeof raw.price === "number" ? raw.price : NaN;
    if (categories.slice(1).includes(raw.category as Draft["category"])) draft.category = raw.category as Draft["category"];
    if (areas.some(area => area === raw.area)) draft.area = raw.area as string;
    return Object.keys(draft).length ? draft : null;
  } catch { return null; }
}
function writeDraft(key: string, draft: SavedDraft | null) {
  try { if (draft) sessionStorage.setItem(key, JSON.stringify(draft)); else sessionStorage.removeItem(key); } catch { /* Storage can be full or blocked; the draft just isn't kept. */ }
}
type FieldKey = ListingField | "photos" | "damage";
const fieldOrder: FieldKey[] = ["photos", ...listingFields, "damage"];
/** Accessible error wiring for one field: the message under it, aria-invalid and aria-describedby. */
function fieldProps(key: FieldKey, errors: Partial<Record<FieldKey, string>>, help?: string) {
  const describedBy = [help, errors[key] ? `listing-${key}-error` : ""].filter(Boolean).join(" ");
  return { id: `listing-${key}`, "aria-invalid": errors[key] ? true : undefined, "aria-describedby": describedBy || undefined };
}
function FieldError({ name, errors }: { name: FieldKey; errors: Partial<Record<FieldKey, string>> }) {
  return errors[name] ? <span className="inline-error field-error" id={`listing-${name}-error`}>{errors[name]}</span> : null;
}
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

/** Before launch, only invited students (and moderators) can list: everyone else sees the invite box. */
export function ListingForm() {
  const { member, demo } = useMarketplace();
  const { canSell } = useLaunch();
  if ((member || demo) && canSell === false) return <OpensSoon />;
  return <ListingFormContent waiting={(member || demo) && canSell === null} />;
}

function ListingFormContent({ waiting }: { waiting: boolean }) {
  const { listings, uid, loading } = useMarketplace();
  const { params, reader } = useUrlParams();
  const editId = params?.get("edit") ?? null;
  const existing = listings.find(item => item.id === editId && item.ownerId === uid);
  return <Shell>{reader}<div className="page-container narrow-page"><header className="page-heading sell-heading"><h1>{editId ? "Edit your listing" : "Sell an item"}</h1><p>{editId ? "Update the details students see." : "Photos, the basics, and where to pick it up."}</p></header><AccessGate>{
    // Until the URL is read, nobody knows whether this is a new listing or an edit, so the form waits.
    !params || waiting ? <LoadingState label="Loading listing form" />
    : editId && !existing && !loading ? <div className="info-note">This listing is unavailable or belongs to another student. <Link className="text-link" href="/profile">Back to your listings</Link></div>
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
  const key = draftKey(existing?.id);
  const [baseline] = useState<Draft>(() => existing ? { title: existing.title, description: existing.description, price: existing.price, category: existing.category, area: existing.area, dimensions: existing.dimensions } : initial);
  const savedChoice: ConditionChoice = existing ? existing.conditionSource ?? existing.condition : "";
  const [restored] = useState(() => readDraft(key));
  const [input, setInput] = useState<Draft>(() => ({ ...baseline, ...restored }));
  const [choice, setChoice] = useState<ConditionChoice>(savedChoice);
  const [showRestored, setShowRestored] = useState(Boolean(restored));
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  /** Problems with the last photos picked (unreadable, too many), naming each file. */
  const [photoProblems, setPhotoProblems] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [showErrors, setShowErrors] = useState(false);
  const [progress, setProgress] = useState("");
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
  const categoryChosen = useRef(Boolean(existing || restored?.category));
  const published = useRef(false);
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
  const textChanged = (Object.keys(baseline) as (keyof Draft)[]).some(field => !Object.is(input[field], baseline[field]));
  const unsaved = textChanged || files.length > 0 || choice !== savedChoice;
  useEffect(() => {
    if (!published.current) writeDraft(key, textChanged ? input : null);
  }, [key, input, textChanged]);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => { if (published.current) return; event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);
  // Once an item is reserved or sold, firestore.rules lock its condition and where the rating came from.
  const locked = Boolean(existing && existing.status !== "available");
  const flagged = existing?.conditionSource === "ai-estimate";
  const rating = result?.condition?.rating;
  // An AI estimate only describes the photos it came from, so new photos need a new rating.
  const estimate: Condition | undefined = files.length ? conditions.find(condition => condition === rating) : flagged ? existing.condition : undefined;
  const canAsk = !locked && files.length > 0 && (features.details || features.condition);
  const looksWorse = !locked && choice !== "" && choice !== "ai-estimate" && rating !== undefined && compareRating(choice, rating) === "worse-than-stated";
  function update(values: Partial<Draft>) { setInput(current => ({ ...current, ...values })); }
  /** New or removed photos mean Claude's answer no longer matches, so it's dropped and any running call is cancelled. */
  function photosChanged() {
    stopAsking();
    checkDone.current = false;
    setResult(undefined); setAskError("");
    clearRating();
  }
  /** Adds picked photos after the current ones (up to 4), redrawn as JPEGs. Problems name the file. */
  async function choosePhotos(picked: File[]) {
    if (!picked.length) return;
    // Cancel straight away, so a call that's still preparing photos never sends the old set.
    photosChanged();
    const { kept, overflow } = addPhotos(files, picked);
    const toAdd = kept.slice(files.length);
    const problems = overflow.length ? [tooManyPhotosMessage(overflow.map(file => file.name))] : [];
    setPreparing(count => count + 1);
    const ready: File[] = [];
    try {
      for (const file of toAdd) {
        try { ready.push(await listingPhoto(file)); }
        catch (error) { problems.push((error as Error).message); }
      }
    } finally { if (mounted.current) setPreparing(count => count - 1); }
    if (!mounted.current) return;
    setPhotoProblems(problems);
    if (ready.length) { setFiles(current => addPhotos(current, ready).kept); photosChanged(); }
  }
  function removePhoto(index: number) { setFiles(current => current.filter((_, i) => i !== index)); setPhotoProblems([]); photosChanged(); }
  function coverPhoto(index: number) { setFiles(current => makeCover(current, index)); }
  function discardDraft() { writeDraft(key, null); setInput(baseline); setShowRestored(false); }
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
    if (preparing) return; // The button is disabled until picked photos are ready.
    if (locked && flagged && files.length) { setError("This item was reserved or sold while you were editing, so its photos can’t be changed. Reload the page to edit the other details."); return; }
    const condition = resolveCondition(locked ? savedChoice : choice, estimate);
    // Find mistakes before making a paid call, and show each one under its field.
    const first = fieldOrder.find(field => allErrors[field]);
    if (first || !condition) {
      setShowErrors(true);
      if (first) requestAnimationFrame(() => document.getElementById(`listing-${first}`)?.focus());
      return;
    }
    const listing = { ...input, ...condition };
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
      const id = await saveListing(listingId, listing, files, latest.current, (n, total) => { if (mounted.current) setProgress(`Uploading photo ${n} of ${total}…`); });
      published.current = true;
      writeDraft(key, null);
      router.push(`/listings/${id}`);
    } catch (error) { setError((error as Error).message); }
    finally { submitting.current = false; setPhase("editing"); setProgress(""); }
  }
  const condition = resolveCondition(locked ? savedChoice : choice, estimate);
  const allErrors: Partial<Record<FieldKey, string>> = {
    photos: validatePhotos(files, Boolean(existing?.imageUrls.length)) ?? undefined,
    ...listingFieldErrors({ ...input, condition: condition?.condition ?? null }),
    damage: !locked && rating === "worse-than-fair" && !damageDescribed ? "Confirm that you’ve described all the damage." : undefined,
  };
  const errors = showErrors ? allErrors : {};
  const shownPhotos = previews.length ? previews : existing?.imageUrls ?? [];
  const photoCount = files.length;
  return <>
    {demo && <p className="info-note">Preview: this listing stays in this browser and isn't shown to other students.</p>}
    {showRestored && <div className="info-note sell-restored" role="status"><p>We kept the text you hadn’t saved yet. Photos and the condition need to be chosen again.</p><button type="button" className="text-button" onClick={discardDraft}>Start over</button></div>}
    <form className="sell-form" noValidate onSubmit={submit}>{error && <div className="inline-error" role="alert">{error}</div>}{showErrors && Object.values(allErrors).some(Boolean) && <p className="inline-error" role="alert">Fix the highlighted fields below, then try again.</p>}
      <p className="field-help">Every field is required.</p><fieldset className="sell-fieldset" disabled={phase !== "editing"}>
      <section className="form-panel sell-card" aria-labelledby="sell-photos"><div className="form-section-heading"><h2 id="sell-photos">Your photos</h2><p>Use your own photos of the actual piece. The first one leads in Browse and Discover, on the same ivory tile as every other listing.</p></div>
        <label className="upload-zone" htmlFor="listing-photos"><input id="listing-photos" className="upload-input" type="file" accept={PHOTO_ACCEPT} multiple required={!existing} disabled={(locked && flagged) || photoCount >= 4 || preparing > 0} aria-label="Photos, up to 4" aria-invalid={errors.photos ? true : undefined} aria-describedby={`listing-photos-help listing-photos-status${errors.photos ? " listing-photos-error" : ""}`} onChange={event => { const picked = Array.from(event.target.files ?? []); event.target.value = ""; void choosePhotos(picked); }} />
          <span className="upload-title">{photoCount >= 4 ? "4 photos added" : photoCount ? "Add more photos" : existing ? "Replace photos" : "Add photos"}</span><span className="upload-help" id="listing-photos-help">Up to 4 photos (JPG, PNG, WebP or HEIC). We shrink them and remove location data before uploading.{existing && !photoCount ? " New photos replace your current ones." : ""}</span></label>
        <p className="upload-feedback" id="listing-photos-status" role="status">{preparing ? "Preparing photos…" : photoCount ? `${photoCount} of 4 photos selected` : existing ? "Showing your current photos" : "No photos selected yet"}</p>
        {photoProblems.length > 0 && <div className="inline-error" role="alert">{photoProblems.map((problem, i) => <p key={i}>{problem}</p>)}</div>}
        <FieldError name="photos" errors={errors} />
        {shownPhotos.length > 0 && <div className="upload-preview">{shownPhotos.map((url, i) => <figure key={url}><FurniturePhoto src={url} title={`Furniture photo ${i + 1}`} />{i === 0 && photoCount === 0 && <figcaption>Cover</figcaption>}
          {photoCount > 0 && <div className="upload-preview-actions">{i === 0 && <span className="field-help">Cover</span>}{i > 0 && <button type="button" className="text-button" onClick={() => coverPhoto(i)} aria-label={`Make photo ${i + 1} the cover`}>Make cover</button>}<button type="button" className="text-button" onClick={() => removePhoto(i)} aria-label={`Remove photo ${i + 1}`}>Remove</button></div>}</figure>)}</div>}
        {canAsk && <div className="form-field full">
          <div><button type="button" className="button" disabled={asking || preparing > 0} onClick={() => void suggest()}>{asking ? "Looking at your photos…" : result || askError ? "Suggest again" : features.details ? "Suggest details" : "Get AI estimate"}</button></div>
          <small>This sends copies of these photos to Claude, Anthropic’s AI. You can change or ignore anything it suggests.{features.condition && " We save its condition rating, but only to confirm AI estimates."}</small>
          <div role="status">{asking ? <p>Claude is looking at your photos…</p> : askError && <p>{askError}{result && " The last result is still shown below."}</p>}{!asking && result && <SuggestionResult result={result} draft={input} onCopy={text => void copy(text)} onUse={details => { if (details.category) categoryChosen.current = true; update(details); }} />}</div>
        </div>}
      </section>
      <section className="form-panel sell-card" aria-labelledby="sell-details"><div className="form-section-heading"><h2 id="sell-details">The basics</h2></div><div className="form-grid">
        <label className="form-field full">Listing title<input {...fieldProps("title", errors)} required minLength={5} maxLength={100} value={input.title} onChange={event => update({ title: event.target.value })} placeholder="e.g. Solid wood study desk" /><FieldError name="title" errors={errors} /></label>
        <label className="form-field">Price ($)<input {...fieldProps("price", errors, "listing-price-help")} required type="number" inputMode="decimal" min="0" max="10000" step="0.01" value={Number.isNaN(input.price) ? "" : input.price} onChange={event => update({ price: event.target.value === "" ? NaN : Number(event.target.value) })} placeholder="e.g. 40" /><small id="listing-price-help">Enter 0 to give it away for free.</small><FieldError name="price" errors={errors} /></label>
        <label className="form-field">Category<select {...fieldProps("category", errors)} value={input.category} onChange={event => { categoryChosen.current = true; update({ category: event.target.value as ListingInput["category"] }); }}>{categories.slice(1).map(category => <option key={category}>{category}</option>)}</select><FieldError name="category" errors={errors} /></label>
        <label className="form-field full">Condition<select {...fieldProps("condition", errors)} required disabled={locked} value={locked ? savedChoice : choice} onChange={event => setChoice(event.target.value as ConditionChoice)}><option value="">Choose a condition</option>{conditions.map(condition => <option key={condition}>{condition}</option>)}{estimate && <option value="ai-estimate">{files.length ? "Not sure, use AI estimate" : "Keep AI estimate"} ({estimate})</option>}</select>{!locked && choice === "ai-estimate" && <small>Buyers will see that this is an AI estimate and should confirm it with you.</small>}{canAsk && features.condition && !result && !asking && !askError && <small>Not sure? Tap “{features.details ? "Suggest details" : "Get AI estimate"}” for an AI estimate.</small>}{locked && <small>{flagged ? "The condition and photos can’t be changed after an item is reserved or sold." : "The condition can’t be changed after an item is reserved or sold."}</small>}<FieldError name="condition" errors={errors} /></label>
      </div></section>
      <section className="form-panel sell-card" aria-labelledby="sell-pickup"><div className="form-section-heading"><h2 id="sell-pickup">Pickup and details</h2></div><div className="form-grid">
        <label className="form-field">General pickup area<select {...fieldProps("area", errors, "listing-area-help")} value={input.area} onChange={event => update({ area: event.target.value })}>{areas.map(area => <option key={area}>{area}</option>)}</select><small id="listing-area-help">Keep your exact address private.</small><FieldError name="area" errors={errors} /></label>
        <label className="form-field">Dimensions<input {...fieldProps("dimensions", errors, "listing-dimensions-help")} required maxLength={100} value={input.dimensions} onChange={event => update({ dimensions: event.target.value })} placeholder="W × D × H, with units" /><small id="listing-dimensions-help">Helps a buyer know if it fits.</small><FieldError name="dimensions" errors={errors} /></label>
        <label className="form-field full">Tell us about it<textarea {...fieldProps("description", errors, "listing-description-count")} required minLength={20} maxLength={2000} rows={5} value={input.description} onChange={event => update({ description: event.target.value })} placeholder="Materials, wear, and anything a buyer should know…" /><small id="listing-description-count">At least 20 characters. {descriptionCount(input.description)}</small><FieldError name="description" errors={errors} /></label>
        <PriceGuide title={input.title} description={input.description} photo={files[0]} />
      </div></section>
    </fieldset>
    {canAsk && features.condition && !result && !asking && !askError && <div className="info-note"><p>When you publish or save, copies of these photos are sent to Claude, Anthropic’s AI, to check the condition. Other students can’t see the result. We save the rating, but only to confirm AI estimates.</p>
      <label className="onboarding-agree"><input type="checkbox" disabled={phase !== "editing"} checked={skipCheck} onChange={event => setSkipCheck(event.target.checked)} />Skip photo check</label></div>}
    {looksWorse && <div className="info-note" role="alert" tabIndex={-1} ref={warning}><p><strong>Only you can see this.</strong> You chose “{choice}”, but the photos look {rating === "worse-than-fair" ? "worse than Fair" : `more like “${rating}”`}.</p><ReasonList reasons={result?.condition?.reasons ?? []} /><p>You can change the condition, or publish with your rating.</p></div>}
    {!locked && rating === "worse-than-fair" && <><label className="onboarding-agree"><input type="checkbox" {...fieldProps("damage", errors)} required disabled={phase !== "editing"} checked={damageDescribed} onChange={event => setDamageDescribed(event.target.checked)} />I’ve described all the damage in my listing.</label><FieldError name="damage" errors={errors} /></>}
    <div className="form-actions sell-actions">{phase === "checking" && <button type="button" className="button" onClick={() => { setSkipCheck(true); skipNow.current(); }}>Skip photo check</button>}<Link href={existing ? `/listings/${existing.id}` : "/dashboard"} className="text-link" onClick={() => writeDraft(key, null)}>Cancel</Link><span className="sr-only" role="status">{progress}</span><button className="button primary" disabled={phase !== "editing" || preparing > 0} type="submit">{phase === "checking" ? "Checking photos…" : phase === "saving" ? progress || "Saving…" : preparing ? "Preparing photos…" : looksWorse && warnedChoice === choice ? existing ? "Save anyway" : "Publish anyway" : existing ? "Save changes" : demo ? "Create preview listing" : "Publish listing"}</button></div></form>
  </>;
}
