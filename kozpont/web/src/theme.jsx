// Szezonális témák: az admin kapcsolja be őket, a játékos a Beállításokban választhat.
// Ha a játékos nem választott, az első bekapcsolt (nem teszt) téma él automatikusan.
import { useEffect, useState } from 'react';
import { get } from './api.js';

const KEY = 'lunarya-theme';
let themes = null;
let pending = null;
const listeners = new Set();

function chosen() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function currentTheme() {
  const list = themes || [];
  const c = chosen();
  if (c === 'base') return '';
  if (c && list.some((t) => t.key === c)) return c;
  return list.find((t) => !t.test)?.key || '';
}

function emit() {
  const t = currentTheme();
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  listeners.forEach((l) => l());
}

/** A témalista újratöltése (belépés után a teszt témák is látszhatnak). */
export function reloadThemes() {
  pending = get('/themes')
    .then((r) => (themes = r.themes))
    .catch(() => (themes = themes || []))
    .finally(emit);
  return pending;
}

export function useTheme() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    if (!pending) reloadThemes();
    return () => listeners.delete(l);
  }, []);
  return {
    theme: currentTheme(),
    available: themes || [],
    setTheme(key) {
      try {
        localStorage.setItem(KEY, key || 'base');
      } catch {
        /* privát mód */
      }
      emit();
    },
  };
}
