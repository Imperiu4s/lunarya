// Ticketek: saját lista, új ticket, beszélgetés. A csapat ugyanitt kezeli őket (admin nézetből).
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bug,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  CreditCard,
  Flag,
  Gamepad2,
  Gavel,
  Inbox,
  LifeBuoy,
  Lock,
  MessageSquare,
  Plus,
  Send,
  Tag,
} from 'lucide-react';
import { ago, date, get, post } from '../api.js';
import { can, useAuth } from '../auth.jsx';
import { Alert, Empty, Face, Field, PageHead, Pill, Skeleton, Spinner, Tile, useForm, useToast } from '../components/ui.jsx';

export const TICKET_ICON = { general: CircleHelp, payment: CreditCard, bug: Bug, report: Flag, unban: Gavel, account: Gamepad2 };
const STATUS_TONE = { open: 'warn', answered: 'ok', waiting: 'info', closed: 'gray' };

export function useTicketMeta() {
  const [meta, setMeta] = useState({ categories: {}, statuses: {} });
  useEffect(() => {
    get('/tickets/meta')
      .then(setMeta)
      .catch(() => {});
  }, []);
  return meta;
}

export function StatusPill({ status, meta }) {
  return (
    <Pill tone={STATUS_TONE[status]} dot>
      {meta.statuses[status] || status}
    </Pill>
  );
}

