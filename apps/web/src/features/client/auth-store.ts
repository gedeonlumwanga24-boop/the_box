import { useSyncExternalStore } from "react";
import { apiOrigin, apiRequest } from "../shared/api";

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

const STORAGE_KEY = "thebox-auth";

const readStorage = (): AuthState | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthState;
    return parsed?.token && parsed?.user ? parsed : null;
  } catch {
    return null;
  }
};

let state: AuthState | null = readStorage();
const listeners = new Set<() => void>();

const persist = () => {
  try {
    if (state) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // stockage indisponible
  }
  listeners.forEach((listener) => listener());
};

const authHeaders = () => ({
  Authorization: `Bearer ${state?.token ?? ""}`,
});

export const authStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getState(): AuthState | null {
    return state;
  },

  getToken(): string | null {
    return state?.token ?? null;
  },

  async refresh(): Promise<AuthUser | null> {
    if (!state?.token) return null;
    try {
      const user = await apiRequest<AuthUser>("/auth/me", {
        headers: authHeaders(),
      });
      state = { ...state, user };
      persist();
      return user;
    } catch {
      state = null;
      persist();
      return null;
    }
  },

  async login(email: string, password: string) {
    const res = await apiRequest<{ token: string; user: AuthUser }>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
    );
    state = res;
    persist();
    return res.user;
  },

  async register(name: string, email: string, password: string) {
    const res = await apiRequest<{ token: string; user: AuthUser }>(
      "/auth/register",
      { method: "POST", body: JSON.stringify({ name, email, password }) },
    );
    state = res;
    persist();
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
    state = { ...state, user };
    persist();
    return user;
  },

  loginWithGoogle() {
    window.location.href = `${apiOrigin}/api/v1/auth/google`;
  },

  async consumeAuthCallback(): Promise<boolean> {
    const hash = window.location.hash;
    const match = hash.match(/#auth-callback\?token=([^&]+)/);
    if (!match) return false;
    const token = decodeURIComponent(match[1]);
    window.location.hash = "";
    try {
      const user = await apiRequest<AuthUser>("/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
      });
      state = { token, user };
      persist();
      return true;
    } catch {
      return false;
    }
  },

  async logout() {
    const token = state?.token;
    state = null;
    persist();
    if (token) {
      try {
        await apiRequest("/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // session déjà invalide côté serveur
      }
    }
  },
};

export function useAuth(): AuthState | null {
  return useSyncExternalStore(authStore.subscribe, () => state);
}
