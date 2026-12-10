// Adminfelület – tartalom: jelvények, alap skinek és beküldések, tiltott nevek, rangok előnyei, tagfelvételek.
import { useState } from 'react';
import {
  Award,
  Check,
  ChevronLeft,
  Crown,
  Eye,
  EyeOff,
  Gift,
  ImagePlus,
  Library,
  Mail,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { date, del, fileToDataUrl, get, num, post, put } from '../../api.js';
import { CapeFront } from '../../components/Skin.jsx';
import { Badge, BADGE_ICON, ConfirmButton, fromLocalInput, toLocalInput, useLoad } from '../../components/extra.jsx';
import { Alert, CardHead, Empty, Face, Field, IconInput, Modal, PageHead, Pill, Seg, Skeleton, Spinner, Switch, Tile, useForm, useToast } from '../../components/ui.jsx';

function useAct(load) {
  const toast = useToast();
  return (fn, msg) => async () => {
    try {
      await fn();
      if (msg) toast(msg);
      load?.();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
}

// ── Jelvények ────────────────────────────────────────────────────

export function AdminBadges() {
  const { data, error, load } = useLoad('/admin/badges');
  const [edit, setEdit] = useState(null);
  const [give, setGive] = useState(null);
  const toast = useToast();
  const act = useAct(load);
  return (
    <>
      <PageHead
        icon={Award}
        tone="gold"
        title="Jelvények"
        sub="Profilon megjelenő jelvények: eseményekre, eredményekre, csapattagoknak. Kiosztani itt, a játékos adatlapján, kuponnal vagy a casinóból lehet."
        actions={
          <button className="btn" onClick={() => setEdit({ name: '', color: '#f7c873', icon: 'award', description: '' })}>
            <Plus /> Új jelvény
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !data.badges.length ? (
          <Empty icon={Award} title="Még nincs jelvény" />
        ) : (
          <div className="list">
            {data.badges.map((b) => (
              <div key={b.id} className="list-item">
                <Badge badge={b} />
                <div className="grow faint">{b.description}</div>
                <span className="faint nowrap">{num(b.holders)} játékosnál</span>
                <button className="btn outline sm" onClick={() => setGive(b)}>
                  <Gift /> Kiosztás
                </button>
                <button className="btn ghost icon sm" title="Szerkesztés" onClick={() => setEdit(b)}>
                  <Pencil />
                </button>
                <ConfirmButton className="btn ghost icon sm" confirmText="Törlöd?" onConfirm={act(() => del(`/admin/badges/${b.id}`), 'Jelvény törölve.')}>
                  <Trash2 />
                </ConfirmButton>
              </div>
            ))}
          </div>
        )}
      </div>
      {edit && data && (
        <BadgeModal
          badge={edit}
          icons={data.icons}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null);
            toast('Jelvény mentve.');
            load();
          }}
        />
      )}
      {give && <GiveBadgeModal badge={give} onClose={() => setGive(null)} onDone={load} />}
    </>
  );
}

