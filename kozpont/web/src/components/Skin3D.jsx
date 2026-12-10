// A 3D skin-előnézet (skinview3d + three.js) – külön csomagban, csak a skin-oldalakon töltődik be.
import { useEffect, useRef } from 'react';
import { IdleAnimation, RunningAnimation, SkinViewer, WalkingAnimation, WaveAnimation } from 'skinview3d';
import { defaultSkin } from './Skin.jsx';

const ANIMATIONS = {
  idle: () => new IdleAnimation(),
  wave: () => new WaveAnimation(),
  walk: () => {
    const a = new WalkingAnimation();
    a.speed = 0.65;
    return a;
  },
  run: () => {
    const a = new RunningAnimation();
    a.speed = 0.7;
    return a;
  },
};

/** Forgatható 3D karakter. A skin nélküli játékos az alap Lunarya-karaktert kapja. */
export default function SkinCanvas({ skin, model = 'classic', cape, width = 300, height = 400, animation = 'walk', rotate = true, zoom = 0.85, interactive = true }) {
  const ref = useRef(null);
  const viewer = useRef(null);

  useEffect(() => {
    const v = new SkinViewer({ canvas: ref.current, width, height, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
    v.zoom = zoom;
    v.fov = 50;
    v.controls.enableZoom = false;
    v.controls.enablePan = false;
    v.controls.enableRotate = interactive;
    v.globalLight.intensity = 3;
    v.cameraLight.intensity = 0.6;
    viewer.current = v;
    return () => {
      v.dispose();
      viewer.current = null;
    };
    // a méret és az irányítás egyszer áll be
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.loadSkin(skin || defaultSkin(), { model: model === 'slim' ? 'slim' : 'default' });
  }, [skin, model]);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    if (cape) v.loadCape(cape);
    else v.loadCape(null);
  }, [cape]);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.animation = (ANIMATIONS[animation] || ANIMATIONS.idle)();
  }, [animation]);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.autoRotate = rotate;
    v.autoRotateSpeed = 0.7;
  }, [rotate]);

  return <canvas ref={ref} style={{ width, height }} />;
}

