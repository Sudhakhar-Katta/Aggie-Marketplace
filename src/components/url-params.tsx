"use client";

import { Suspense, useLayoutEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { URL_KEYS_ATTRIBUTE } from "@/lib/first-paint";

function Reader({ onRead }: { onRead: (params: URLSearchParams) => void }) {
  const query = useSearchParams().toString();
  // A layout effect runs before the browser paints, so after a click within the site the page never draws its no-query view first.
  useLayoutEffect(() => {
    onRead(new URLSearchParams(query));
    document.documentElement.removeAttribute(URL_KEYS_ATTRIBUTE);
  }, [query, onRead]);
  return null;
}

/**
 * The page's query string, read without emptying the page's first HTML.
 *
 * In a prerendered route, everything inside the <Suspense> around `useSearchParams` is left out of the HTML the
 * server sends and drawn by the browser instead. So only `reader`, which renders nothing, sits in that boundary.
 * `params` is null in the first HTML and until the browser has read the URL. While it is null, render the page as
 * it looks with no query string, and keep anything that acts on the URL (a redirect, opening a chat) waiting.
 *
 * Render `reader` once, at the same place in every return path.
 */
export function useUrlParams() {
  const [params, setParams] = useState<URLSearchParams | null>(null);
  return { params, reader: <Suspense><Reader onRead={setParams} /></Suspense> };
}
