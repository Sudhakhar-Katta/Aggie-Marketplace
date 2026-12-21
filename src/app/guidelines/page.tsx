import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "@/components/ui";

const CONTACT = "ucdavisaggiemarketplace@gmail.com";

export const metadata: Metadata = {
  title: "Guidelines and help",
  description: "How to meet safely on Aggie Marketplace, and how to reach us.",
};

export default function GuidelinesPage() {
  return <Shell><div className="page-container narrow-page">
    <header className="page-heading"><h1>Guidelines and help</h1></header>
    <section id="safety" className="profile-panel">
      <h2>Meeting safely</h2>
      <p>UC Davis Google sign-in keeps this a student community. It doesn&rsquo;t guarantee anyone&rsquo;s safety.</p>
      <ul className="safety-list">
        <li>Show a general pickup area, never your exact address.</li>
        <li>Meet somewhere public, and bring a friend for pickup.</li>
        <li>Check the furniture and agree on payment before you hand over money.</li>
        <li>Payments outside the site aren&rsquo;t checked or protected by us.</li>
        <li>Report listings that look wrong, and block anyone bothering you.</li>
      </ul>
    </section>
    <section id="help" className="profile-panel">
      <h2>Help</h2>
      <p>Questions, a problem with a sale, or something not working? Email <a className="text-link" href={`mailto:${CONTACT}`}>{CONTACT}</a>. Your account ID is on your <Link className="text-link" href="/profile">profile</Link>.</p>
      <p><Link className="text-link" href="/privacy">Privacy policy</Link> · <Link className="text-link" href="/terms">Terms</Link></p>
    </section>
  </div></Shell>;
}
