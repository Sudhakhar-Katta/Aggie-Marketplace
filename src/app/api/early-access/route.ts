import { randomBytes } from 'node:crypto';
import { adminServices } from '@/lib/firebase-admin';
import { codeFromRandom } from '@/lib/early-access';
import { firestoreEarlyAccessStore, handleEarlyAccess, parseAllowlist, type EarlyAccessDeps } from '@/lib/early-access-server';

export const runtime = 'nodejs';

function deps(): EarlyAccessDeps {
  let services: ReturnType<typeof adminServices> | null = null;
  try { services = adminServices(); } catch { services = null; }
  return {
    verifyToken: async token => {
      if (!services) return null;
      try { return await services.auth.verifyIdToken(token, true); } catch (error) {
        // Firebase uses auth/ codes for bad tokens. Anything else means the server's Firebase setup isn't working.
        if ((error as { code?: string }).code?.startsWith('auth/')) throw error;
        return null;
      }
    },
    store: services ? firestoreEarlyAccessStore(services.db) : null,
    // Read at request time, so a change to apphosting.yaml takes effect on the next deploy's runtime.
    allowlist: parseAllowlist(process.env.EARLY_ACCESS_UIDS),
    adminlist: parseAllowlist(process.env.EARLY_ACCESS_ADMIN_UIDS),
    newCode: () => codeFromRandom(count => randomBytes(count)),
    now: () => Date.now(),
  };
}

export async function GET(request: Request) { return handleEarlyAccess(request, deps()); }
export async function POST(request: Request) { return handleEarlyAccess(request, deps()); }
