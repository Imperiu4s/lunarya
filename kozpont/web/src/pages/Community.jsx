// Közösség: játékoskereső, nyilvános profil, barátok.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock,
  Gem,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  UserSearch,
  X,
} from 'lucide-react';
import { ago, date, del, num, post } from '../api.js';
import { isStaff, useAuth } from '../auth.jsx';
import { CapeFront, SkinCanvas } from '../components/Skin.jsx';
import { Badge, duration, PlayerLink, useLoad } from '../components/extra.jsx';
import { Alert, CardHead, Empty, Face, IconInput, PageHead, Pill, Skeleton, Stat, Tile, useForm, useToast } from '../components/ui.jsx';

function OnlinePill({ p }) {
  if (p.online)
    return (
      <Pill tone="ok" dot>
        Online{p.server ? ` · ${p.server}` : ''}
      </Pill>
    );
  return <span className="faint nowrap">{p.lastSeenAt ? `Utoljára ${ago(p.lastSeenAt)}` : 'Még nem játszott'}</span>;
}

// ── Játékosok ────────────────────────────────────────────────────

export function Players() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const { data, error } = useLoad(`/players?q=${encodeURIComponent(query)}`, [query]);
  return (
    <>
      <PageHead icon={UserSearch} title="Játékosok" sub="Keress rá bárkire, nézd meg a profilját, és jelöld be barátnak." />
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search.trim());
        }}
      >
        <div className="search">
          <IconInput icon={UserSearch} placeholder="Játékosnév" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={16} />
        </div>
        <button className="btn">Keresés</button>
      </form>
      <Alert kind="error">{error}</Alert>
      <div className="card">
        <CardHead icon={Users} title={query ? 'Találatok' : 'Most a szerveren'} sub={query ? null : 'Akik az elmúlt percekben fent voltak.'} />
        {!data ? (
          <Skeleton rows={5} />
        ) : !data.players.length ? (
          <Empty icon={UserSearch} title={query ? 'Nincs ilyen játékos' : 'Most senki sincs fent'} text={query ? 'Ellenőrizd a nevet.' : 'Keress rá egy névre fent.'} />
        ) : (
          <div className="list">
            {data.players.map((p) => (
              <Link key={p.id} to={`/jatekosok/${encodeURIComponent(p.username)}`} className="list-item hover">
                <Face skin={p.skin} size={36} />
                <div className="grow">
                  <div className="title row tight">
                    {p.username}
                    {p.rank && <Pill tone="gold">{p.rank}</Pill>}
                    {p.role !== 'user' && (
                      <Pill icon={ShieldCheck} tone="info">
                        Csapat
                      </Pill>
                    )}
                  </div>
                </div>
                <OnlinePill p={p} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

// ── Nyilvános profil ─────────────────────────────────────────────

function FriendButton({ data, reload }) {
  const toast = useToast();
  const p = data.player;
  const act = (fn, msg) => async () => {
    try {
      await fn();
      toast(msg);
      reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  if (data.self) return null;
  if (data.friend === 'friends')
    return (
      <button className="btn outline sm" onClick={act(() => del(`/friends/${p.id}`), 'Barát törölve.')}>
        <UserMinus /> Barát törlése
      </button>
    );
  if (data.friend === 'outgoing')
    return (
      <button className="btn outline sm" onClick={act(() => del(`/friends/${p.id}`), 'Jelölés visszavonva.')}>
        <X /> Jelölés visszavonása
      </button>
    );
  if (data.friend === 'incoming')
    return (
      <button className="btn sm" onClick={act(() => post(`/friends/${p.id}/accept`), 'Mostantól barátok vagytok.')}>
        <UserCheck /> Jelölés elfogadása
      </button>
    );
  return (
    <button className="btn sm" onClick={act(() => post('/friends', { username: p.username }), 'Barátjelölés elküldve.')}>
      <UserPlus /> Barátnak jelölöm
    </button>
  );
}

export function PlayerProfile() {
  const { name } = useParams();
  const { user } = useAuth();
  const { data, error, load } = useLoad(`/players/${encodeURIComponent(name)}`, [name]);
  const nav = useNavigate();
  if (error)
    return (
      <div className="card">
        <Empty icon={UserSearch} title="Nincs ilyen játékos" text={error}>
          <Link className="btn" to="/jatekosok">
            <ArrowLeft /> Vissza a kereséshez
          </Link>
        </Empty>
      </div>
    );
  if (!data) return <Skeleton rows={8} />;
  const p = data.player;
  const cape = p.cape;
  return (
    <div className="stack l">
      <div>
        <button className="btn ghost sm" onClick={() => nav(-1)}>
          <ArrowLeft /> Vissza
        </button>
      </div>
      <section className="card glow welcome">
        <div className="text">
          <div className="eyebrow">
            <Sparkles size={15} /> {p.rank ? `${p.rank} rang` : 'Lunarya játékos'}
          </div>
          <h1 className="row tight" style={{ gap: 12 }}>
            <span className="gradient-text">{p.username}</span>
            {p.role !== 'user' && (
              <Pill icon={ShieldCheck} tone="info">
                Csapat
              </Pill>
            )}
            {p.banned && <Pill tone="err">Kitiltva</Pill>}
          </h1>
          <div className="row tight">
            <OnlinePill p={p} />
          </div>
          {p.badges.length > 0 && (
            <div className="row tight mt-s">
              {p.badges.map((b) => (
                <Badge key={b.id} badge={b} />
              ))}
            </div>
          )}
          <div className="row mt-s">
            <FriendButton data={data} reload={load} />
            {data.self && (
              <Link className="btn outline sm" to="/fiok/skin">
                Skin beállítása
              </Link>
            )}
            {isStaff(user) && user.perms.includes('users') && (
              <Link className="btn outline sm" to={`/admin/felhasznalok?nev=${encodeURIComponent(p.username)}`}>
                <ShieldCheck /> Adminpanel
              </Link>
            )}
          </div>
        </div>
        <div className="skin-mini">
          <SkinCanvas skin={p.skin} model={p.model} cape={cape} width={240} height={270} animation="idle" rotate={false} zoom={0.78} />
        </div>
      </section>

      <div className="grid g4">
        <Stat icon={CalendarDays} tone="teal" label="Tag óta" value={<span style={{ fontSize: '1.1rem' }}>{date(p.createdAt, false)}</span>} foot={ago(p.createdAt)} />
        <Stat icon={Clock} tone="info" label="Játékidő" value={duration(p.playtime)} />
        <Stat icon={Users} label="Barátok" value={num(p.friends)} />
        <Stat icon={Gem} tone="pink" label="Kozmetikumok" value={num(p.cosmetics.length)} />
      </div>

      <div className="card">
        <CardHead icon={Sparkles} title="Kozmetikumok" sub="A játékos gyűjteménye." />
        <div className="card-body">
          {!p.cosmetics.length ? (
            <Empty icon={Sparkles} title="Még nincs kozmetikuma" />
          ) : (
            <div className="cape-grid">
              {p.cosmetics.map((c) => (
                <div key={c.id} className="cape static">
                  <div className="art">{c.texture ? <CapeFront src={c.texture} scale={5} /> : <Tile icon={Sparkles} size="lg" />}</div>
                  <span className="name">{c.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Barátok ──────────────────────────────────────────────────────

export function Friends() {
  const toast = useToast();
  const { data, load } = useLoad('/friends');
  const f = useForm({ username: '' });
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
      <PageHead icon={Users} title="Barátok" sub="Látod, ki van fent a szerveren, és egy kattintással megnézheted a profiljukat." />
      <div className="grid g-side" style={{ alignItems: 'start' }}>
        <div className="card">
          <CardHead icon={Users} title="Barátaid" sub={data ? `${data.friends.filter((x) => x.online).length} online · ${data.friends.length} összesen` : null} />
          {!data ? (
            <Skeleton rows={4} />
          ) : !data.friends.length ? (
            <Empty icon={UserPlus} title="Még nincs barátod" text="Jelölj be valakit a jobb oldalon, vagy a Játékosok oldalon a profiljáról." />
          ) : (
            <div className="list">
              {data.friends.map((p) => (
                <div key={p.id} className="list-item">
                  <PlayerLink name={p.username} skin={p.skin} size={34} online={p.online} />
                  <div className="grow" />
                  <OnlinePill p={p} />
                  <button className="btn ghost icon sm" title="Barát törlése" onClick={act(() => del(`/friends/${p.id}`), 'Barát törölve.')}>
                    <UserMinus />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="stack">
          <form
            className="card pad stack s"
            onSubmit={f.submit(async (v) => {
              const r = await post('/friends', { username: v.username.trim() });
              toast(r.status === 'accepted' ? `Mostantól barátok vagytok: ${r.username}` : `Jelölés elküldve: ${r.username}`);
              f.setValues({ username: '' });
              load();
            })}
          >
            <strong>Barát jelölése</strong>
            <Alert kind="error">{f.error?.message}</Alert>
            <div className="row nw">
              <IconInput icon={UserPlus} placeholder="Játékosnév" value={f.values.username} onChange={f.set('username')} required maxLength={16} />
              <button className="btn" disabled={f.busy}>
                Jelölés
              </button>
            </div>
          </form>
          {data?.incoming.length > 0 && (
            <div className="card">
              <CardHead icon={UserCheck} title="Bejövő jelölések" />
              <div className="list">
                {data.incoming.map((p) => (
                  <div key={p.id} className="list-item">
                    <PlayerLink name={p.username} skin={p.skin} />
                    <div className="grow" />
                    <button className="btn sm" onClick={act(() => post(`/friends/${p.id}/accept`), 'Jelölés elfogadva.')}>
                      <Check /> Elfogad
                    </button>
                    <button className="btn ghost icon sm" title="Elutasítás" onClick={act(() => del(`/friends/${p.id}`), 'Jelölés elutasítva.')}>
                      <X />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data?.outgoing.length > 0 && (
            <div className="card">
              <CardHead icon={UserPlus} title="Elküldött jelölések" />
              <div className="list">
                {data.outgoing.map((p) => (
                  <div key={p.id} className="list-item">
                    <PlayerLink name={p.username} skin={p.skin} />
                    <div className="grow" />
                    <button className="btn ghost sm" onClick={act(() => del(`/friends/${p.id}`), 'Jelölés visszavonva.')}>
                      Visszavonás
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
