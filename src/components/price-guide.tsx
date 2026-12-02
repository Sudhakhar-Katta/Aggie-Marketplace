"use client";
import { useEffect, useRef, useState } from "react";
import { claudePhoto } from "@/lib/claude-photo";
import { driverLine, PRICE_GUIDE_NOTE, PRICE_UNAVAILABLE, priceDetailsProblem, priceFeatureOff, priceGuideHeadline, type PriceFeature, type PriceSuggestion } from "@/lib/price-suggestions";
import { useMarketplace } from "./marketplace-provider";

/** The details a guide was asked for. It's only shown while they're unchanged. */
type Asked = { title: string; description: string; photo?: File };
type Answer = { asked: Asked } & ({ result: PriceSuggestion } | { error: string });

/**
 * An optional rough price guide for sellers (off unless the server turns it on). It never changes the price field,
 * and nothing is saved or shown to buyers. Publishing never waits for it.
 */
export function PriceGuide({ title, description, photo }: { title: string; description: string; photo?: File }) {
  const { demo, user } = useMarketplace();
  const [feature, setFeature] = useState<PriceFeature>(priceFeatureOff);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<Answer>();
  const call = useRef<AbortController | null>(null);
  useEffect(() => {
    if (demo) return; // Preview mode has no sign-in, so it never uses Claude.
    let active = true;
    fetch("/api/price-suggestion", { cache: "no-store" }).then(response => response.ok ? response.json() : priceFeatureOff)
      .then(value => { if (active) setFeature(value); }, () => undefined);
    return () => { active = false; };
  }, [demo]);
  useEffect(() => () => call.current?.abort(), []);
  if (demo || !feature.enabled) return null;

  const sentPhoto = feature.photo ? photo : undefined;
  // A guide for other details is out of date, so it's hidden. A late reply for them is hidden too.
  const current = answer && answer.asked.title === title && answer.asked.description === description && answer.asked.photo === sentPhoto ? answer : undefined;

  async function ask() {
    const asked = { title, description, photo: sentPhoto };
    // Don't use a paid call on details the server would refuse.
    const problem = priceDetailsProblem(title, description) ?? (feature.photo && !photo ? "Choose a photo first." : null);
    if (problem) { setAnswer({ asked, error: problem }); return; }
    call.current?.abort();
    const controller = new AbortController();
    call.current = controller;
    setAsking(true);
    let next: Answer;
    try {
      // Only the first photo is sent, as in the tested route.
      const body = { title, description, ...(asked.photo ? { photo: await claudePhoto(asked.photo) } : {}) };
      const token = await user!.getIdToken();
      const response = await fetch("/api/price-suggestion", { method: "POST", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      const value = await response.json();
      next = response.ok ? { asked, result: value } : { asked, error: value.error ?? PRICE_UNAVAILABLE };
    } catch { next = { asked, error: PRICE_UNAVAILABLE }; }
    if (call.current !== controller) return; // A newer request replaced this one.
    call.current = null;
    setAsking(false);
    setAnswer(next);
  }

  return <div className="form-field full">
    <div><button type="button" className="button" disabled={asking} onClick={() => void ask()}>{asking ? "Working out a price…" : current && "result" in current ? "Suggest again" : "Suggest a price"}</button></div>
    <small>Not sure what to charge? This sends your title, description{feature.photo ? " and first photo" : ""} to Claude, Anthropic’s AI. It never changes your price.</small>
    <div role="status">{asking ? <p>Claude is working out a rough price…</p> : current && ("error" in current ? <p>{current.error}</p> : <div className="suggestions">
      <p><strong>{priceGuideHeadline(current.result)}</strong></p>
      <p className="suggestion-text">{current.result.reason}</p>
      {/* React renders these as text, never HTML, like the reason. */}
      {current.result.drivers.length > 0 && <div><strong>What moved the price</strong><ul className="suggestion-list">{current.result.drivers.map((driver, i) => <li key={i}>{driverLine(driver)}</li>)}</ul></div>}
      <p>{PRICE_GUIDE_NOTE}</p>
    </div>)}</div>
  </div>;
}
