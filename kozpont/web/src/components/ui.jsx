// A Központ közös építőelemei: gombok, mezők, ablakok, értesítések, játékosfej, kredit.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  Copy,
  Check,
  Eye,
  EyeOff,
  Gem,
  Info,
  LoaderCircle,
  TriangleAlert,
  X,
} from 'lucide-react';

export function Spinner({ inline }) {
  if (inline) return <LoaderCircle className="spin" size={16} />;
  return (
    <div className="loading" aria-label="Betöltés…">
      <LoaderCircle className="spin" />
    </div>
  );
}

/** Csontváz-sorok betöltés közben (táblázatok, listák helyén). */
export function Skeleton({ rows = 4, height = 18 }) {
  return (
    <div className="stack s" style={{ padding: 22 }}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skel" style={{ height, width: `${92 - ((i * 17) % 35)}%` }} />
      ))}
    </div>
  );
}

export function Empty({ icon: Icon = Info, title, text, children }) {
  return (
    <div className="empty">
      <div className="orb">
        <Icon />
      </div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {children && <div className="actions">{children}</div>}
    </div>
  );
}

const ALERT_ICON = { info: Info, ok: CircleCheck, warn: TriangleAlert, error: CircleAlert };

export function Alert({ kind = 'info', title, children, action }) {
  if (!children && !title) return null;
  const Icon = ALERT_ICON[kind] || Info;
  return (
    <div className={`alert ${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <Icon />
      <div className="grow">
        {title && <strong>{title}</strong>}
        {children}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, error, hint, aside, children }) {
  return (
    <label className={`field${error ? ' has-error' : ''}`}>
      {(label || aside) && (
        <span className="field-label">
          <span>{label}</span>
          {aside}
        </span>
      )}
      {children}
      {error ? (
        <span className="field-error">
          <CircleAlert />
          {error}
        </span>
      ) : (
        hint && <span className="hint">{hint}</span>
      )}
    </label>
  );
}

/** Beviteli mező ikonnal a bal oldalon. */
export function IconInput({ icon: Icon, ...props }) {
  return (
    <div className="input-icon">
      <Icon />
      <input {...props} />
    </div>
  );
}

/** Jelszómező megjelenítés-kapcsolóval. */
export function PasswordInput({ icon: Icon, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-icon">
      {Icon && <Icon />}
      <input {...props} type={show ? 'text' : 'password'} style={Icon ? undefined : { paddingLeft: 14 }} />
      <button type="button" className="reveal" onClick={() => setShow((s) => !s)} aria-label={show ? 'Jelszó elrejtése' : 'Jelszó mutatása'} tabIndex={-1}>
        {show ? <EyeOff /> : <Eye />}
      </button>
    </div>
  );
}

/** Jelszó erőssége 0–4 között. */
export function passwordScore(pw) {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-zA-Z]/.test(pw) && /\d/.test(pw)) s++;
  if (/[^a-zA-Z0-9]/.test(pw) || (/[a-z]/.test(pw) && /[A-Z]/.test(pw))) s++;
  return Math.min(4, s);
}

const STRENGTH = [
  ['', 'var(--surface-3)'],
  ['Gyenge', 'var(--err)'],
  ['Közepes', 'var(--warn)'],
  ['Erős', '#9be37a'],
  ['Nagyon erős', 'var(--ok)'],
];

export function Strength({ password }) {
  const score = passwordScore(password);
  if (!password) return null;
  const [label, color] = STRENGTH[score];
  return (
    <div className="stack s" style={{ gap: 6 }}>
      <div className="strength">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} style={{ background: i <= score ? color : undefined }} />
        ))}
      </div>
      <span className="hint" style={{ color }}>
        Jelszó erőssége: {label || 'Túl rövid'}
      </span>
    </div>
  );
}

export function Switch({ checked, onChange, children }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="track" />
      {children}
    </label>
  );
}

export function Pill({ tone = '', dot, icon: Icon, children }) {
  return (
    <span className={`pill ${tone}`}>
      {dot && <span className="dot" />}
      {Icon && <Icon />}
      {children}
    </span>
  );
}

export function Tile({ icon: Icon, tone = '', size = '' }) {
  return (
    <span className={`tile ${size} ${tone ? `tone-${tone}` : ''}`}>
      <Icon />
    </span>
  );
}

export function PageHead({ icon, tone, title, sub, actions }) {
  return (
    <div className="page-head">
      {icon && <Tile icon={icon} tone={tone} size="lg" />}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function CardHead({ icon: Icon, title, sub, children }) {
  return (
    <div className="card-head">
      <div>
        <h2>
          {Icon && <Icon />}
          {title}
        </h2>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ icon, tone, label, value, foot }) {
  return (
    <div className="card stat">
      <Tile icon={icon} tone={tone} />
      <div className="grow">
        <div className="label">{label}</div>
        <div className="value">{value}</div>
        {foot && <div className="foot">{foot}</div>}
      </div>
    </div>
  );
}

/** Szegmentált fülsor. */
export function Seg({ value, onChange, items }) {
  return (
    <div className="seg" role="tablist">
      {items.map(({ value: v, label, icon: Icon, count }) => (
        <button key={v} type="button" role="tab" aria-selected={value === v} className={value === v ? 'active' : ''} onClick={() => onChange(v)}>
          {Icon && <Icon />}
          {label}
          {count !== undefined && <span className="count">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Modal({ title, sub, icon, tone, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // Portálon át a <body>-ba: az üvegpanelek (backdrop-filter) befoglalnák a fix pozíciójú ablakot.
  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="modal-head">
          {icon && <Tile icon={icon} tone={tone} />}
          <div className="grow">
            <h2>{title}</h2>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <button className="btn ghost icon sm" onClick={onClose} aria-label="Bezárás">
            <X />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Kattintásra kívül bezáródó lenyíló menü. */
export function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, setOpen]);
  return ref;
}

/** Űrlap-állapot hibakezeléssel: a szerver hibája a megfelelő mező alá kerül. */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }));
  const submit = (fn) => async (e) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await fn(values);
    } catch (err) {
      setError({ message: err.message, field: err.data?.field });
    } finally {
      setBusy(false);
    }
  };
  const fieldError = (k) => (error?.field === k ? error.message : null);
  const formError = error && !error.field ? error.message : null;
  return { values, setValues, set, submit, busy, error, setError, fieldError, formError };
}

export function fieldFail(message, field) {
  return Object.assign(new Error(message), { data: { field } });
}

// ── Értesítések ─────────────────────────────────────────────────────

const ToastContext = createContext(() => {});
const TOAST_ICON = { ok: CircleCheck, error: CircleX, info: Info };

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const push = useCallback((text, kind = 'ok') => {
    const n = ++id.current;
    setItems((l) => [...l, { n, text, kind }]);
    setTimeout(() => setItems((l) => l.filter((t) => t.n !== n)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => {
          const Icon = TOAST_ICON[t.kind] || CircleCheck;
          return (
            <div key={t.n} className={`toast ${t.kind}`}>
              <Icon />
              <span>{t.text}</span>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

export function CopyButton({ text, label = 'Másolás', className = 'btn outline sm' }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={() =>
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        })
      }
    >
      {done ? <Check /> : <Copy />}
      {done ? 'Kimásolva' : label}
    </button>
  );
}

/** A játékos arca a skinjéből (8×8 + kalapréteg), pixeles nagyítással. */
export function Face({ skin, size = 28, round }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, 8, 8);
    const fallback = () => {
      g.fillStyle = '#6a5fd6';
      g.fillRect(0, 0, 8, 8);
      g.fillStyle = '#8a80f0';
      g.fillRect(0, 0, 8, 2);
      g.fillStyle = '#efeaff';
      g.fillRect(1, 4, 2, 1);
      g.fillRect(5, 4, 2, 1);
      g.fillStyle = '#3b3290';
      g.fillRect(2, 4, 1, 1);
      g.fillRect(5, 4, 1, 1);
      g.fillRect(3, 6, 2, 1);
    };
    if (!skin) return fallback();
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      g.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8);
      g.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8);
    };
    img.onerror = fallback;
    img.src = skin;
  }, [skin]);
  return (
    <canvas
      ref={ref}
      width={8}
      height={8}
      className={`avatar${round ? ' round' : ''}`}
      style={{ width: size, height: size, borderRadius: round ? '50%' : Math.max(5, size / 5) }}
    />
  );
}

export function Credits({ value, className = '' }) {
  return (
    <span className={`credits ${className}`}>
      <Gem />
      {new Intl.NumberFormat('hu-HU').format(value ?? 0)}
    </span>
  );
}
