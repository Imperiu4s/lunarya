// Belépés, regisztráció, elfelejtett jelszó, új jelszó, e-mail-megerősítés.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, AtSign, CircleCheck, CircleX, KeyRound, Lock, Mail, MailCheck, ShieldCheck, Ticket, User } from 'lucide-react';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Field, IconInput, PasswordInput, Spinner, Strength, fieldFail, useForm } from '../components/ui.jsx';

function AuthCard({ title, sub, children, foot }) {
  useEffect(() => {
    document.title = `${title} · Lunarya Központ`;
  }, [title]);
  return (
    <div className="auth-card">
      <img className="mobile-logo" src="/logo.png" alt="" />
      <div className="head">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
      {foot && <div className="auth-alt">{foot}</div>}
    </div>
  );
}

function Result({ ok, title, children, action }) {
  return (
    <div className="auth-card">
      <div className={`result-icon tile ${ok ? 'tone-ok' : 'tone-err'}`} style={{ width: 64, height: 64 }}>
        {ok ? <CircleCheck /> : <CircleX />}
      </div>
      <div className="head">
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}

function safeBack(v) {
  return v && v.startsWith('/') && !v.startsWith('//') ? v : '/fiok';
}

export function Login() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const f = useForm({ login: '', password: '', code: '' });
  const [twoFactor, setTwoFactor] = useState(false);
  const onSubmit = f.submit(async (v) => {
    const r = await post('/auth/login', twoFactor ? v : { login: v.login, password: v.password });
    if (r.twoFactor) {
      setTwoFactor(true);
      return;
    }
    setUser(r.user);
    nav(safeBack(params.get('vissza')), { replace: true });
  });
  if (twoFactor)
    return (
      <AuthCard
        title="Kétlépcsős azonosítás"
        sub="Írd be a hitelesítő alkalmazásod hatjegyű kódját, vagy egy helyreállítási kódot."
        foot={
          <button type="button" className="linklike" onClick={() => (setTwoFactor(false), f.setValues((x) => ({ ...x, code: '' })))}>
            <ArrowLeft size={16} /> Vissza
          </button>
        }
      >
        <form className="stack" onSubmit={onSubmit}>
          <Alert kind="error">{f.error?.message}</Alert>
          <Field label="Biztonsági kód">
            <IconInput
              icon={ShieldCheck}
              autoFocus
              autoComplete="one-time-code"
              inputMode="text"
              maxLength={11}
              value={f.values.code}
              onChange={f.set('code')}
              placeholder="123456"
              required
              style={{ letterSpacing: '0.2em', fontFamily: 'var(--mono)' }}
            />
          </Field>
          <button className="btn lg block mt-s" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <ArrowRight />}
            Belépés
          </button>
        </form>
      </AuthCard>
    );
  return (
    <AuthCard
      title="Üdv újra!"
      sub="Lépj be a Lunarya-fiókodba."
      foot={
        <>
          Még nincs fiókod? <Link to="/regisztracio">Regisztrálj ingyen</Link>
        </>
      }
    >
      <form className="stack" onSubmit={onSubmit}>
        <Alert kind="error">{f.error?.message}</Alert>
        <Field label="Játékosnév vagy e-mail-cím">
          <IconInput icon={User} autoFocus autoComplete="username" value={f.values.login} onChange={f.set('login')} placeholder="pl. Lunarya123" required />
        </Field>
        <Field label="Jelszó" aside={<Link to="/elfelejtett-jelszo">Elfelejtetted?</Link>}>
          <PasswordInput icon={Lock} autoComplete="current-password" value={f.values.password} onChange={f.set('password')} placeholder="••••••••" required />
        </Field>
        <button className="btn lg block mt-s" disabled={f.busy}>
          {f.busy ? <Spinner inline /> : <ArrowRight />}
          {f.busy ? 'Belépés…' : 'Belépés'}
        </button>
      </form>
    </AuthCard>
  );
}

