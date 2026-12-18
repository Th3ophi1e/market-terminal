import { STORAGE_PREFIX } from '../config.js';

// Petite surcouche à localStorage : JSON + préfixe + tolérance aux erreurs (quota, mode privé).
export const storage = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try { localStorage.removeItem(STORAGE_PREFIX + key); } catch { /* ignore */ }
  },
};

// Cache avec durée de vie.
export function cached(key, ttlMs) {
  const entry = storage.get('cache.' + key);
  if (entry && Date.now() - entry.at < ttlMs) return entry.value;
  return null;
}

export function putCache(key, value) {
  storage.set('cache.' + key, { at: Date.now(), value });
}
