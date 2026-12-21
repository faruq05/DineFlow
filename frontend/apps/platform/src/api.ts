/** Client for the platform API. The token is a short-lived platform token, kept in this browser only. */
import { ApiError, createApi, type Request } from "@dineflow/api-client";

const KEY = "dineflow.platform.token";
export const session = {
  get: () => localStorage.getItem(KEY),
  set: (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY)),
};

export const SIGNED_OUT = "dineflow:platform-signed-out";
const call = createApi(session.get);

/** Any 401 means the token is gone or expired: sign out everywhere in the app. */
export async function api<T>(path: string, init?: Request): Promise<T> {
  try {
    return await call<T>(path, init);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && session.get()) {
      session.set(null);
      window.dispatchEvent(new Event(SIGNED_OUT));
    }
    throw e;
  }
}
export { ApiError };