export function Register() {
  const { setUser, site } = useAuth();
  const nav = useNavigate();
  const [done, setDone] = useState(null);
  const [params] = useSearchParams();
  const [showCode, setShowCode] = useState(Boolean(params.get('kod')));
  const f = useForm({ username: '', email: '', password: '', password2: '', terms: false, newsletter: false, creatorCode: params.get('kod') || '' });
  const onSubmit = f.submit(async (v) => {
    if (v.password !== v.password2) throw fieldFail('A két jelszó nem egyezik.', 'password2');
    const r = await post('/auth/register', {
      username: v.username,
      email: v.email,
      password: v.password,
      terms: v.terms,
      newsletter: v.newsletter,
      ...(v.creatorCode.trim() ? { creatorCode: v.creatorCode.trim() } : {}),
    });
    setUser(r.user);
    if (r.needsVerification) setDone(r.user);
    else nav('/fiok', { replace: true });
  });
  if (done) {
    return (
      <div className="auth-card">
        <div className="result-icon tile" style={{ width: 64, height: 64 }}>
          <MailCheck />
        </div>
        <div className="head">
          <h1>Nézd meg a leveleid!</h1>
          <p>
            Elküldtük a megerősítő levelet ide: <strong style={{ color: '#fff' }}>{done.email}</strong>. Kattints a benne lévő
            linkre, és utána beléphetsz a launcherbe is. Ha nem találod, nézd meg a spam mappát.
          </p>
        </div>
        <Link className="btn lg block" to="/fiok">
          Tovább a fiókomhoz <ArrowRight />
        </Link>
      </div>
    );
  }
  const terms = site.websiteUrl ? (
    <a href={`${site.websiteUrl}/szabalyzat`} target="_blank" rel="noreferrer">
      szabályzatot és az ÁSZF-et
    </a>
  ) : (
    'szabályzatot és az ÁSZF-et'
  );
  return (
    <AuthCard
      title="Fiók létrehozása"
      sub="Ezzel a fiókkal lépsz be a launcherbe és a szerverre."
      foot={
        <>
          Van már fiókod? <Link to="/belepes">Lépj be</Link>
        </>
      }
    >
      <form className="stack" onSubmit={onSubmit}>
        <Alert kind="error">{f.formError}</Alert>
        <Field label="Játékosnév" error={f.fieldError('username')} hint="3–16 karakter: angol betűk, számok, aláhúzás. Ez lesz a neved a játékban.">
          <IconInput icon={User} autoFocus autoComplete="username" maxLength={16} value={f.values.username} onChange={f.set('username')} placeholder="pl. Lunarya123" required />
        </Field>
        <Field label="E-mail-cím" error={f.fieldError('email')}>
          <IconInput icon={AtSign} type="email" autoComplete="email" value={f.values.email} onChange={f.set('email')} placeholder="te@pelda.hu" required />
        </Field>
        <Field label="Jelszó" error={f.fieldError('password')}>
          <PasswordInput icon={Lock} autoComplete="new-password" value={f.values.password} onChange={f.set('password')} placeholder="Legalább 8 karakter, betű és szám" required />
        </Field>
        <Strength password={f.values.password} />
        <Field label="Jelszó még egyszer" error={f.fieldError('password2')}>
          <PasswordInput icon={KeyRound} autoComplete="new-password" value={f.values.password2} onChange={f.set('password2')} required />
        </Field>
        {showCode ? (
          <Field label="Creator kód (nem kötelező)" error={f.fieldError('creatorCode')} hint="Ha egy tartalomkészítő ajánlott minket, írd be a kódját – jutalmat kapsz érte.">
            <IconInput icon={Ticket} maxLength={32} value={f.values.creatorCode} onChange={f.set('creatorCode')} placeholder="pl. NOEMI" style={{ textTransform: 'uppercase' }} />
          </Field>
        ) : (
          <button type="button" className="linklike" style={{ alignSelf: 'flex-start' }} onClick={() => setShowCode(true)}>
            <Ticket size={15} /> Van creator kódom
          </button>
        )}
        <label className="check">
          <input type="checkbox" checked={f.values.newsletter} onChange={f.set('newsletter')} />
          <span>Kérek e-mailt a fontos hírekről és eseményekről (bármikor leiratkozhatsz).</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={f.values.terms} onChange={f.set('terms')} />
          <span>Elolvastam és elfogadom a {terms}.</span>
        </label>
        {f.fieldError('terms') && <span className="field-error">{f.fieldError('terms')}</span>}
        <button className="btn lg block" disabled={f.busy}>
          {f.busy ? <Spinner inline /> : <ArrowRight />}
          {f.busy ? 'Létrehozás…' : 'Fiók létrehozása'}
        </button>
      </form>
    </AuthCard>
  );
}