function BadgeModal({ badge, icons, onClose, onDone }) {
  const f = useForm({ name: badge.name, color: badge.color, icon: badge.icon, description: badge.description || '' });
  return (
    <Modal title={badge.id ? 'Jelvény szerkesztése' : 'Új jelvény'} icon={Award} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          if (badge.id) await put(`/admin/badges/${badge.id}`, v);
          else await post('/admin/badges', v);
          onDone();
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="summary" style={{ justifyContent: 'center' }}>
          <Badge badge={{ ...f.values, name: f.values.name || 'Előnézet' }} />
        </div>
        <div className="grid g-21">
          <Field label="Név" error={f.fieldError('name')}>
            <input value={f.values.name} onChange={f.set('name')} maxLength={30} required />
          </Field>
          <Field label="Szín" error={f.fieldError('color')}>
            <input type="color" value={f.values.color} onChange={f.set('color')} style={{ height: 42, padding: 4 }} />
          </Field>
        </div>
        <Field label="Leírás (a profilon, rámutatva látszik)">
          <input value={f.values.description} onChange={f.set('description')} maxLength={160} />
        </Field>
        <div>
          <div className="field-label" style={{ marginBottom: 8 }}>
            Ikon
          </div>
          <div className="icon-grid">
            {icons.map((k) => {
              const Icon = BADGE_ICON[k] || Award;
              return (
                <button key={k} type="button" className={`icon-pick${f.values.icon === k ? ' on' : ''}`} onClick={() => f.setValues((x) => ({ ...x, icon: k }))} title={k}>
                  <Icon />
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Mentés
          </button>
        </div>
      </form>
    </Modal>
  );
}

function GiveBadgeModal({ badge, onClose, onDone }) {
  const toast = useToast();
  const f = useForm({ name: '' });
  const send = (on) =>
    f.submit(async (v) => {
      const r = await get(`/admin/user-by-name?name=${encodeURIComponent(v.name.trim())}`);
      await post(`/admin/users/${r.user.id}/badges`, { badgeId: badge.id, on });
      toast(on ? `${r.user.username} megkapta: ${badge.name}` : `${badge.name} elvéve tőle: ${r.user.username}`);
      f.setValues({ name: '' });
      onDone();
    });
  return (
    <Modal title="Jelvény kiosztása" icon={Gift} onClose={onClose}>
      <form className="stack" onSubmit={send(true)}>
        <div className="summary">
          <Badge badge={badge} />
        </div>
        <Alert kind="error">{f.formError}</Alert>
        <Field label="Játékosnév">
          <IconInput icon={Search} value={f.values.name} onChange={f.set('name')} required autoFocus maxLength={16} />
        </Field>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            <Gift /> Kiosztás
          </button>
          <button type="button" className="btn outline" disabled={f.busy || !f.values.name} onClick={send(false)}>
            Elvétel
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Alap skinek és köpenyek ──────────────────────────────────────

export function AdminSkins() {
  const { data, error, load } = useLoad('/admin/skins');
  const [tab, setTab] = useState('pending');
  const [add, setAdd] = useState(false);
  const [reject, setReject] = useState(null);
  const act = useAct(load);
  return (
    <>
      <PageHead
        icon={Library}
        title="Alap skinek"
        sub="Ingyen választható skinek és köpenyek a játékosoknak, és a játékosok által beküldött skinek elbírálása (3 nap után lejárnak)."
        actions={
          <button className="btn" onClick={() => setAdd(true)}>
            <ImagePlus /> Hozzáadás
          </button>
        }
      />
      <div className="mb">
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'pending', label: 'Beküldések', count: data?.pending.length },
            { value: 'skin', label: 'Skinek', count: data?.library.filter((i) => i.kind === 'skin').length },
            { value: 'cape', label: 'Köpenyek', count: data?.library.filter((i) => i.kind === 'cape').length },
            { value: 'history', label: 'Elbírált' },
          ]}
        />
      </div>
      <Alert kind="error">{error}</Alert>
      {!data ? (
        <Skeleton rows={5} />
      ) : tab === 'pending' ? (
        <div className="card">
          {!data.pending.length ? (
            <Empty icon={Check} title="Nincs elbírálásra váró skin" />
          ) : (
            <div className="list">
              {data.pending.map((s) => (
                <div key={s.id} className="list-item">
                  <Face skin={s.url} size={48} />
                  <div className="grow">
                    <div className="title">{s.name}</div>
                    <div className="meta">
                      {s.username} · {date(s.createdAt)} · {s.model === 'slim' ? 'vékony kar' : 'klasszikus'}
                    </div>
                  </div>
                  <a className="btn ghost sm" href={s.url} target="_blank" rel="noreferrer">
                    <Eye /> Kép
                  </a>
                  <button className="btn sm" onClick={act(() => post(`/admin/skins/submissions/${s.id}/accept`), 'Elfogadva, bekerült az alap skinek közé.')}>
                    <Check /> Elfogad
                  </button>
                  <button className="btn ghost sm" onClick={() => setReject(s)}>
                    <X /> Elutasít
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : tab === 'history' ? (
        <div className="card">
          <CardHead title="Elbírált beküldések" sub="Az utolsó 30.">
            {data.reviewed.length > 0 && (
              <ConfirmButton className="btn ghost sm" onConfirm={act(() => del('/admin/skins/submissions/history'), 'Előzmények törölve.')}>
                <Trash2 /> Előzmények törlése
              </ConfirmButton>
            )}
          </CardHead>
          {!data.reviewed.length ? (
            <Empty icon={Library} title="Még nincs elbírált beküldés" />
          ) : (
            <div className="list">
              {data.reviewed.map((s) => (
                <div key={s.id} className="list-item">
                  <Face skin={s.url} size={32} />
                  <div className="grow">
                    <div className="title">{s.name}</div>
                    <div className="meta">
                      {s.username} · {s.reviewer ? `${s.reviewer}, ` : ''}
                      {date(s.reviewedAt)}
                      {s.reason ? ` · ${s.reason}` : ''}
                    </div>
                  </div>
                  <Pill tone={s.status === 'accepted' ? 'ok' : s.status === 'rejected' ? 'err' : 'gray'} dot>
                    {s.status === 'accepted' ? 'Elfogadva' : s.status === 'rejected' ? 'Elutasítva' : 'Lejárt'}
                  </Pill>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {!data.library.filter((i) => i.kind === tab).length ? (
            <Empty icon={Library} title="Itt még nincs semmi" text="A Hozzáadás gombbal tölthetsz fel." />
          ) : (
            <div className="list">
              {data.library
                .filter((i) => i.kind === tab)
                .map((i) => (
                  <div key={i.id} className="list-item">
                    {i.kind === 'cape' ? <CapeFront src={i.url} scale={3} /> : <Face skin={i.url} size={40} />}
                    <div className="grow">
                      <div className="title">{i.name}</div>
                      <div className="meta">
                        {i.author ? `Beküldte: ${i.author} · ` : ''}
                        {date(i.createdAt, false)}
                      </div>
                    </div>
                    {i.hidden && <Pill tone="gray">Rejtett</Pill>}
                    <button
                      className="btn ghost icon sm"
                      title={i.hidden ? 'Megjelenítés' : 'Elrejtés'}
                      onClick={act(() => put(`/admin/skins/${i.id}`, { name: i.name, model: i.model, hidden: !i.hidden }), i.hidden ? 'Újra látható.' : 'Elrejtve.')}
                    >
                      {i.hidden ? <Eye /> : <EyeOff />}
                    </button>
                    <ConfirmButton className="btn ghost icon sm" confirmText="Törlöd?" onConfirm={act(() => del(`/admin/skins/${i.id}`), 'Törölve.')}>
                      <Trash2 />
                    </ConfirmButton>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
      {add && (
        <AddSkinModal
          onClose={() => setAdd(false)}
          onDone={() => {
            setAdd(false);
            load();
          }}
        />
      )}
      {reject && (
        <RejectModal
          sub={reject}
          onClose={() => setReject(null)}
          onDone={() => {
            setReject(null);
            load();
          }}
        />
      )}
    </>
  );
}

function AddSkinModal({ onClose, onDone }) {
  const toast = useToast();
  const f = useForm({ kind: 'skin', name: '', model: 'classic', image: null });
  return (
    <Modal title="Alap skin vagy köpeny hozzáadása" icon={ImagePlus} onClose={onClose}>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          if (!v.image) throw new Error('Válassz ki egy PNG-képet.');
          await post('/admin/skins', v);
          toast('Hozzáadva.');
          onDone();
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <Seg
          value={f.values.kind}
          onChange={(k) => f.setValues((x) => ({ ...x, kind: k, image: null }))}
          items={[
            { value: 'skin', label: 'Skin (64×64)' },
            { value: 'cape', label: 'Köpeny (64×32 vagy HD)' },
          ]}
        />
        <Field label="Név" error={f.fieldError('name')}>
          <input value={f.values.name} onChange={f.set('name')} maxLength={40} required />
        </Field>
        {f.values.kind === 'skin' && (
          <Field label="Kartípus">
            <select value={f.values.model} onChange={f.set('model')}>
              <option value="classic">Klasszikus</option>
              <option value="slim">Vékony</option>
            </select>
          </Field>
        )}
        <Field label="Kép (PNG)">
          <input type="file" accept="image/png" onChange={async (e) => e.target.files?.[0] && f.setValues({ ...f.values, image: await fileToDataUrl(e.target.files[0]) })} />
        </Field>
        {f.values.image && <div className="summary">{f.values.kind === 'cape' ? <CapeFront src={f.values.image} scale={4} /> : <Face skin={f.values.image} size={56} />}</div>}
        <div>
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Hozzáadás
          </button>
        </div>
      </form>
    </Modal>
  );
}

function RejectModal({ sub, onClose, onDone }) {
  const f = useForm({ reason: '' });
  return (
    <Modal title="Beküldés elutasítása" icon={X} onClose={onClose}>
      <form className="stack" onSubmit={f.submit(async (v) => post(`/admin/skins/submissions/${sub.id}/reject`, v).then(onDone))}>
        <div className="summary">
          <Face skin={sub.url} size={40} />
          <div>
            <strong>{sub.name}</strong>
            <div className="faint">{sub.username}</div>
          </div>
        </div>
        <Alert kind="error">{f.formError}</Alert>
        <Field label="Indok (a játékos látja)">
          <input value={f.values.reason} onChange={f.set('reason')} maxLength={200} placeholder="Pl. másolt skin, nem megfelelő tartalom" />
        </Field>
        <div>
          <button className="btn danger" disabled={f.busy}>
            Elutasítás
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ── Tiltott nevek ────────────────────────────────────────────────

export function AdminNames() {
  const { data, error, load } = useLoad('/admin/names');
  const [tab, setTab] = useState('rules');
  const scan = useLoad(tab === 'scan' ? '/admin/names/scan' : null, [tab]);
  const act = useAct(load);
  const f = useForm({ pattern: '', match: 'contains', kind: 'block', note: '' });
  const [check, setCheck] = useState('');
  const [verdict, setVerdict] = useState(null);
  return (
    <>
      <PageHead
        icon={UserX}
        title="Tiltott nevek"
        sub="A beépített szűrő mellé saját szabályok: tiltott szavak és kivételek. Új regisztrációnál és névváltásnál érvényes."
      />
      <div className="mb">
        <Seg
          value={tab}
          onChange={setTab}
          items={[
            { value: 'rules', label: 'Szabályok', icon: ShieldAlert },
            { value: 'scan', label: 'Meglévő fiókok átvizsgálása', icon: Search },
          ]}
        />
      </div>
      <Alert kind="error">{error}</Alert>
      {tab === 'rules' ? (
        <div className="grid g-side" style={{ alignItems: 'start' }}>
          <div className="card">
            {!data ? (
              <Skeleton rows={4} />
            ) : !data.rules.length ? (
              <Empty icon={ShieldAlert} title="Nincs saját szabály" text="A beépített szűrő (káromkodások, sértő szavak, csapatnevek) így is működik." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Minta</th>
                      <th>Egyezés</th>
                      <th>Típus</th>
                      <th>Megjegyzés</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {data.rules.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <code>{r.pattern}</code>
                        </td>
                        <td className="faint">{r.match_type === 'exact' ? 'Pontos név' : 'Tartalmazza'}</td>
                        <td>{r.kind === 'allow' ? <Pill tone="ok">Kivétel</Pill> : <Pill tone="err">Tiltás</Pill>}</td>
                        <td className="faint">
                          {r.note || '–'} {r.author ? `· ${r.author}` : ''}
                        </td>
                        <td>
                          <button className="btn ghost icon sm" title="Törlés" onClick={act(() => del(`/admin/names/${r.id}`), 'Szabály törölve.')}>
                            <Trash2 />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="stack">
            <form
              className="card pad stack s"
              onSubmit={f.submit(async (v) => {
                await post('/admin/names', v);
                f.setValues({ pattern: '', match: 'contains', kind: 'block', note: '' });
                load();
              })}
            >
              <strong>Új szabály</strong>
              <Alert kind="error">{f.error?.message}</Alert>
              <input value={f.values.pattern} onChange={f.set('pattern')} placeholder="Név vagy névrészlet" maxLength={32} required />
              <div className="row nw">
                <select value={f.values.match} onChange={f.set('match')}>
                  <option value="contains">Tartalmazza</option>
                  <option value="exact">Pontos név</option>
                </select>
                <select value={f.values.kind} onChange={f.set('kind')}>
                  <option value="block">Tiltás</option>
                  <option value="allow">Kivétel (engedélyezés)</option>
                </select>
              </div>
              <input value={f.values.note} onChange={f.set('note')} placeholder="Megjegyzés (nem kötelező)" maxLength={120} />
              <div>
                <button className="btn sm" disabled={f.busy}>
                  <Plus /> Hozzáadás
                </button>
              </div>
            </form>
            <form
              className="card pad stack s"
              onSubmit={async (e) => {
                e.preventDefault();
                setVerdict(await get(`/admin/names/check?name=${encodeURIComponent(check)}`).catch((err) => ({ error: err.message })));
              }}
            >
              <strong>Név ellenőrzése</strong>
              <div className="row nw">
                <input value={check} onChange={(e) => setCheck(e.target.value)} placeholder="Pl. Lunarya123" maxLength={16} required />
                <button className="btn outline sm">Ellenőrzés</button>
              </div>
              {verdict &&
                (verdict.error ? (
                  <Alert kind="error">{verdict.error}</Alert>
                ) : (
                  <div className="stack s">
                    {verdict.ok && verdict.valid ? (
                      <Pill tone="ok" icon={ShieldCheck}>
                        Megengedett név
                      </Pill>
                    ) : (
                      <Pill tone="err" icon={ShieldAlert}>
                        {verdict.valid ? verdict.reason || 'Tiltott' : 'Érvénytelen formátum'}
                      </Pill>
                    )}
                    {verdict.taken && <span className="faint">Már foglalt: {verdict.taken}</span>}
                  </div>
                ))}
            </form>
          </div>
        </div>
      ) : !scan.data ? (
        <Skeleton rows={5} />
      ) : (
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <div className="card">
            <CardHead icon={UserX} title="Gyanús nevek" sub={`${scan.data.names.length} fiók`} />
            {!scan.data.names.length ? (
              <Empty icon={Check} title="Minden név rendben" />
            ) : (
              <div className="list">
                {scan.data.names.map((n) => (
                  <div key={n.id} className="list-item">
                    <div className="grow">
                      <div className="title">{n.username}</div>
                      <div className="meta">{n.reason}</div>
                    </div>
                    {n.banned && <Pill tone="err">Kitiltva</Pill>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card">
            <CardHead icon={Mail} title="Gyanús e-mail-címek" sub="Eldobható, elírt vagy rég nem megerősített címek." />
            {!scan.data.emails.length ? (
              <Empty icon={Check} title="Nincs gyanús cím" />
            ) : (
              <div className="list">
                {scan.data.emails.map((n) => (
                  <div key={n.id} className="list-item">
                    <div className="grow">
                      <div className="title">{n.username}</div>
                      <div className="meta">
                        {n.email} · {n.issue}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ── Rangok előnyei ───────────────────────────────────────────────

export function AdminRankPerks() {
  const toast = useToast();
  const { data, error } = useLoad('/admin/rank-perks');
  const [draft, setDraft] = useState(null);
  const [server, setServer] = useState(0);
  const [busy, setBusy] = useState(false);
  const cur = draft || (data && { servers: data.settings.servers, ranks: data.settings.ranks });
  const names = cur ? [...new Set([...(data?.ranks || []), ...Object.keys(cur.ranks)])] : [];
  const srv = cur?.servers[server] || cur?.servers[0];
  const upd = (fn) => setDraft((d) => fn(structuredClone(d || cur)));
  async function save() {
    setBusy(true);
    try {
      await put('/admin/rank-perks', cur);
      setDraft(null);
      toast('A rangok előnyei mentve.');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        icon={Crown}
        tone="gold"
        title="Rangok előnyei"
        sub="Mit kap az adott rang szerverenként. A játékosok a Rangok oldalon hasonlítják össze. A rangok a „Rang” kategóriájú termékekből jönnek."
        actions={
          <button className="btn" disabled={!draft || busy} onClick={save}>
            {busy && <Spinner inline />} Mentés
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      {!cur ? (
        <Skeleton rows={5} />
      ) : (
        <div className="stack">
          <div className="card pad stack s">
            <strong>Szerverek</strong>
            <div className="row tight">
              {cur.servers.map((s, i) => (
                <span key={i} className={`toggle-chip${i === server ? ' on' : ''}`}>
                  <button type="button" className="linklike" onClick={() => setServer(i)}>
                    {s}
                  </button>
                  {cur.servers.length > 1 && (
                    <button
                      type="button"
                      className="x"
                      title="Törlés"
                      onClick={() => {
                        upd((d) => ({ ...d, servers: d.servers.filter((_, j) => j !== i) }));
                        setServer(0);
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </span>
              ))}
              <form
                className="row nw"
                onSubmit={(e) => {
                  e.preventDefault();
                  const v = e.target.elements.s.value.trim();
                  if (v && !cur.servers.includes(v)) upd((d) => ({ ...d, servers: [...d.servers, v] }));
                  e.target.reset();
                }}
              >
                <input name="s" placeholder="Új szerver, pl. Survival" maxLength={30} style={{ maxWidth: 200 }} />
                <button className="btn ghost sm">
                  <Plus /> Hozzáadás
                </button>
              </form>
            </div>
          </div>
          {!names.length ? (
            <div className="card">
              <Empty icon={Crown} title="Még nincs rang" text="Hozz létre „Rang” kategóriájú terméket, aminek az adataiban szerepel a rang neve: {&quot;rank&quot;: &quot;VIP&quot;}." />
            </div>
          ) : (
            <div className="rank-grid">
              {names.map((name) => {
                const r = cur.ranks[name] || { color: '#8b7bff', perks: {} };
                const perks = r.perks?.[srv] || [];
                const setPerks = (list) => upd((d) => ({ ...d, ranks: { ...d.ranks, [name]: { ...r, perks: { ...r.perks, [srv]: list } } } }));
                return (
                  <div key={name} className="card rank-card" style={{ '--rc': r.color }}>
                    <div className="spread">
                      <div className="rank-name">
                        <Crown /> {name}
                      </div>
                      <input
                        type="color"
                        value={r.color}
                        onChange={(e) => upd((d) => ({ ...d, ranks: { ...d.ranks, [name]: { ...r, color: e.target.value } } }))}
                        style={{ width: 40, height: 32, padding: 2 }}
                        aria-label="Szín"
                      />
                    </div>
                    <div className="faint">{srv} előnyei:</div>
                    <div className="stack s">
                      {perks.map((p, i) => (
                        <div key={i} className="row nw">
                          <input value={p} onChange={(e) => setPerks(perks.map((x, j) => (j === i ? e.target.value : x)))} maxLength={120} />
                          <button type="button" className="btn ghost icon sm" onClick={() => setPerks(perks.filter((_, j) => j !== i))} aria-label="Törlés">
                            <Trash2 />
                          </button>
                        </div>
                      ))}
                      <button type="button" className="btn outline sm" style={{ alignSelf: 'flex-start' }} onClick={() => setPerks([...perks, ''])}>
                        <Plus /> Előny
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}

// ── Tagfelvételek ────────────────────────────────────────────────

const APP_TONE = { pending: 'warn', interview: 'info', accepted: 'ok', rejected: 'err' };

export function AdminApplications() {
  const { data, error, load } = useLoad('/admin/applications');
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);
  const toast = useToast();
  if (open) return <RoundDetail id={open} statuses={data?.statuses || {}} onBack={() => (setOpen(null), load())} />;
  return (
    <>
      <PageHead
        icon={UserPlus}
        title="Tagfelvételek"
        sub="Nyiss tagfelvételt saját kérdésekkel, bíráld el a jelentkezéseket, és írj ki időpontokat a szóbelihez."
        actions={
          <button className="btn" onClick={() => setEdit({ title: '', description: '', questions: [{ text: 'Mennyi idős vagy?', required: true, long: false }], open: true })}>
            <Plus /> Új tagfelvétel
          </button>
        }
      />
      <Alert kind="error">{error}</Alert>
      <div className="card">
        {!data ? (
          <Skeleton rows={4} />
        ) : !data.rounds.length ? (
          <Empty icon={UserPlus} title="Még nem volt tagfelvétel" />
        ) : (
          <div className="list">
            {data.rounds.map((r) => (
              <div key={r.id} className="list-item">
                <Tile icon={UserPlus} size="sm" tone={r.open ? 'ok' : ''} />
                <div className="grow">
                  <button type="button" className="linklike title" onClick={() => setOpen(r.id)}>
                    {r.title}
                  </button>
                  <div className="meta">
                    {date(r.createdAt, false)}
                    {r.endsAt ? ` · határidő: ${date(r.endsAt)}` : ''} · {r.questions.length} kérdés
                  </div>
                </div>
                {r.pending > 0 && <Pill tone="warn">{r.pending} elbírálatlan</Pill>}
                <span className="faint nowrap">{num(r.total)} jelentkező</span>
                {r.open ? (
                  <Pill tone="ok" dot>
                    Nyitva
                  </Pill>
                ) : (
                  <Pill tone="gray" dot>
                    Lezárva
                  </Pill>
                )}
                <button className="btn ghost icon sm" title="Szerkesztés" onClick={() => setEdit(r)}>
                  <Pencil />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {edit && (
        <RoundModal
          round={edit}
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

function RoundModal({ round, onClose, onDone }) {
  const f = useForm({ title: round.title, description: round.description || '', open: round.id ? round.active : true, endsAt: toLocalInput(round.endsAt) });
  const [qs, setQs] = useState(round.questions.map((x) => ({ required: true, long: false, ...x })));
  const setQ = (i, patch) => setQs((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Modal title={round.id ? 'Tagfelvétel szerkesztése' : 'Új tagfelvétel'} icon={UserPlus} onClose={onClose} wide>
      <form
        className="stack"
        onSubmit={f.submit(async (v) => {
          const body = { ...v, endsAt: fromLocalInput(v.endsAt), questions: qs };
          if (round.id) await put(`/admin/applications/rounds/${round.id}`, body);
          else await post('/admin/applications/rounds', body);
          onDone('Mentve.');
        })}
      >
        <Alert kind="error">{f.formError}</Alert>
        <div className="grid g-21">
          <Field label="Cím" error={f.fieldError('title')}>
            <input value={f.values.title} onChange={f.set('title')} maxLength={80} required placeholder="Pl. Helper tagfelvétel – 2026 tél" />
          </Field>
          <Field label="Határidő (nem kötelező)">
            <input type="datetime-local" value={f.values.endsAt} onChange={f.set('endsAt')} />
          </Field>
        </div>
        <Field label="Leírás">
          <textarea rows={3} value={f.values.description} onChange={f.set('description')} maxLength={3000} placeholder="Kit keresünk, mik az elvárások?" />
        </Field>
        <div className="stack s">
          <div className="field-label">Kérdések</div>
          {qs.map((qq, i) => (
            <div key={i} className="row nw">
              <span className="faint">{i + 1}.</span>
              <input value={qq.text} onChange={(e) => setQ(i, { text: e.target.value })} maxLength={300} placeholder="Kérdés" />
              <label className="check nowrap">
                <input type="checkbox" checked={qq.long} onChange={(e) => setQ(i, { long: e.target.checked })} />
                <span>Hosszú</span>
              </label>
              <label className="check nowrap">
                <input type="checkbox" checked={qq.required} onChange={(e) => setQ(i, { required: e.target.checked })} />
                <span>Kötelező</span>
              </label>
              <button type="button" className="btn ghost icon sm" onClick={() => setQs((l) => l.filter((_, j) => j !== i))} aria-label="Törlés">
                <Trash2 />
              </button>
            </div>
          ))}
          <button type="button" className="btn outline sm" style={{ alignSelf: 'flex-start' }} onClick={() => setQs((l) => [...l, { text: '', required: true, long: false }])}>
            <Plus /> Kérdés
          </button>
        </div>
        <Switch checked={f.values.open} onChange={f.set('open')}>
          Jelentkezés nyitva
        </Switch>
        <div className="row">
          <button className="btn" disabled={f.busy}>
            {f.busy && <Spinner inline />} Mentés
          </button>
          {round.id && (
            <ConfirmButton className="btn danger" onConfirm={() => del(`/admin/applications/rounds/${round.id}`).then(() => onDone('Tagfelvétel törölve.'))}>
              <Trash2 /> Törlés a jelentkezésekkel
            </ConfirmButton>
          )}
        </div>
      </form>
    </Modal>
  );
}

function RoundDetail({ id, statuses, onBack }) {
  const { data, error, load } = useLoad(`/admin/applications/rounds/${id}`, [id]);
  const act = useAct(load);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(null);
  const slot = useForm({ startsAt: '', capacity: 1 });
  if (error) return <Alert kind="error">{error}</Alert>;
  if (!data) return <Skeleton rows={6} />;
  const apps = data.applications.filter((a) => !filter || a.status === filter);
  const slotOf = (sid) => data.slots.find((s) => s.id === sid);
  return (
    <>
      <div className="mb">
        <button className="btn ghost sm" onClick={onBack}>
          <ChevronLeft /> Vissza a tagfelvételekhez
        </button>
      </div>
      <PageHead icon={UserPlus} title={data.round.title} sub={`${data.applications.length} jelentkező · ${data.round.open ? 'nyitva' : 'lezárva'}`} />
      <div className="grid g-dash" style={{ alignItems: 'start' }}>
        <div className="stack">
          <Seg
            value={filter}
            onChange={setFilter}
            items={[{ value: '', label: 'Mind' }, ...Object.entries(statuses).map(([k, l]) => ({ value: k, label: l, count: data.applications.filter((a) => a.status === k).length }))]}
          />
          <div className="card">
            {!apps.length ? (
              <Empty icon={UserPlus} title="Nincs ilyen jelentkezés" />
            ) : (
              <div className="list">
                {apps.map((a) => (
                  <div key={a.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                    <div className="row nw">
                      <Face skin={a.skin} size={32} />
                      <div className="grow">
                        <button type="button" className="linklike title" onClick={() => setOpen(open === a.id ? null : a.id)}>
                          {a.username}
                        </button>
                        <div className="meta">
                          {date(a.createdAt)}
                          {a.slotId && slotOf(a.slotId) ? ` · szóbeli: ${date(slotOf(a.slotId).startsAt)}` : ''}
                        </div>
                      </div>
                      <select
                        value={a.status}
                        onChange={(e) => act(() => post(`/admin/applications/app/${a.id}/status`, { status: e.target.value, note: a.note }), 'Állapot módosítva.')()}
                        style={{ maxWidth: 190 }}
                        aria-label="Állapot"
                      >
                        {Object.entries(statuses).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                      <Pill tone={APP_TONE[a.status]} dot>
                        {statuses[a.status]}
                      </Pill>
                    </div>
                    {open === a.id && (
                      <div className="stack s answers">
                        {data.round.questions.map((qq, i) => (
                          <div key={i}>
                            <div className="faint">
                              {i + 1}. {qq.text}
                            </div>
                            <div className="pre-line">{a.answers[i] || '–'}</div>
                          </div>
                        ))}
                        <form
                          className="row nw"
                          onSubmit={(e) => {
                            e.preventDefault();
                            act(() => post(`/admin/applications/app/${a.id}/status`, { status: a.status, note: e.target.elements.note.value }), 'Megjegyzés mentve.')();
                          }}
                        >
                          <input name="note" defaultValue={a.note || ''} placeholder="Megjegyzés a jelentkezőnek (ő is látja)" maxLength={1000} />
                          <button className="btn sm">Mentés</button>
                        </form>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="card">
          <CardHead title="Szóbeli időpontok" sub="A „Szóbelire behívva” állapotú jelentkezők választhatnak." />
          <div className="list">
            {data.slots.map((s) => (
              <div key={s.id} className="list-item">
                <div className="grow">
                  <div className="title">{date(s.startsAt)}</div>
                  <div className="meta">
                    {s.taken} / {s.capacity} foglalt
                  </div>
                </div>
                <button className="btn ghost icon sm" title="Törlés" onClick={act(() => del(`/admin/applications/slots/${s.id}`), 'Időpont törölve.')}>
                  <Trash2 />
                </button>
              </div>
            ))}
          </div>
          <form
            className="card-body stack s"
            onSubmit={slot.submit(async (v) => {
              await post(`/admin/applications/rounds/${id}/slots`, { startsAt: fromLocalInput(v.startsAt), capacity: Number(v.capacity) });
              slot.setValues({ startsAt: '', capacity: 1 });
              load();
            })}
          >
            <Alert kind="error">{slot.error?.message}</Alert>
            <input type="datetime-local" value={slot.values.startsAt} onChange={slot.set('startsAt')} required />
            <div className="row nw">
              <input type="number" min="1" max="50" value={slot.values.capacity} onChange={slot.set('capacity')} aria-label="Férőhely" />
              <button className="btn sm">
                <Plus /> Időpont
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
