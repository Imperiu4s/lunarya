// Adminfelület – csapat és statisztika: teendők, csapat statisztika, havi bevétel, látogatottság, jogosultságok.
import { useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  Bug,
  CalendarDays,
  Eye,
  KeyRound,
  Lightbulb,
  ListTodo,
  Monitor,
  Pencil,
  Plus,
  Search,
  Settings2,
  Smartphone,
  Tablet,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { ago, date, del, get, num, post, put } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Bars, ConfirmButton, dayLabel, duration, MeterRow, useLoad } from '../../components/extra.jsx';
import { Alert, CardHead, Empty, Face, Field, IconInput, Modal, PageHead, Pill, Seg, Skeleton, Spinner, Stat, Tile, useForm, useToast } from '../../components/ui.jsx';

// ── Teendők ──────────────────────────────────────────────────────

const KIND_ICON = { bug: Bug, idea: Lightbulb, task: ListTodo };
const KIND_TONE = { bug: 'err', idea: 'gold', task: 'info' };
const URGENCY = ['Ráér', 'Normál', 'Fontos', 'Sürgős'];
const URGENCY_TONE = ['gray', 'info', 'warn', 'err'];
const COLUMNS = [
  ['open', 'Nyitott'],
  ['progress', 'Folyamatban'],
  ['done', 'Kész'],
];

