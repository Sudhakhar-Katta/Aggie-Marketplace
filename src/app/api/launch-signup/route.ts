import { adminServices } from '@/lib/firebase-admin';
import { firestoreLaunchSignupStore, handleLaunchSignup } from '@/lib/launch-signup-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let store = null;
  try { store = firestoreLaunchSignupStore(adminServices().db); } catch { store = null; }
  return handleLaunchSignup(request, { store, now: () => Date.now() });
}