export function TicketTable({ tickets, meta, staff }) {
  const nav = useNavigate();
  if (!tickets) return <Skeleton rows={5} />;
  if (!tickets.length) {
    return (
      <Empty icon={Inbox} title="Nincs ticket" text={staff ? 'Ebben a nézetben most nincs teendő.' : 'Ha kérdésed vagy problémád van, nyiss egy ticketet, és a csapat hamar válaszol.'}>
        {!staff && (
          <Link className="btn sm" to="/ticketek/uj">
            <Plus /> Új ticket
          </Link>
        )}
      </Empty>
    );
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Tárgy</th>
            {staff && <th>Játékos</th>}
            <th>Kategória</th>
            <th>Állapot</th>
            <th>Frissült</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => {
            const Icon = TICKET_ICON[t.category] || MessageSquare;
            return (
              <tr key={t.id} className="click" onClick={() => nav(`/ticketek/${t.id}`)}>
                <td>
                  <div className="who">
                    <Tile icon={Icon} size="sm" />
                    <div style={{ minWidth: 0 }}>
                      {t.subject}
                      <div className="faint" style={{ fontWeight: 400 }}>
                        #{t.id} · {t.messages} üzenet
                      </div>
                    </div>
                  </div>
                </td>
                {staff && <td>{t.username}</td>}
                <td className="faint">{meta.categories[t.category] || t.category}</td>
                <td>
                  <StatusPill status={t.status} meta={meta} />
                </td>
                <td className="faint nowrap">{ago(t.updatedAt)}</td>
                <td style={{ width: 30 }}>
                  <ChevronRight className="chev" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Tickets() {
  const meta = useTicketMeta();
  const [tickets, setTickets] = useState(null);
  useEffect(() => {
    get('/tickets')
      .then((r) => setTickets(r.tickets))
      .catch(() => setTickets([]));
  }, []);
  return (
    <>
      <PageHead
        icon={LifeBuoy}
        tone="info"
        title="Ticketek"
        sub="Kérdésed, problémád van? Írj nekünk – a csapat itt válaszol, és e-mailben is értesítünk."
        actions={
          <Link className="btn" to="/ticketek/uj">
            <Plus /> Új ticket
          </Link>
        }
      />
      <div className="card">
        <TicketTable tickets={tickets} meta={meta} />
      </div>
    </>
  );
}

export function NewTicket() {
  const meta = useTicketMeta();
  const nav = useNavigate();
  const f = useForm({ category: '', subject: '', message: '' });
  const onSubmit = f.submit(async (v) => {
    if (!v.category) throw Object.assign(new Error('Válassz kategóriát.'), { data: { field: 'category' } });
    const r = await post('/tickets', v);
    nav(`/ticketek/${r.id}`);
  });
  return (
    <div style={{ maxWidth: 820 }}>
      <Link to="/ticketek" className="back">
        <ArrowLeft /> Vissza a ticketekhez
      </Link>
      <PageHead icon={LifeBuoy} tone="info" title="Új ticket" sub="Minél pontosabban írod le, annál gyorsabban tudunk segíteni." />
      <form className="card pad-l stack l" onSubmit={onSubmit}>
        <Alert kind="error">{f.formError}</Alert>
        <div>
          <div className="field-label" style={{ marginBottom: 10 }}>
            Miben segíthetünk?
          </div>
          <div className="cat-pick">
            {Object.entries(meta.categories).map(([k, v]) => {
              const Icon = TICKET_ICON[k] || MessageSquare;
              return (
                <button key={k} type="button" className={`choice${f.values.category === k ? ' on' : ''}`} onClick={() => f.set('category')(k)}>
                  <Tile icon={Icon} size="sm" />
                  <div>
                    <strong>{v}</strong>
                  </div>
                </button>
              );
            })}
          </div>
          {f.fieldError('category') && <span className="field-error mt-s">{f.fieldError('category')}</span>}
        </div>
        <Field label="Tárgy" error={f.fieldError('subject')}>
          <input value={f.values.subject} onChange={f.set('subject')} maxLength={120} placeholder="Röviden, miről van szó?" required />
        </Field>
        <Field label="Üzenet" error={f.fieldError('message')} hint="Írj le mindent, ami segít: mikor történt, mit láttál, képernyőkép linkje stb.">
          <textarea value={f.values.message} onChange={f.set('message')} maxLength={5000} style={{ minHeight: 180 }} required />
        </Field>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <Send />} Ticket elküldése
          </button>
          <Link className="btn ghost" to="/ticketek">
            Mégse
          </Link>
        </div>
      </form>
    </div>
  );
}

export function TicketView() {
  const { id } = useParams();
  const { user } = useAuth();
  const meta = useTicketMeta();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const staff = can(user, 'tickets');

  const load = () =>
    get(`/tickets/${id}`)
      .then(setData)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function send(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await post(`/tickets/${id}/reply`, { message: reply });
      setReply('');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function status(s) {
    try {
      await post(`/tickets/${id}/status`, { status: s });
      await load();
      toast('Állapot frissítve.');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!data) return <Spinner />;
  const t = data.ticket;
  const mine = !staff || data.messages[0]?.username === user.username;
  const Icon = TICKET_ICON[t.category] || MessageSquare;

  return (
    <>
      <Link to={staff && !mine ? '/admin/ticketek' : '/ticketek'} className="back">
        <ArrowLeft /> Vissza a ticketekhez
      </Link>
      <PageHead icon={Icon} title={t.subject} sub={`#${t.id} · ${meta.categories[t.category] || t.category}`} actions={<StatusPill status={t.status} meta={meta} />} />

      <div className="grid g-side">
        <div className="stack l">
          <div className="thread">
            {data.messages.map((m) => (
              <div key={m.id} className={`msg${m.staff ? ' staff' : ''}`}>
                {m.staff ? (
                  <span className="staff-mark">
                    <img src="/logo.png" alt="" />
                  </span>
                ) : (
                  <Face skin={m.skin} size={40} />
                )}
                <div className="bubble">
                  <div className="who">
                    {m.username}
                    {m.staff && (
                      <Pill tone="" icon={CircleCheck}>
                        Lunarya csapat
                      </Pill>
                    )}
                    <span className="faint" style={{ fontWeight: 400, marginLeft: 'auto' }}>
                      {date(m.createdAt)}
                    </span>
                  </div>
                  <div className="body">{m.body}</div>
                </div>
              </div>
            ))}
          </div>

          {t.status === 'closed' && !staff ? (
            <Alert kind="info" title="A ticket le van zárva">
              Ha még segítség kell, <Link to="/ticketek/uj">nyiss újat</Link>, vagy írj ide, és újranyitjuk.
            </Alert>
          ) : null}
          {(t.status !== 'closed' || staff) && (
            <form className="card composer" onSubmit={send}>
              <textarea value={reply} onChange={(e) => setReply(e.target.value)} maxLength={5000} placeholder="Írd ide a válaszod…" required />
              <div className="bar">
                <span className="faint">{reply.length} / 5000</span>
                <button className="btn sm" disabled={busy || reply.trim().length < 2}>
                  {busy ? <Spinner inline /> : <Send />} Válasz küldése
                </button>
              </div>
            </form>
          )}
        </div>

        <aside className="card pad stack">
          <dl className="meta-grid" style={{ margin: 0 }}>
            <div>
              <dt>Állapot</dt>
              <dd>
                <StatusPill status={t.status} meta={meta} />
              </dd>
            </div>
            <div>
              <dt>Kategória</dt>
              <dd>{meta.categories[t.category] || t.category}</dd>
            </div>
            <div>
              <dt>Megnyitva</dt>
              <dd>{date(t.createdAt)}</dd>
            </div>
            <div>
              <dt>Frissült</dt>
              <dd>{ago(t.updatedAt)}</dd>
            </div>
            {staff && (
              <div>
                <dt>Játékos</dt>
                <dd>{t.username}</dd>
              </div>
            )}
            {staff && t.assignedTo && (
              <div>
                <dt>Felelős</dt>
                <dd>{t.assignedTo}</dd>
              </div>
            )}
          </dl>
          <hr style={{ margin: 0 }} />
          {staff ? (
            <div className="stack s">
              <div className="field-label">
                <span className="row tight">
                  <Tag size={14} /> Állapot módosítása
                </span>
              </div>
              {Object.entries(meta.statuses)
                .filter(([k]) => k !== t.status)
                .map(([k, v]) => (
                  <button key={k} className="btn outline sm block" onClick={() => status(k)}>
                    {v}
                  </button>
                ))}
            </div>
          ) : (
            t.status !== 'closed' && (
              <button className="btn outline sm block" onClick={() => status('closed')}>
                <Lock /> Ticket lezárása
              </button>
            )
          )}
        </aside>
      </div>
    </>
  );
}
