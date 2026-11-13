import { Suspense } from "react";
import { InboxPage } from "@/components/inbox";
export default function Page() { return <Suspense fallback={<p>Loading conversations…</p>}><InboxPage /></Suspense>; }
