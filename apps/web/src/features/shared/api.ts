export const apiBase = (
  import.meta.env.VITE_API_URL ?? "http://localhost:3001/api/v1"
).replace(/\/$/, "");

export const apiOrigin = apiBase.replace(/\/api\/v1\/?$/, "");

// Endpoints d'authentification : jamais de refresh automatique dessus
const NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/logout-all",
  "/auth/google",
];

type UnauthorizedHandler = () => Promise<string | null>;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/** Enregistré par l'auth-store : tente un refresh et retourne le nouvel access token. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

async function send(path: string, init: RequestInit, headers: Headers) {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });
  const json = await response.json().catch(() => null);
  return { response, json };
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers ?? {});

  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  let { response, json } = await send(path, init, headers);

  if (
    response.status === 401 &&
    unauthorizedHandler &&
    !NO_REFRESH_PATHS.some((p) => path.startsWith(p))
  ) {
    const newToken = await unauthorizedHandler().catch(() => null);
    if (newToken) {
      const retryHeaders = new Headers(headers);
      retryHeaders.set("Authorization", `Bearer ${newToken}`);
      ({ response, json } = await send(path, init, retryHeaders));
    }
  }

  if (!response.ok) {
    throw new Error(json?.message ?? `Request failed: ${response.status}`);
  }

  return json as T;
}
