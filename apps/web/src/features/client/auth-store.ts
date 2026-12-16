import { useSyncExternalStore } from "react";
import { apiOrigin, apiRequest, setUnauthorizedHandler } from "../shared/api";

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  avatar: string | null;
  role: string;
  telephone: string | null;
  adresse: string | null;
  ville: string | null;
};

type AuthState = {
  token: string;
  user: AuthUser;
};

export type SessionInfo = {
  id: number;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  userAgent: string | null;
  current: boolean;
};

// L'access token vit en mémoire uniquement — jamais en localStorage.
// La session persistante est le cookie HttpOnly géré par le backend.
let state: AuthState | null = null;
let initialized = false;
let refreshPromise: Promise<string | null> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

const setState = (next: AuthState | null) => {
  state = next;
  emit();
};

const authHeaders = () => ({
  Authorization: `Bearer ${state?.token ?? ""}`,
});

async function callRefresh(): Promise<string | null> {
  try {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>(
      "/auth/refresh",
      { method: "POST" },
    );
    setState({ token: res.accessToken, user: res.user });
    return res.accessToken;
  } catch {
    setState(null);
    return null;
  }
}

/** Single-flight : une seule rotation à la fois, les autres requêtes attendent. */
function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = callRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// Intercepteur 401 global : toutes les requêtes apiRequest en bénéficient.
setUnauthorizedHandler(refreshAccessToken);

export const authStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getState(): AuthState | null {
    return state;
  },

  isInitialized(): boolean {
    return initialized;
  },

  getToken(): string | null {
    return state?.token ?? null;
  },

  /** Restaure la session via le cookie refresh au démarrage de l'app. */
  async initializeAuth(): Promise<AuthUser | null> {
    if (initialized) return state?.user ?? null;
    initialized = true;
    const token = await refreshAccessToken();
    return token ? (state?.user ?? null) : null;
  },

  /** Recharge l'utilisateur courant (GET /auth/me). */
  async fetchCurrentUser(): Promise<AuthUser | null> {
    if (!state?.token) return null;
    try {
      const user = await apiRequest<AuthUser>("/auth/me", {
        headers: authHeaders(),
      });
      setState({ ...state, user });
      return user;
    } catch {
      return null;
    }
  },

  /** Force le renouvellement de l'access token via le cookie refresh. */
  refreshAccessToken,

  async login(email: string, password: string) {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
    );
    setState({ token: res.accessToken, user: res.user });
    return res.user;
  },

  async register(name: string, email: string, password: string) {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>(
      "/auth/register",
      { method: "POST", body: JSON.stringify({ name, email, password }) },
    );
    setState({ token: res.accessToken, user: res.user });
    return res.user;
  },

  async updateProfile(input: {
    name?: string;
    telephone?: string;
    adresse?: string;
    ville?: string;
  }) {
    if (!state?.token) throw new Error("Non connecté");
    const user = await apiRequest<AuthUser>("/auth/profile", {
      method: "PATCH",
      headers: authHeaders(),
      body: JSON.stringify(input),
    });
    setState({ ...state, user });
    return user;
  },

  loginWithGoogle() {
    window.location.href = `${apiOrigin}/api/v1/auth/google`;
  },

  /** Retour de Google OAuth : le cookie session est déjà posé → refresh pour obtenir l'access token. */
  async handleAuthCallback(): Promise<boolean> {
    const hash = window.location.hash;
    const isCallback = hash.startsWith("#auth-callback");
    const oauthError = hash.match(/#login\?error=([^&]+)/);
    if (!isCallback && !oauthError) return false;
    window.location.hash = "";
    if (oauthError) return false;
    const user = await this.initializeAuth();
    return !!user;
  },

  async logout() {
    const token = state?.token;
    setState(null);
    try {
      await apiRequest("/auth/logout", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch {
      // session déjà invalide côté serveur
    }
  },

  async logoutAll() {
    setState(null);
    await apiRequest("/auth/logout-all", {
      method: "POST",
      headers: authHeaders(),
    }).catch(() => {});
  },

  async listSessions(): Promise<SessionInfo[]> {
    return apiRequest<SessionInfo[]>("/auth/sessions", {
      headers: authHeaders(),
    });
  },

  async revokeSession(sessionId: number) {
    return apiRequest<{ success: boolean }>(`/auth/sessions/${sessionId}`, {
      method: "DELETE",
      headers: authHeaders(),
    });
  },
};

export function useAuth(): AuthState | null {
  return useSyncExternalStore(authStore.subscribe, () => state);
}