export function AdminTasks() {
  const { user } = useAuth();
  const toast = useToast();
  const [archive, setArchive] = useState(false);
  const [kind, setKind] = useState('');
  const { data, error, load } = useLoad(`/admin/tasks${archive ? '?archive=1' : ''}`, [archive]);
  const [edit, setEdit] = useState(null);
  const [config, setConfig] = useState(false);
  const tasks = (data?.tasks || []).filter((t) => !kind || t.kind === kind);
  const act = (fn, msg) => async () => {
    try {
      await fn();
      if (msg) toast(msg);
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const card = (t) => {
    const Icon = KIND_ICON[t.kind] || ListTodo;
    return (
      <div key={t.id} className="task-card">
        <div className="row nw" style={{ alignItems: 'flex-start' }}>
          <Tile icon={Icon} size="sm" tone={KIND_TONE[t.kind]} />
          <div className="grow" style={{ minWidth: 0 }}>
            <button type="button" className="linklike title" onClick={() => setEdit(t)}>
              {t.title}
            </button>
            <div className="meta">
              {t.author || '–'} · {ago(t.created_at)}
            </div>
          </div>
        </div>
        <div className="row tight">
          <Pill tone={URGENCY_TONE[t.urgency]}>{URGENCY[t.urgency]}</Pill>
          {t.server && <Pill tone="gray">{t.server}</Pill>}
          {t.category && <Pill tone="gray">{t.category}</Pill>}
        </div>
        <div className="row nw">
          <select value={t.assignee_id || ''} onChange={(e) => act(() => put(`/admin/tasks/${t.id}`, { assigneeId: Number(e.target.value) || null }))()} aria-label="Felelős">
            <option value="">Nincs felelős</option>
            {data.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.username}
              </option>
            ))}
          </select>
          <select value={t.status} onChange={(e) => act(() => put(`/admin/tasks/${t.id}`, { status: e.target.value }))()} aria-label="Állapot" style={{ maxWidth: 140 }}>
            {COLUMNS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
      </div>
    );
  };
  return (
    <>
      <PageHead
        icon={ListTodo}
        title="Teendők"
        sub="Hibák, ötletek és feladatok a csapatnak. A kész bejegyzés 12 óra után az archívumba kerül."
        actions={
          <>
            {user.role === 'admin' && (
              <button className="btn outline" onClick={() => setConfig(true)}>
                <Settings2 /> Beállítások
              </button>
            )}
            <button className="btn" onClick={() => setEdit({})}>
              <Plus /> Új bejegyzés
            </button>
          </>
        }
      />
      <div className="toolbar">
        <Seg
          value={kind}
          onChange={setKind}
          items={[
            { value: '', label: 'Mind' },
            { value: 'bug', label: 'Hibák', icon: Bug },
            { value: 'idea', label: 'Ötletek', icon: Lightbulb },
            { value: 'task', label: 'Feladatok', icon: ListTodo },
          ]}
        />
        <button className={`btn ${archive ? '' : 'outline'} sm`} onClick={() => setArchive((a) => !a)}>
          <Archive /> Archívum
        </button>
      </div>
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={6} />
      ) : archive ? (
        <div className="card">
          {!tasks.length ? (
            <Empty icon={Archive} title="Üres az archívum" />
          ) : (
            <div className="list">
              {tasks.map((t) => (
                <div key={t.id} className="list-item">
                  <Tile icon={KIND_ICON[t.kind]} size="sm" tone={KIND_TONE[t.kind]} />
                  <div className="grow">
                    <div className="title">{t.title}</div>
                    <div className="meta">
                      {t.author} · lezárva {date(t.closed_at)} {t.assignee ? `· ${t.assignee}` : ''}
                    </div>
                  </div>
                  <button className="btn ghost sm" onClick={act(() => put(`/admin/tasks/${t.id}`, { status: 'open' }), 'Újranyitva.')}>
                    Újranyitás
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="kanban">
          {COLUMNS.map(([status, label]) => {
            const list = tasks.filter((t) => t.status === status);
            return (
              <div key={status} className="kanban-col card">
                <div className="kanban-head">
                  <strong>{label}</strong>
                  <Pill tone="gray">{list.length}</Pill>
                </div>
                <div className="stack s">{list.length ? list.map(card) : <div className="faint kanban-empty">Nincs itt semmi.</div>}</div>
              </div>
            );
          })}
        </div>
      )}
      {edit && data && (
        <TaskModal
          task={edit}
          cfg={data.config}
          kinds={data.kinds}
          canDelete={edit.id && (edit.author_id === user.id || user.role === 'admin')}
          onClose={() => setEdit(null)}
          onDone={(msg) => {
            setEdit(null);
            toast(msg);
            load();
          }}
        />
      )}
      {config && data && (
        <TaskConfigModal
          cfg={data.config}
          onClose={() => setConfig(false)}
          onDone={() => {
            setConfig(false);
            toast('Beállítások mentve.');
            load();
          }}
        />
      )}
    </>
  );
}

function TaskModal({ task, cfg, kinds, canDelete, onClose, onDone }) {
  const f = useForm({
    kind: task.kind || 'bug',
    title: task.title || '',
    body: task.body || '',
    urgency: task.urgency ?? 1,
    server: task.server || '',
    category: task.category || '',
  });
  return (
    <Modal title={task.id ? 'Bejegyzés' : 'Új bejegyzés'} icon={ListTodo} onClose={onClose} wide>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          const body = { ...v, urgency: Number(v.urgency) };
          if (task.id) await put(`/admin/tasks/${task.id}`, body);
          else await post('/admin/tasks', body);
          onDone(task.id ? 'Mentve.' : 'Bejegyzés létrehozva.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g4">
          <Field label="Típus">
            <select value={f.values.kind} onChange={f.set('kind')}>
              {Object.entries(kinds).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Sürgősség">
            <select value={f.values.urgency} onChange={f.set('urgency')}>
              {URGENCY.map((l, i) => (
                <option key={i} value={i}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Szerver">
            <select value={f.values.server} onChange={f.set('server')}>
              <option value="">–</option>
              {cfg.servers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Kategória">
            <select value={f.values.category} onChange={f.set('category')}>
              <option value="">–</option>
              {cfg.categories.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Cím" error={f.fieldError('title')}>
          <input value={f.values.title} onChange={f.set('title')} maxLength={120} required />
        </Field>
        <Field label="Leírás">
          <textarea value={f.values.body} onChange={f.set('body')} rows={6} maxLength={5000} placeholder="Mi a gond, hogyan lehet előidézni, mi lenne a jó?" />
        </Field>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy ? <Spinner inline /> : <Pencil />} Mentés
          </button>
          {canDelete && (
            <ConfirmButton className="btn danger" onConfirm={() => del(`/admin/tasks/${task.id}`).then(() => onDone('Bejegyzés törölve.'))}>
              <Trash2 /> Törlés
            </ConfirmButton>
          )}
        </div>
      </form>
    </Modal>
  );
}

function TaskConfigModal({ cfg, onClose, onDone }) {
  const f = useForm({ servers: cfg.servers.join('\n'), categories: cfg.categories.join('\n') });
  const lines = (v) => v.split('\n').map((x) => x.trim()).filter(Boolean);
  return (
    <Modal title="Teendők beállításai" icon={Settings2} onClose={onClose}>
      <form className="stack" onSubmit={f.submit(async (v) => put('/admin/tasks-config', { servers: lines(v.servers), categories: lines(v.categories) }).then(onDone))}>
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g2">
          <Field label="Szerverek (soronként egy)">
            <textarea rows={6} value={f.values.servers} onChange={f.set('servers')} />
          </Field>
          <Field label="Kategóriák (soronként egy)">
            <textarea rows={6} value={f.values.categories} onChange={f.set('categories')} />
          </Field>
        </div>
        <div>
          <button className="btn" disabled={f.busy}>
            Mentés
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Csapat statisztika ───────────────────────────────────────────

export function AdminStaffStats() {
  const toast = useToast();
  const [month, setMonth] = useState('');
  const { data, error, load } = useLoad(`/admin/staff-stats${month ? `?month=${month}` : ''}`, [month]);
  const [cfg, setCfg] = useState(false);
  return (
    <>
      <PageHead
        icon={Trophy}
        tone="gold"
        title="Csapat statisztika"
        sub="A csapattagok havi teljesítménye: lezárt ticketek, válaszok, kitiltások, elvégzett teendők és játékidő."
        actions={
          <button className="btn outline" onClick={() => setCfg(true)}>
            <Settings2 /> Pontozás
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={6} />
      ) : (
        <>
          <div className="toolbar">
            <select value={data.month} onChange={(e) => setMonth(e.target.value)} style={{ maxWidth: 200 }} aria-label="Hónap">
              {data.months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <span className="faint">
              Pontok: {data.points.perClosedTicket || '–'} lezárt ticket = 1 pont · {data.points.perReply || '–'} válasz = 1 pont · {data.points.perBan || '–'} kitiltás = 1 pont
            </span>
          </div>
          <div className="card">
            {!data.rows.length ? (
              <Empty icon={Users} title="Nincs csapattag" />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Csapattag</th>
                      <th className="num">Pont</th>
                      <th className="num">Lezárt ticket</th>
                      <th className="num">Válasz</th>
                      <th className="num">Kitiltás</th>
                      <th className="num">Kész teendő</th>
                      <th className="num">Játékidő</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={r.id}>
                        <td className="faint">{i + 1}.</td>
                        <td>
                          <div className="who">
                            <Face skin={r.skin} size={28} />
                            {r.username}
                            {r.role !== 'user' && <Pill tone="gray">{r.role === 'admin' ? 'Admin' : 'Support'}</Pill>}
                          </div>
                        </td>
                        <td className="num">
                          <strong>{num(r.points)}</strong>
                        </td>
                        <td className="num">{num(r.closedTickets)}</td>
                        <td className="num">{num(r.replies)}</td>
                        <td className="num">{num(r.bans)}</td>
                        <td className="num">{num(r.tasksDone)}</td>
                        <td className="num faint">{duration(r.playtime, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {cfg && data && (
        <PointsModal
          points={data.points}
          onClose={() => setCfg(false)}
          onDone={() => {
            setCfg(false);
            toast('Pontozás mentve.');
            load();
          }}
        />
      )}
    </>
  );
}

function PointsModal({ points, onClose, onDone }) {
  const f = useForm({ ...points });
  return (
    <Modal title="Pontozás" sub="Hány műveletért jár 1 pont (0 = nem számít)." icon={Settings2} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) =>
          put('/admin/staff-stats/points', { perClosedTicket: Number(v.perClosedTicket), perReply: Number(v.perReply), perBan: Number(v.perBan) }).then(onDone),
        )}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g3">
          <Field label="Lezárt ticket">
            <input type="number" min="0" value={f.values.perClosedTicket} onChange={f.set('perClosedTicket')} />
          </Field>
          <Field label="Ticketválasz">
            <input type="number" min="0" value={f.values.perReply} onChange={f.set('perReply')} />
          </Field>
          <Field label="Kitiltás">
            <input type="number" min="0" value={f.values.perBan} onChange={f.set('perBan')} />
          </Field>
        </div>
        <div>
          <button className="btn" disabled={f.busy}>
            Mentés
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Havi bevétel ─────────────────────────────────────────────────

const money = (totals) =>
  Object.entries(totals || {})
    .map(([cur, v]) => {
      try {
        return new Intl.NumberFormat('hu-HU', { style: 'currency', currency: cur, maximumFractionDigits: cur === 'HUF' ? 0 : 2 }).format(v);
      } catch {
        return `${num(v)} ${cur}`;
      }
    })
    .join(' + ') || '0';

export function AdminRevenue() {
  const { data, error } = useLoad('/admin/revenue');
  const [month, setMonth] = useState(null);
  const current = month || data?.months[0]?.month;
  const detail = useLoad(current ? `/admin/revenue/${current}` : null, [current]);
  const main = data ? Object.keys(data.months.reduce((a, m) => ({ ...a, ...m.totals }), {}))[0] || 'HUF' : 'HUF';
  return (
    <>
      <PageHead icon={TrendingUp} tone="ok" title="Havi bevétel" sub="A Tebexen érkezett, jóváírt kreditvásárlások havonta. A visszatérített fizetések nem számítanak bele." />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={6} />
      ) : (
        <div className="stack l">
          {!data.tebex && <Alert kind="warn">A Tebex nincs beállítva, ezért még nem érkezhet fizetés.</Alert>}
          <div className="card">
            <CardHead icon={TrendingUp} title="Az elmúlt 12 hónap" sub={`Pénznem: ${main}. Kattints egy hónapra a részletekért.`} />
            <div className="card-body">
              <div className="bars clickable" style={{ height: 160 }}>
                {[...data.months].reverse().map((m) => (
                  <button key={m.month} type="button" className={`bar-col${m.month === current ? ' on' : ''}`} title={`${m.month}: ${money(m.totals)} · ${m.count} fizetés`} onClick={() => setMonth(m.month)}>
                    <div className="bar-track">
                      <div
                        className="bar ok"
                        style={{ height: `${Math.max(m.totals[main] ? 4 : 0, ((m.totals[main] || 0) / Math.max(1, ...data.months.map((x) => x.totals[main] || 0))) * 100)}%` }}
                      />
                    </div>
                    <span className="bar-label">{m.month.slice(5)}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
          {!detail.data ? (
            <Skeleton rows={4} />
          ) : (
            <>
              <div className="grid g3">
                <Stat icon={Wallet} tone="ok" label={`Bevétel (${detail.data.month})`} value={<span style={{ fontSize: '1.2rem' }}>{money(detail.data.totals)}</span>} />
                <Stat icon={CalendarDays} tone="info" label="Fizetések" value={num(detail.data.count)} />
                <Stat icon={TrendingUp} tone="gold" label="Eladott kredit" value={num(detail.data.credits)} />
              </div>
              <div className="card">
                <CardHead icon={CalendarDays} title="Napi bontás" />
                <div className="card-body">
                  <Bars
                    items={detail.data.daily.map((d) => ({ label: d.day.slice(8), value: d.amount, title: `${d.day}: ${num(d.amount)} ${main}` }))}
                    labelEvery={3}
                    tone="ok"
                    height={130}
                  />
                </div>
              </div>
              <div className="grid g2" style={{ alignItems: 'start' }}>
                <div className="card">
                  <CardHead icon={Users} title="Legtöbbet vásárlók" />
                  {!detail.data.topBuyers.length ? (
                    <Empty icon={Users} title="Ebben a hónapban nem volt vásárlás" />
                  ) : (
                    <div className="card-body stack s">
                      {detail.data.topBuyers.map((b) => (
                        <MeterRow key={b.username} label={b.username || '–'} value={b.credits} max={detail.data.topBuyers[0].credits} right={`${money(b.totals)} · ${b.count}×`} />
                      ))}
                    </div>
                  )}
                </div>
                <div className="card">
                  <CardHead icon={Wallet} title="Legnépszerűbb csomagok" />
                  {!detail.data.topPackages.length ? (
                    <Empty icon={Wallet} title="Nincs adat" />
                  ) : (
                    <div className="card-body stack s">
                      {detail.data.topPackages.map((p) => (
                        <MeterRow key={p.name} label={p.name} value={p.count} max={detail.data.topPackages[0].count} right={`${p.count}× · ${money(p.totals)}`} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}

// ── Látogatottság ────────────────────────────────────────────────

const DEVICE = { desktop: ['Számítógép', Monitor], mobile: ['Telefon', Smartphone], tablet: ['Tablet', Tablet] };

export function AdminAnalytics() {
  const [days, setDays] = useState(30);
  const { data, error } = useLoad(`/admin/analytics?days=${days}`, [days]);
  const long = days > 30;
  const series = useMemo(() => {
    if (!data) return [];
    if (!long) return data.days;
    // hosszabb időszaknál heti összesítés, hogy olvasható maradjon
    const out = [];
    for (let i = 0; i < data.days.length; i += 7) {
      const chunk = data.days.slice(i, i + 7);
      out.push({ day: chunk[0].day, views: chunk.reduce((s, d) => s + d.views, 0), visitors: chunk.reduce((s, d) => s + d.visitors, 0) });
    }
    return out;
  }, [data, long]);
  return (
    <>
      <PageHead icon={Activity} tone="info" title="Látogatottság" sub="A Központ oldalainak megtekintései, sütik nélkül, névtelenül mérve." />
      <div className="toolbar">
        <Seg
          value={days}
          onChange={setDays}
          items={[
            { value: 7, label: '7 nap' },
            { value: 30, label: '30 nap' },
            { value: 90, label: '90 nap' },
            { value: 365, label: '1 év' },
          ]}
        />
      </div>
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={6} />
      ) : (
        <div className="stack l">
          <div className="grid g3">
            <Stat icon={Eye} tone="info" label="Megtekintés" value={num(data.totalViews)} />
            <Stat icon={Users} tone="ok" label="Egyedi látogató (napi összesen)" value={num(data.totalVisitors)} />
            <Stat icon={Activity} label="Napi átlag" value={num(Math.round(data.totalViews / Math.max(1, data.days.length)))} />
          </div>
          <div className="card">
            <CardHead icon={Eye} title="Megtekintések" sub={long ? 'Heti bontásban' : 'Napi bontásban'} />
            <div className="card-body">
              <Bars
                items={series.map((d) => ({ label: dayLabel(d.day, true), value: d.views, title: `${dayLabel(d.day, true)}: ${num(d.views)} megtekintés, ${num(d.visitors)} látogató` }))}
                labelEvery={Math.ceil(series.length / 10)}
                tone="info"
              />
            </div>
          </div>
          <div className="grid g3" style={{ alignItems: 'start' }}>
            <div className="card">
              <CardHead title="Legnézettebb oldalak" />
              <div className="card-body stack s">
                {!data.pages.length ? <span className="faint">Nincs adat.</span> : data.pages.map((p) => <MeterRow key={p.key} label={p.key} value={p.views} max={data.pages[0].views} right={num(p.views)} />)}
              </div>
            </div>
            <div className="card">
              <CardHead title="Eszközök" />
              <div className="card-body stack s">
                {!data.devices.length ? (
                  <span className="faint">Nincs adat.</span>
                ) : (
                  data.devices.map((d) => {
                    const [label, Icon] = DEVICE[d.key] || [d.key, Monitor];
                    return (
                      <MeterRow
                        key={d.key}
                        label={
                          <span className="row tight">
                            <Icon size={15} /> {label}
                          </span>
                        }
                        value={d.views}
                        max={data.devices[0].views}
                        right={num(d.views)}
                      />
                    );
                  })
                )}
              </div>
            </div>
            <div className="card">
              <CardHead title="Honnan érkeztek" />
              <div className="card-body stack s">
                {!data.referrers.length ? (
                  <span className="faint">Még senki nem érkezett külső oldalról.</span>
                ) : (
                  data.referrers.map((r) => <MeterRow key={r.key} label={r.key} value={r.views} max={data.referrers[0].views} right={num(r.views)} />)
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Jogosultságok ────────────────────────────────────────────────

export function AdminPerms() {
  const toast = useToast();
  const { data, error, load } = useLoad('/admin/perms');
  const [role, setRole] = useState(null);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState(null);
  const support = role ?? data?.rolePerms.support ?? [];
  const labels = data?.labels || {};
  async function find(e) {
    e.preventDefault();
    try {
      const r = await get(`/admin/perms/user?name=${encodeURIComponent(name.trim())}`);
      setEdit({ ...r.user, draft: r.user.own });
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  return (
    <>
      <PageHead icon={KeyRound} title="Jogosultságok" sub="Ki melyik adminoldalt éri el. Az admin mindent; a support a lenti alapjogokat; bárki kaphat egyedi jogokat is." />
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={6} />
      ) : (
        <div className="stack l">
          <div className="card">
            <CardHead icon={Users} title="Support alapjogai" sub="Minden support szerepű csapattag megkapja ezeket." />
            <div className="card-body stack">
              <div className="perm-grid">
                {Object.entries(labels).map(([k, l]) => (
                  <label key={k} className="check">
                    <input type="checkbox" checked={support.includes(k)} onChange={(e) => setRole(e.target.checked ? [...support, k] : support.filter((x) => x !== k))} />
                    <span>{l}</span>
                  </label>
                ))}
              </div>
              <div>
                <button
                  className="btn"
                  disabled={!role}
                  onClick={async () => {
                    try {
                      await put('/admin/perms/role', { support });
                      setRole(null);
                      toast('A support alapjogai mentve.');
                      load();
                    } catch (e) {
                      toast(e.message, 'error');
                    }
                  }}
                >
                  Mentés
                </button>
              </div>
            </div>
          </div>
          <div className="card">
            <CardHead icon={KeyRound} title="Csapattagok és egyedi jogok">
              <form className="row nw" onSubmit={find}>
                <IconInput icon={Search} placeholder="Játékosnév" value={name} onChange={(e) => setName(e.target.value)} required />
                <button className="btn sm">Jogok kiosztása</button>
              </form>
            </CardHead>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Név</th>
                    <th>Szerep</th>
                    <th>Egyedi jogok</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 600 }}>{u.username}</td>
                      <td>{u.role === 'admin' ? <Pill tone="gold">Admin</Pill> : u.role === 'support' ? <Pill tone="info">Support</Pill> : <span className="faint">Játékos</span>}</td>
                      <td className="faint">{u.role === 'admin' ? 'Minden' : u.own.map((k) => labels[k] || k).join(', ') || '–'}</td>
                      <td>
                        {u.role !== 'admin' && (
                          <button className="btn ghost sm" onClick={() => setEdit({ ...u, draft: u.own })}>
                            <Pencil /> Szerkesztés
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {edit && (
        <Modal title={`${edit.username} jogai`} sub={edit.role === 'support' ? 'A support alapjogai mellé.' : 'Játékos – csak ezeket éri el.'} icon={KeyRound} onClose={() => setEdit(null)}>
          <div className="stack">
            <div className="perm-grid">
              {Object.entries(labels).map(([k, l]) => {
                const inherited = edit.role === 'support' && support.includes(k);
                return (
                  <label key={k} className="check">
                    <input
                      type="checkbox"
                      disabled={inherited}
                      checked={inherited || edit.draft.includes(k)}
                      onChange={(e) => setEdit((x) => ({ ...x, draft: e.target.checked ? [...x.draft, k] : x.draft.filter((i) => i !== k) }))}
                    />
                    <span>
                      {l}
                      {inherited ? <span className="faint"> (alapjog)</span> : null}
                    </span>
                  </label>
                );
              })}
            </div>
            <div>
              <button
                className="btn"
                onClick={async () => {
                  try {
                    await put(`/admin/users/${edit.id}/perms`, { perms: edit.draft });
                    toast('Jogok mentve.');
                    setEdit(null);
                    load();
                  } catch (e) {
                    toast(e.message, 'error');
                  }
                }}
              >
                Mentés
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