export function Forgot() {
  const [sent, setSent] = useState(false);
  const f = useForm({ email: '' });
  const onSubmit = f.submit(async (v) => {
    await post('/auth/forgot-password', v);
    setSent(true);
  });
  if (sent) {
    return (
      <Result ok title="Levél elküldve" action={<Link className="btn outline lg block" to="/belepes"><ArrowLeft /> Vissza a belépéshez</Link>}>
        Ha ehhez a címhez tartozik fiók, pár percen belül megérkezik a levél egy linkkel. Nézd meg a spam mappát is.
      </Result>
    );
  }
  return (
    <AuthCard
      title="Elfelejtett jelszó"
      sub="Add meg a fiókod e-mail-címét, és küldünk egy linket az új jelszóhoz."
      foot={
        <Link to="/belepes" className="row tight" style={{ justifyContent: 'center' }}>
          <ArrowLeft size={16} /> Vissza a belépéshez
        </Link>
      }
    >
      <form className="stack" onSubmit={onSubmit}>
        <Alert kind="error">{f.error?.message}</Alert>
        <Field label="E-mail-cím">
          <IconInput icon={Mail} type="email" autoFocus value={f.values.email} onChange={f.set('email')} placeholder="te@pelda.hu" required />
        </Field>
        <button className="btn lg block" disabled={f.busy}>
          {f.busy ? <Spinner inline /> : <Mail />}
          Link küldése
        </button>
      </form>
    </AuthCard>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const [done, setDone] = useState(false);
  const f = useForm({ password: '', password2: '' });
  const onSubmit = f.submit(async (v) => {
    if (v.password !== v.password2) throw fieldFail('A két jelszó nem egyezik.', 'password2');
    await post('/auth/reset-password', { token: params.get('token'), password: v.password });
    setDone(true);
  });
  if (done) {
    return (
      <Result ok title="Új jelszó beállítva" action={<Link className="btn lg block" to="/belepes">Belépés <ArrowRight /></Link>}>
        Biztonsági okból minden eszközről kijelentkeztettünk – lépj be újra az új jelszavaddal.
      </Result>
    );
  }
  return (
    <AuthCard title="Új jelszó" sub="Válassz egy erős jelszót, amit máshol nem használsz.">
      <form className="stack" onSubmit={onSubmit}>
        <Alert kind="error">{f.formError}</Alert>
        <Field label="Új jelszó" error={f.fieldError('password')}>
          <PasswordInput icon={Lock} autoFocus autoComplete="new-password" value={f.values.password} onChange={f.set('password')} required />
        </Field>
        <Strength password={f.values.password} />
        <Field label="Új jelszó még egyszer" error={f.fieldError('password2')}>
          <PasswordInput icon={KeyRound} autoComplete="new-password" value={f.values.password2} onChange={f.set('password2')} required />
        </Field>
        <button className="btn lg block" disabled={f.busy}>
          Jelszó mentése
        </button>
      </form>
    </AuthCard>
  );
}

export function Verify() {
  const [params] = useSearchParams();
  const { refresh } = useAuth();
  const [state, setState] = useState({ busy: true });
  useEffect(() => {
    post('/auth/verify-email', { token: params.get('token') })
      .then((r) => {
        setState({ ok: true, kind: r.kind });
        refresh();
      })
      .catch((e) => setState({ error: e.message }));
  }, [params, refresh]);
  if (state.busy) return <Spinner />;
  if (state.error) {
    return (
      <Result title="Nem sikerült" action={<Link className="btn outline lg block" to="/fiok">Tovább a fiókomhoz</Link>}>
        {state.error}
      </Result>
    );
  }
  return (
    <Result ok title={state.kind === 'email' ? 'E-mail-cím frissítve' : 'E-mail-cím megerősítve'} action={<Link className="btn lg block" to="/fiok">Tovább a fiókomhoz <ArrowRight /></Link>}>
      {state.kind === 'email' ? 'Mostantól az új címedre küldjük a leveleket.' : 'Köszönjük! Most már a launcherbe is beléphetsz a fiókoddal.'}
    </Result>
  );
}
