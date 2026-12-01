/**
 * Where the token pair lives. Expo apps back this with expo-secure-store;
 * Next consoles keep it in memory plus sessionStorage (see FRONTEND-API §3).
 */
export type TokenPair = { accessToken: string; refreshToken: string };

export interface TokenStore {
  load(): Promise<TokenPair | null>;
  save(tokens: TokenPair): Promise<void>;
  clear(): Promise<void>;
}

/** Process memory only: the session dies with the tab or the app. */
export function memoryTokenStore(): TokenStore {
  let tokens: TokenPair | null = null;
  return {
    async load() {
      return tokens;
    },
    async save(next) {
      tokens = next;
    },
    async clear() {
      tokens = null;
    },
  };
}

/** A minimal async key-value interface, matching expo-secure-store's. */
export type KeyValueStorage = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

/**
 * Persists the pair under one key. Reads are cached so each request does not
 * hit the Keystore; a failing storage (web, no secure hardware) degrades to a
 * session that lasts for this launch only.
 */
export function keyValueTokenStore(storage: KeyValueStorage, key: string): TokenStore {
  let cache: TokenPair | null | undefined;
  return {
    async load() {
      if (cache !== undefined) return cache;
      try {
        const raw = await storage.getItemAsync(key);
        cache = raw ? (JSON.parse(raw) as TokenPair) : null;
      } catch {
        cache = null;
      }
      return cache;
    },
    async save(next) {
      cache = next;
      try {
        await storage.setItemAsync(key, JSON.stringify(next));
      } catch {
        // In-memory for this launch.
      }
    },
    async clear() {
      cache = null;
      try {
        await storage.deleteItemAsync(key);
      } catch {
        // Nothing stored.
      }
    },
  };
}

/** Wraps the browser's sessionStorage (or any sync Storage) as a KeyValueStorage. */
export function webStorage(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): KeyValueStorage {
  return {
    async getItemAsync(key) {
      return storage.getItem(key);
    },
    async setItemAsync(key, value) {
      storage.setItem(key, value);
    },
    async deleteItemAsync(key) {
      storage.removeItem(key);
    },
  };
}
