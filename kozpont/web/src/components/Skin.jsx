// 3D skin-előnézet (skinview3d), alapértelmezett Lunarya-karakter és köpeny-előnézet.
import { Suspense, lazy, useEffect, useRef } from 'react';

let defaultSkinUrl = null;

/** Saját, egyszerű alap-skin (lila pulóver), ha a játékos még nem töltött fel sajátot. */
export function defaultSkin() {
  if (defaultSkinUrl) return defaultSkinUrl;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const rect = (x, y, w, h, col) => {
    g.fillStyle = col;
    g.fillRect(x, y, w, h);
  };
  const SKIN = '#e9b993';
  const SKIN_D = '#d9a47e';
  const HAIR = '#2b2150';
  const HOOD = '#6c5ce7';
  const HOOD_D = '#5a4bd1';
  const HOOD_L = '#8b7dff';
  const PANTS = '#272352';
  const SHOE = '#16132e';

  // fej
  rect(0, 0, 32, 16, SKIN);
  rect(8, 0, 8, 8, HAIR); // tető
  rect(0, 8, 32, 2, HAIR); // haj körben
  rect(0, 10, 8, 2, HAIR);
  rect(16, 10, 8, 2, HAIR);
  rect(24, 8, 8, 6, HAIR); // tarkó
  // arc
  rect(9, 11, 2, 1, '#ffffff');
  rect(13, 11, 2, 1, '#ffffff');
  rect(10, 11, 1, 1, '#4b3bbf');
  rect(13, 11, 1, 1, '#4b3bbf');
  rect(11, 14, 2, 1, SKIN_D);
  // törzs
  rect(16, 16, 24, 16, HOOD);
  rect(20, 20, 8, 12, HOOD);
  rect(23, 20, 2, 5, HOOD_L); // zsinór
  rect(21, 27, 6, 3, HOOD_D); // zseb
  rect(16, 30, 24, 2, HOOD_D);
  // jobb kar
  rect(40, 16, 16, 16, HOOD);
  rect(40, 29, 16, 3, SKIN);
  rect(48, 16, 4, 4, SKIN);
  // bal kar
  rect(32, 48, 16, 16, HOOD);
  rect(32, 61, 16, 3, SKIN);
  rect(40, 48, 4, 4, SKIN);
  // lábak
  rect(0, 16, 16, 16, PANTS);
  rect(0, 29, 16, 3, SHOE);
  rect(8, 16, 4, 4, SHOE);
  rect(16, 48, 16, 16, PANTS);
  rect(16, 61, 16, 3, SHOE);
  rect(24, 48, 4, 4, SHOE);
  defaultSkinUrl = c.toDataURL('image/png');
  return defaultSkinUrl;
}

const Lazy3D = lazy(() => import('./Skin3D.jsx'));

/** Forgatható 3D karakter (a three.js külön töltődik be, csak ha kell). */
export function SkinCanvas(props) {
  const { width = 300, height = 400 } = props;
  return (
    <Suspense fallback={<div style={{ width, height }} />}>
      <Lazy3D {...props} />
    </Suspense>
  );
}

/** A köpeny elülső lapja pixeles nagyításban (a textúra 64×32-es vagy annak többszöröse). */
export function CapeFront({ src, scale = 5 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !src) return;
    const g = c.getContext('2d');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const k = img.width / 64;
      g.imageSmoothingEnabled = false;
      g.clearRect(0, 0, 10, 16);
      g.drawImage(img, 1 * k, 1 * k, 10 * k, 16 * k, 0, 0, 10, 16);
    };
    img.src = src;
  }, [src]);
  return <canvas ref={ref} width={10} height={16} style={{ width: 10 * scale, height: 16 * scale }} />;
}
