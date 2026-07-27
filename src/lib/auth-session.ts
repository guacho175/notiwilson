import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

let cachedSession: Session | null | undefined;
let sessionRequest: Promise<Session | null> | null = null;

export function cacheSession(session: Session | null) {
  cachedSession = session;
}

export function cachedSessionSnapshot() {
  return cachedSession;
}

export async function getCurrentSession(refreshIfMissing = false) {
  if (cachedSession !== undefined && !(refreshIfMissing && cachedSession === null)) {
    return cachedSession;
  }
  if (sessionRequest) return sessionRequest;

  sessionRequest = supabase.auth
    .getSession()
    .then(({ data, error }) => {
      if (error) throw error;
      cachedSession = data.session;
      return data.session;
    })
    .finally(() => {
      sessionRequest = null;
    });

  return sessionRequest;
}
