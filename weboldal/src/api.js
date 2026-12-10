import { useEffect, useState } from 'react';

/** A Lunarya Központ címe (VITE_KOZPONT_URL), innen jön minden adat. */
export const KOZPONT = (import.meta.env.VITE_KOZPONT_URL || 'https://kozpont.lunarya.hu').replace(/\/+$/, '');

/** Központ-oldal linkje, pl. kz('/regisztracio'). */
export const kz = (path = '/') => `${KOZPONT}${path}`;

const cache = new Map();

/** GET a Központ API-jára; az azonos kéréseket egyszer küldi el. */
export function get(path, { auth = false } = {}) {
  if (!cache.has(path)) {
    const p = fetch(`${KOZPONT}${path}`, { credentials: auth ? 'include' : 'omit', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .catch((e) => {
        cache.delete(path);
        throw e;
      });
    cache.set(path, p);
  }
  return cache.get(path);
}

export function useApi(path, opts) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    get(path, opts).then(
      (data) => alive && setState({ data, error: null, loading: false }),
      (error) => alive && setState({ data: null, error, loading: false }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return state;
}

export const useSite = () => useApi('/api/site');
export const useStatus = () => useApi('/api/status');
export const useLatest = () => useApi('/api/launcher/latest');
export const useMe = () => useApi('/api/auth/me', { auth: true });

export const num = (n) => new Intl.NumberFormat('hu-HU').format(n ?? 0);

export function date(ms, withTime = false) {
  if (!ms) return '';
  return new Intl.DateTimeFormat('hu-HU', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(ms));
}

/** Az oldal címe a böngészőfülön. */
export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Lunarya` : 'Lunarya – magyar Minecraft-szerver saját klienssel';
  }, [title]);
}
