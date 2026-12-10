// Tagfelvétel (jelentkezés a csapatba), média naptár (médiásoknak), GYIK.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  ExternalLink,
  LifeBuoy,
  Pencil,
  Plus,
  Radio,
  Send,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { date, del, post, put } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ConfirmButton, fromLocalInput, toLocalInput, useLoad } from '../components/extra.jsx';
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

// ── Média naptár ─────────────────────────────────────────────────

const WEEKDAYS = ['H', 'K', 'Sze', 'Cs', 'P', 'Szo', 'V'];
const MONTH_FMT = new Intl.DateTimeFormat('hu-HU', { year: 'numeric', month: 'long' });
const TIME_FMT = new Intl.DateTimeFormat('hu-HU', { hour: '2-digit', minute: '2-digit' });
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function MediaCalendar() {
  const toast = useToast();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const from = month.getTime() - 7 * 86_400_000;
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 8).getTime();
  const { data, error, load } = useLoad(`/media?from=${from}&to=${to}`, [from]);
  const [edit, setEdit] = useState(null);

  const cells = useMemo(() => {
    const first = new Date(month);
    const shift = (first.getDay() + 6) % 7; // hétfővel kezdődik
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - shift);
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [month]);
  const today = new Date();
  const upcoming = (data?.events || []).filter((e) => (e.endsAt || e.startsAt) >= Date.now()).slice(0, 8);

  if (error)
    return (
      <div className="card">
        <Empty icon={CalendarDays} title="A média naptár nem elérhető" text={error} />
      </div>
    );
  return (
    <>
      <PageHead
        icon={CalendarDays}
        tone="pink"
        title="Média naptár"
        sub="Jelöld be, mikor tartasz élő adást vagy mikor jelenik meg videód a Lunaryáról, így a csapat tudja hirdetni, és nem ütköznek a tartalmak."
        actions={
          <button className="btn" onClick={() => setEdit({})}>
            <Plus /> Új bejegyzés
          </button>
        }
      />
      <div className="grid g-21" style={{ alignItems: 'start' }}>
        <div className="card">
          <div className="card-head">
            <h2 style={{ textTransform: 'capitalize' }}>
              <CalendarDays /> {MONTH_FMT.format(month)}
            </h2>
            <div className="row tight">
              <button className="btn ghost icon sm" aria-label="Előző hónap" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                <ChevronLeft />
              </button>
              <button className="btn ghost sm" onClick={() => setMonth(new Date(today.getFullYear(), today.getMonth(), 1))}>
                Ma
              </button>
              <button className="btn ghost icon sm" aria-label="Következő hónap" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                <ChevronRight />
              </button>
            </div>
          </div>
          <div className="cal">
            {WEEKDAYS.map((d) => (
              <div key={d} className="cal-wd">
                {d}
              </div>
            ))}
            {cells.map((d) => {
              const evs = (data?.events || []).filter((e) => sameDay(new Date(e.startsAt), d));
              return (
                <div key={d.getTime()} className={`cal-day${d.getMonth() !== month.getMonth() ? ' out' : ''}${sameDay(d, today) ? ' today' : ''}`}>
                  <span className="cal-n">{d.getDate()}</span>
                  {evs.map((e) => (
                    <button key={e.id} className={`cal-ev ${e.kind}`} title={`${e.username}: ${e.title}`} onClick={() => setEdit(e)}>
                      {TIME_FMT.format(e.startsAt)} {e.username}
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        <div className="card">
          <CardHead icon={CalendarClock} title="Közelgő tartalmak" />
          {!data ? (
            <Skeleton rows={3} />
          ) : !upcoming.length ? (
            <Empty icon={CalendarClock} title="Nincs közelgő bejegyzés" />
          ) : (
            <div className="list">
              {upcoming.map((e) => (
                <button key={e.id} className="list-item hover" style={{ textAlign: 'left', width: '100%', background: 'none', border: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }} onClick={() => setEdit(e)}>
                  <Tile icon={e.kind === 'live' ? Radio : Video} size="sm" tone={e.kind === 'live' ? 'err' : 'info'} />
                  <div className="grow">
                    <div className="title">{e.title}</div>
                    <div className="meta">
                      {e.username} · {date(e.startsAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {edit && (
        <MediaModal
          event={edit}
          canEdit={!edit.id || edit.mine || data?.canManage}
          onClose={() => setEdit(null)}
          onDone={(msg) => {
            setEdit(null);
            toast(msg);
            load();
          }}
        />
      )}
    </>
  );
}

function MediaModal({ event, canEdit, onClose, onDone }) {
  const f = useForm({
    kind: event.kind || 'live',
    title: event.title || '',
    url: event.url || '',
    startsAt: toLocalInput(event.startsAt || Date.now() + 3_600_000),
    endsAt: toLocalInput(event.endsAt),
  });
  const body = (v) => ({ kind: v.kind, title: v.title, url: v.url || null, startsAt: fromLocalInput(v.startsAt), endsAt: fromLocalInput(v.endsAt) });
  if (!canEdit)
    return (
      <Modal title={event.title} icon={event.kind === 'live' ? Radio : Video} onClose={onClose}>
        <div className="stack s">
          <div>
            <strong>{event.username}</strong> · {event.kind === 'live' ? 'Élő adás' : 'Videó'}
          </div>
          <div className="faint">
            {date(event.startsAt)}
            {event.endsAt ? ` – ${date(event.endsAt)}` : ''}
          </div>
          {event.url && (
            <a className="btn outline sm" href={event.url} target="_blank" rel="noreferrer" style={{ alignSelf: 'flex-start' }}>
              <ExternalLink /> Megnyitás
            </a>
          )}
        </div>
      </Modal>
    );
  return (
    <Modal title={event.id ? 'Bejegyzés szerkesztése' : 'Új bejegyzés'} icon={CalendarDays} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          if (event.id) await put(`/media/${event.id}`, body(v));
          else await post('/media', body(v));
          onDone(event.id ? 'Mentve.' : 'Bejegyzés hozzáadva.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="choice-grid">
          {[
            ['live', 'Élő adás', Radio],
            ['video', 'Videó', Video],
          ].map(([v, l, Icon]) => (
            <button key={v} type="button" className={`choice${f.values.kind === v ? ' on' : ''}`} onClick={() => f.setValues((x) => ({ ...x, kind: v }))}>
              <Tile icon={Icon} size="sm" />
              <div>
                <strong>{l}</strong>
              </div>
            </button>
          ))}
        </div>
        <Field label="Cím" error={f.fieldError('title')}>
          <input value={f.values.title} onChange={f.set('title')} maxLength={100} required placeholder="Pl. Esti bedwars a Lunaryán" />
        </Field>
        <div className="grid g2">
          <Field label="Kezdés" error={f.fieldError('startsAt')}>
            <input type="datetime-local" value={f.values.startsAt} onChange={f.set('startsAt')} required />
          </Field>
          <Field label="Vége (nem kötelező)" error={f.fieldError('endsAt')}>
            <input type="datetime-local" value={f.values.endsAt} onChange={f.set('endsAt')} />
          </Field>
        </div>
        <Field label="Link (nem kötelező)" error={f.fieldError('url')}>
          <input value={f.values.url} onChange={f.set('url')} placeholder="https://twitch.tv/…" maxLength={300} />
        </Field>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : event.id ? <Pencil /> : <Plus />} {event.id ? 'Mentés' : 'Hozzáadás'}
          </button>
          {event.id && (
            <ConfirmButton
              className="btn danger"
              onConfirm={() =>
                del(`/media/${event.id}`)
                  .then(() => onDone('Bejegyzés törölve.'))
                  .catch((e) => f.setError({ message: e.message }))
              }
            >
              <Trash2 /> Törlés
            </ConfirmButton>
          )}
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
    ['Küldhetek kreditet másnak?', 'Igen, az Átutalás oldalon. Az átutalásra kis díj kerül felszámításra, és nem vonható vissza.'],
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

