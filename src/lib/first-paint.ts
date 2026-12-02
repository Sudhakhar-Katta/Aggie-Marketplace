/**
 * The first HTML of a page is one file for every visitor and every query string, so it holds the page as a
 * signed-out visitor sees it with no query string. For some visitors that is the wrong view: a signed-in member
 * opening `/` is on their way to the dashboard, and `/welcome?step=4` is not step 1.
 *
 * `firstPaintScript` runs in <head>, before the browser draws anything, and marks <html> so the "First HTML" rules
 * in globals.css can show a loading state in place of that view:
 * - `data-member-hint` when this browser was last signed in as a member;
 * - `data-url-keys` with the names in the query string, e.g. "step next".
 * Follows node_modules/next/dist/docs/01-app/02-guides/preventing-flash-before-hydration.md.
 */

/** A localStorage flag, "1" or absent. It holds nothing about the student, and it is only ever a hint: the provider corrects it as soon as Firebase answers. */
export const MEMBER_HINT_KEY = "aggie-member-hint-v1";
export const MEMBER_HINT_ATTRIBUTE = "data-member-hint";
/** Removed by `useUrlParams` once the page has read the URL, because it describes the first URL only. */
export const URL_KEYS_ATTRIBUTE = "data-url-keys";

// The query string comes first, so it is still marked when localStorage throws (e.g. site data is blocked).
export const firstPaintScript = `(function(){try{var d=document.documentElement,k=[];new URLSearchParams(location.search).forEach(function(v,n){k.push(n)});if(k.length)d.setAttribute("${URL_KEYS_ATTRIBUTE}",k.join(" "));if(localStorage.getItem("${MEMBER_HINT_KEY}"))d.setAttribute("${MEMBER_HINT_ATTRIBUTE}","")}catch(e){}})()`;
