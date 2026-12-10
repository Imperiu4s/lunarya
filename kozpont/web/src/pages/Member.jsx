// Tagfelvétel (jelentkezés a csapatba), média naptár (médiásoknak), GYIK.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  LifeBuoy,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { date, del, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ConfirmButton, useLoad } from '../components/extra.jsx';
import { Alert, CardHead, Empty, Field, Modal, PageHead, Pill, Skeleton, Spinner, Tile, useForm, useToast } from '../components/ui.jsx';

// ── Tagfelvétel ──────────────────────────────────────────────────

const APP_TONE = { pending: 'warn', interview: 'info', accepted: 'ok', rejected: 'err' };

export function Apply() {
  const toast = useToast();
  const { data, load } = useLoad('/apply');
  const [open, setOpen] = useState(null);
  const applied = new Set(data?.mine.map((a) => a.roundId));
  const act = (fn, msg) => async () => {
    try {
      await fn();
      toast(msg);
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <>
      <PageHead icon={UserPlus} title="Tagfelvétel" sub="Csatlakoznál a Lunarya csapatához? Itt jelentkezhetsz a nyitott tagfelvételekre, és követheted a jelentkezésed állapotát." />
      {!data ? (
        <Skeleton rows={5} />
      ) : (
        <div className="stack l">
          {data.mine.length > 0 && (
            <div className="card">
              <CardHead icon={ClipboardList} title="Jelentkezéseim" />
              <div className="list">
                {data.mine.map((a) => (
                  <div key={a.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                    <Tile icon={ClipboardList} size="sm" tone={APP_TONE[a.status]} />
                    <div className="grow">
                      <div className="title">{a.title}</div>
                      <div className="meta">Beküldve: {date(a.createdAt)}</div>
                      {a.note && <div className="note-box">{a.note}</div>}
                      {a.status === 'interview' && (
                        <div className="stack s mt-s">
                          <strong style={{ fontSize: '0.9rem' }}>Válassz időpontot a szóbelihez:</strong>
                          {!a.slots.length ? (
                            <span className="faint">Még nincs kiírt időpont – nézz vissza később.</span>
                          ) : (
                            <div className="row tight">
                              {a.slots.map((s) => {
                                const full = s.taken >= s.capacity && a.slotId !== s.id;
                                return (
                                  <button
                                    key={s.id}
                                    className={`btn sm ${a.slotId === s.id ? '' : 'outline'}`}
                                    disabled={full}
                                    onClick={act(() => post(`/apply/app/${a.id}/slot`, { slotId: s.id }), 'Időpont lefoglalva.')}
                                  >
                                    {a.slotId === s.id && <Check />} {date(s.startsAt)} {full ? '(betelt)' : ''}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <Pill tone={APP_TONE[a.status]} dot>
                      {a.statusLabel}
                    </Pill>
                    {['pending', 'interview'].includes(a.status) && (
                      <ConfirmButton className="btn ghost sm" onConfirm={act(() => del(`/apply/app/${a.id}`), 'Jelentkezés visszavonva.')}>
                        <X /> Visszavonás
                      </ConfirmButton>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
          {!data.rounds.length ? (
            <div className="card">
              <Empty icon={UserPlus} title="Most nincs nyitott tagfelvétel" text="Kövesd a Discordot és a híreket – ha keresünk új csapattagot, itt jelentkezhetsz." />
            </div>
          ) : (
            <div className="grid g2">
              {data.rounds.map((r) => (
                <div key={r.id} className="card pad stack">
                  <div className="row nw" style={{ alignItems: 'flex-start' }}>
                    <Tile icon={UserPlus} tone="info" />
                    <div className="grow">
                      <h2 style={{ margin: 0 }}>{r.title}</h2>
                      <div className="faint">{r.endsAt ? `Jelentkezési határidő: ${date(r.endsAt)}` : 'Nincs határidő'}</div>
                    </div>
                  </div>
                  {r.description && <p className="pre-line" style={{ margin: 0 }}>{r.description}</p>}
                  <div className="row">
                    {applied.has(r.id) ? (
                      <Pill tone="ok" icon={Check}>
                        Már jelentkeztél
                      </Pill>
                    ) : (
                      <button className="btn" onClick={() => setOpen(r)} disabled={!r.open}>
                        <Send /> Jelentkezem
                      </button>
                    )}
                    <span className="faint">{r.questions.length} kérdés</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {open && (
        <ApplyModal
          round={open}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            toast('Jelentkezés elküldve! Az állapotát itt követheted.');
            load();
          }}
        />
      )}
    </>
  );
}

function ApplyModal({ round, onClose, onDone }) {
  const f = useForm(Object.fromEntries(round.questions.map((_, i) => [`q${i}`, ''])));
  return (
    <Modal title={round.title} sub="Válaszolj őszintén és részletesen." icon={UserPlus} onClose={onClose} wide>
      <form className="stack" onSubmit={f.submit(async (v) => post(`/apply/${round.id}`, { answers: round.questions.map((_, i) => v[`q${i}`]) }).then(onDone))}>
        <Alert kind="error">{f.formError}</Alert>
        {round.questions.map((qu, i) => (
          <Field key={i} label={`${i + 1}. ${qu.text}${qu.required ? '' : ' (nem kötelező)'}`} error={f.fieldError(`q${i}`)}>
            {qu.long ? (
              <textarea rows={4} value={f.values[`q${i}`]} onChange={f.set(`q${i}`)} maxLength={3000} required={qu.required} />
            ) : (
              <input value={f.values[`q${i}`]} onChange={f.set(`q${i}`)} maxLength={3000} required={qu.required} />
            )}
          </Field>
        ))}
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <Send />} Jelentkezés elküldése
          </button>
          <button type="button" className="btn outline" onClick={onClose}>
            Mégse
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── GYIK ─────────────────────────────────────────────────────────

const FAQ = [
  ['Fiók', [
    ['Hogyan lépek fel a szerverre?', 'Töltsd le a Lunarya klienst, lépj be a Központ-fiókoddal, és kattints a Csatlakozásra. A szerverre csak a Lunarya kliensből lehet fellépni.'],
    ['Elfelejtettem a jelszavam.', 'A belépésnél kattints az „Elfelejtett jelszó” linkre, és küldünk egy visszaállító levelet az e-mail-címedre.'],
    ['Mi az a kétlépcsős azonosítás?', 'A jelszó mellé egy hitelesítő alkalmazás (pl. Google Authenticator, Aegis) hatjegyű kódja is kell a webes belépéshez. A Beállítások → Biztonság részen kapcsolhatod be.'],
    ['Megváltoztathatom a nevem?', 'Igen, a boltban található névváltoztatás szolgáltatással. A régi neved felszabadul.'],
  ]],
  ['Kredit és bolt', [
    ['Hogyan tölthetek fel kreditet?', 'A Kreditfeltöltés oldalon válassz csomagot, a fizetés a Tebexen keresztül történik. A kredit pár másodpercen belül megérkezik.'],
    ['Mit vehetek kreditből?', 'Rangokat, kozmetikumokat (köpenyeket), csomagokat és szolgáltatásokat. A Rangok oldalon össze is hasonlíthatod a rangokat.'],
    ['Küldhetek kreditet másnak?', 'Igen, az Átutalás oldalon, díjmentesen. Az átutalás azonnali, és nem vonható vissza.'],
    ['Mi az a creator kód?', 'Vásárláskor – a boltban és kreditfeltöltéskor – beírhatod egy tartalomkészítő kódját, így őt támogatod. Neked ez semmibe sem kerül, és a következő vásárlásnál már előre kitöltve várja a kód.'],
    ['Mi a Piac?', 'A Piacon eladhatod a felesleges kozmetikumaidat más játékosoknak kreditért, vagy közvetlen ajánlatot küldhetsz egy játékosnak.'],
    ['Hol váltom be az ajándékkódomat?', 'A Kódbeváltás oldalon. Minden kódot fiókonként egyszer lehet beváltani.'],
  ]],
  ['Játék', [
    ['Hogyan működik a casino?', 'Minden nap, amikor néhány percet játszol a szerveren, egy aktív napnak számít. Bizonyos számú aktív nap után ingyenes pörgetést kapsz.'],
    ['Hogyan állítok skint?', 'A Skin és köpeny oldalon feltöltheted a saját skinedet, vagy választhatsz az alap skinek közül. Minden Lunarya-játékos ezt látja rajtad.'],
    ['Ki vagyok tiltva, mit tehetek?', 'Ideiglenes kitiltásnál a Kitiltáscsökkentés oldalon kreditért felére csökkentheted a hátralévő időt. Ha szerinted tévedés történt, nyiss ticketet.'],
  ]],
];

export function Faq() {
  const { user } = useAuth();
  const [open, setOpen] = useState('0-0');
  return (
    <>
      <PageHead icon={CircleHelp} title="Gyakori kérdések" sub="A leggyakoribb kérdések a fiókról, a kreditről és a játékról." />
      <div className="stack l">
        {FAQ.map(([group, items], gi) => (
          <div key={group} className="card">
            <CardHead title={group} />
            <div className="faq">
              {items.map(([qn, a], i) => {
                const key = `${gi}-${i}`;
                return (
                  <div key={key} className={`faq-item${open === key ? ' open' : ''}`}>
                    <button type="button" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                      <span>{qn}</span>
                      <ChevronRight className="chev" />
                    </button>
                    {open === key && <p>{a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <Alert
          kind="info"
          title="Nem találtad a választ?"
          action={
            <Link className="btn sm" to={user ? '/ticketek/uj' : '/belepes?vissza=/ticketek/uj'}>
              <LifeBuoy /> Ticket nyitása
            </Link>
          }
        >
          Írj nekünk egy ticketet, és a csapat hamarosan válaszol.
        </Alert>
      </div>
    </>
  );
}

