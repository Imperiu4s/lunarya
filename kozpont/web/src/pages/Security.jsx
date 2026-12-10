// Kétlépcsős azonosítás (TOTP) a Beállítások oldalon: bekapcsolás QR-kóddal, helyreállítási kódok, kikapcsolás.
import { useMemo, useState } from 'react';
import { renderSVG } from 'uqr';
import { Download, KeyRound, RefreshCw, ShieldCheck, ShieldOff, Smartphone } from 'lucide-react';
import { post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useLoad } from '../components/extra.jsx';
import { Alert, CopyButton, Field, PasswordInput, Pill, Spinner, Tile, useForm, useToast } from '../components/ui.jsx';

function Qr({ text }) {
  const svg = useMemo(() => renderSVG(text, { pixelSize: 5, border: 2, whiteColor: '#ffffff', blackColor: '#0b0920' }), [text]);
  // a renderSVG csak a saját bemenetünkből (otpauth URL) állít elő SVG-t
  return <div className="qr" aria-label="QR-kód a hitelesítő alkalmazáshoz" dangerouslySetInnerHTML={{ __html: svg }} />;
}

function RecoveryCodes({ codes, onDone }) {
  const text = codes.join('\n');
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`Lunarya helyreállítási kódok\n\n${text}\n`], { type: 'text/plain' }));
    a.download = 'lunarya-helyreallitasi-kodok.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="stack">
      <Alert kind="warn" title="Mentsd el ezeket a kódokat most">
        Ha elveszíted a telefonod, ezekkel tudsz belépni. Mindegyik csak egyszer használható, és többé nem jelennek meg.
      </Alert>
      <div className="codes">
        {codes.map((c) => (
          <code key={c}>{c}</code>
        ))}
      </div>
      <div className="row">
        <CopyButton text={text} label="Másolás" />
        <button type="button" className="btn outline sm" onClick={download}>
          <Download /> Letöltés
        </button>
        <button type="button" className="btn sm" onClick={onDone}>
          Elmentettem
        </button>
      </div>
    </div>
  );
}

export function Security() {
  const { refresh } = useAuth();
  const toast = useToast();
  const { data, load } = useLoad('/me/2fa');
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const [mode, setMode] = useState(null); // 'recovery' | 'disable'
  const pw = useForm({ password: '' });
  const code = useForm({ code: '' });

  const start = pw.submit(async (v) => {
    setSetup(await post('/me/2fa/setup', v));
    pw.setValues({ password: '' });
  });
  const enable = code.submit(async (v) => {
    const r = await post('/me/2fa/enable', { code: v.code.trim() });
    setCodes(r.recoveryCodes);
    setSetup(null);
    code.setValues({ code: '' });
    toast('A kétlépcsős azonosítás bekapcsolva. A többi eszközről kijelentkeztettünk.');
    load();
    refresh();
  });
  const confirm = pw.submit(async (v) => {
    if (mode === 'disable') {
      await post('/me/2fa/disable', v);
      toast('A kétlépcsős azonosítás kikapcsolva.');
      refresh();
    } else {
      const r = await post('/me/2fa/recovery', v);
      setCodes(r.recoveryCodes);
    }
    pw.setValues({ password: '' });
    setMode(null);
    load();
  });

  return (
    <section className="settings-row">
      <div>
        <h2>
          <ShieldCheck /> Kétlépcsős azonosítás
        </h2>
        <p className="desc">
          A jelszó mellé a telefonodon lévő hitelesítő alkalmazás (pl. Google Authenticator, Microsoft Authenticator, Aegis) kódja is kell a webes belépéshez. A launcher
          belépése nem változik.
        </p>
      </div>
      <div className="stack" style={{ maxWidth: 520 }}>
        {!data ? (
          <Spinner />
        ) : codes ? (
          <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
        ) : data.enabled ? (
          <>
            <div className="summary">
              <Tile icon={ShieldCheck} tone="ok" size="sm" />
              <div className="grow">
                <strong>Bekapcsolva</strong>
                <div className="faint">{data.recoveryLeft} helyreállítási kódod maradt.</div>
              </div>
              <Pill tone="ok" dot>
                Védett
              </Pill>
            </div>
            {mode ? (
              <form className="stack" onSubmit={confirm}>
                <Alert kind="error">{pw.formError}</Alert>
                <Field label="Jelszó a megerősítéshez" error={pw.fieldError('password')}>
                  <PasswordInput autoComplete="current-password" value={pw.values.password} onChange={pw.set('password')} required autoFocus />
                </Field>
                <div className="row">
                  <button className={`btn ${mode === 'disable' ? 'danger' : ''}`} disabled={pw.busy}>
                    {pw.busy && <Spinner inline />} {mode === 'disable' ? 'Kikapcsolás' : 'Új kódok kérése'}
                  </button>
                  <button type="button" className="btn outline" onClick={() => setMode(null)}>
                    Mégse
                  </button>
                </div>
              </form>
            ) : (
              <div className="row">
                <button className="btn outline sm" onClick={() => setMode('recovery')}>
                  <RefreshCw /> Új helyreállítási kódok
                </button>
                <button className="btn danger sm" onClick={() => setMode('disable')}>
                  <ShieldOff /> Kikapcsolás
                </button>
              </div>
            )}
          </>
        ) : setup ? (
          <form className="stack" onSubmit={enable}>
            <div className="row nw" style={{ alignItems: 'flex-start', gap: 18 }}>
              <Qr text={setup.url} />
              <div className="stack s">
                <strong className="row tight">
                  <Smartphone size={16} /> 1. Olvasd be a QR-kódot
                </strong>
                <span className="faint">Vagy add meg kézzel ezt a kulcsot:</span>
                <code className="secret">{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
                <CopyButton text={setup.secret} label="Kulcs másolása" className="btn ghost sm" />
              </div>
            </div>
            <Alert kind="error">{code.formError}</Alert>
            <Field label="2. Írd be az alkalmazásban látható kódot" error={code.fieldError('code')}>
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code.values.code}
                onChange={code.set('code')}
                placeholder="123456"
                required
                style={{ letterSpacing: '0.25em', fontFamily: 'var(--mono)', maxWidth: 200 }}
              />
            </Field>
            <div className="row">
              <button className="btn" disabled={code.busy}>
                {code.busy && <Spinner inline />} Bekapcsolás
              </button>
              <button type="button" className="btn outline" onClick={() => setSetup(null)}>
                Mégse
              </button>
            </div>
          </form>
        ) : (
          <form className="stack" onSubmit={start}>
            <Alert kind="error">{pw.formError}</Alert>
            <Field label="Jelszó" error={pw.fieldError('password')} hint="A bekapcsoláshoz erősítsd meg a jelszavad.">
              <PasswordInput autoComplete="current-password" value={pw.values.password} onChange={pw.set('password')} required />
            </Field>
            <div>
              <button className="btn" disabled={pw.busy}>
                {pw.busy ? <Spinner inline /> : <KeyRound />} Beállítás indítása
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
