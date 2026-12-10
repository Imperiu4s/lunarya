// Bolt (kreditből) és kreditfeltöltés (Tebex).
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  BadgePercent,
  CalendarClock,
  Clock,
  CreditCard,
  Crown,
  Flame,
  Gem,
  LayoutGrid,
  LifeBuoy,
  Lock,
  Package,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  UserCog,
  Wallet,
  Zap,
} from 'lucide-react';
import { get, num, post } from '../api.js';
import { useAuth } from '../auth.jsx';
import { CreatorCodeField, initialCreator, storeCreator } from '../components/extra.jsx';
import { Alert, Credits, Empty, Field, IconInput, Modal, PageHead, Pill, Seg, Spinner, Tile, useToast } from '../components/ui.jsx';

function money(v, currency) {
  try {
    return new Intl.NumberFormat('hu-HU', { style: 'currency', currency: currency || 'HUF', maximumFractionDigits: currency === 'HUF' ? 0 : 2 }).format(v);
  } catch {
    return `${num(v)} ${currency}`;
  }
}

export const CAT_ICON = { rank: Crown, cosmetic: Sparkles, command: Package, service: UserCog };
const CAT_TONE = { rank: 'gold', cosmetic: 'pink', command: 'info', service: 'teal' };

function ProductSkeleton() {
  return (
    <div className="card product">
      <div className="product-art">
        <div className="skel" style={{ width: 74, height: 74, borderRadius: 22 }} />
      </div>
      <div className="product-body stack s">
        <div className="skel" style={{ height: 14, width: '40%' }} />
        <div className="skel" style={{ height: 20, width: '70%' }} />
        <div className="skel" style={{ height: 40 }} />
      </div>
    </div>
  );
}

export function Shop() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [buying, setBuying] = useState(null);
  const cat = params.get('kategoria') || 'all';

  useEffect(() => {
    get('/shop/products')
      .then((d) => {
        setData(d);
        // a Rangok oldalról érkezve egyből a vásárlás nyílik meg
        const want = Number(params.get('termek'));
        const p = want && d.products.find((x) => x.id === want);
        if (p && user) setBuying(p);
      })
      .catch(() => setData({ categories: {}, products: [] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cats = data ? Object.entries(data.categories).filter(([k]) => data.products.some((p) => p.category === k)) : [];
  const list = data ? data.products.filter((p) => cat === 'all' || p.category === cat) : [];

  return (
    <>
      <PageHead icon={ShoppingBag} title="Bolt" sub="Mindent kreditből vásárolhatsz. A rangokat és a csomagokat a szerver automatikusan kiosztja – akár percek alatt." />

      <div className="card glow shop-hero">
        {user ? (
          <div className="balance">
            <Tile icon={Wallet} tone="gold" size="lg" />
            <div>
              <div className="faint">Egyenleged</div>
              <div className="value">
                <Credits value={user.credits} />
              </div>
            </div>
          </div>
        ) : (
          <div className="balance">
            <Tile icon={Lock} size="lg" />
            <div>
              <div style={{ fontWeight: 650 }}>Lépj be a vásárláshoz</div>
              <div className="faint">A termékeket belépés nélkül is böngészheted.</div>
            </div>
          </div>
        )}
        {user ? (
          <Link className="btn gold" to="/kredit">
            <Gem /> Kredit feltöltése
          </Link>
        ) : (
          <Link className="btn" to="/belepes?vissza=/bolt">
            Belépés <ArrowRight />
          </Link>
        )}
      </div>

      {data?.shopLock && (
        <div className="mb">
          <Alert kind="warn" title="A vásárlás most szünetel">
            {data.shopLock.message}
          </Alert>
        </div>
      )}
      {user?.discount > 0 && (
        <div className="mb">
          <Alert kind="info" title={`${user.discount}% egyéni kedvezményed van`}>
            Az árak már a kedvezménnyel együtt látszanak{user.discountExpiresAt ? `, ${new Date(user.discountExpiresAt).toLocaleDateString('hu-HU')}-ig` : ''}.
          </Alert>
        </div>
      )}
      {cats.length > 1 && (
        <div className="mb">
          <Seg
            value={cat}
            onChange={(v) => setParams(v === 'all' ? {} : { kategoria: v })}
            items={[
              { value: 'all', label: 'Összes', icon: LayoutGrid, count: data.products.length },
              ...cats.map(([k, label]) => ({ value: k, label, icon: CAT_ICON[k] || Package, count: data.products.filter((p) => p.category === k).length })),
            ]}
          />
        </div>
      )}

      {!data ? (
        <div className="products">
          {[0, 1, 2].map((i) => (
            <ProductSkeleton key={i} />
          ))}
        </div>
      ) : !list.length ? (
        <div className="card">
          <Empty icon={ShoppingBag} title="Itt még nincs termék" text="Nézz vissza később – hamarosan érkeznek az újdonságok." />
        </div>
      ) : (
        <div className="products">
          {list.map((p) => {
            const Icon = CAT_ICON[p.category] || Package;
            return (
              <article key={p.id} className={`card hover product cat-${p.category}`}>
                <div className="product-art">
                  {(p.featured || p.discount > 0) && (
                    <span className="ribbon row tight">
                      {p.discount > 0 && (
                        <Pill tone="ok" icon={BadgePercent}>
                          −{p.discount}%
                        </Pill>
                      )}
                      {p.featured && (
                        <Pill tone="gold" icon={Flame}>
                          Népszerű
                        </Pill>
                      )}
                    </span>
                  )}
                  {p.image ? (
                    <img src={p.image} alt="" />
                  ) : (
                    <span className="big-icon">
                      <Icon />
                    </span>
                  )}
                </div>
                <div className="product-body">
                  <div className="row tight">
                    <Pill tone="gray">{data.categories[p.category]}</Pill>
                    {p.days && (
                      <Pill tone="info" icon={Clock}>
                        {p.days} nap
                      </Pill>
                    )}
                    {p.until && (
                      <Pill tone="warn" icon={CalendarClock}>
                        {new Date(p.until).toLocaleDateString('hu-HU')}-ig kapható
                      </Pill>
                    )}
                  </div>
                  <h3>{p.name}</h3>
                  <div className="desc">{p.description}</div>
                  <div className="spread">
                    <span className="price">
                      <Gem /> {num(p.price)} <small>kredit</small>
                      {p.originalPrice && <s className="old-price">{num(p.originalPrice)}</s>}
                    </span>
                    <button className="btn sm" disabled={Boolean(data.shopLock)} onClick={() => (user ? setBuying(p) : nav('/belepes?vissza=/bolt'))}>
                      <ShoppingCart /> Megveszem
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {buying && (
        <BuyModal
          product={buying}
          categories={data.categories}
          user={user}
          onClose={() => setBuying(null)}
          onDone={async () => {
            setBuying(null);
            await refresh();
            toast('Sikeres vásárlás! A szerver hamarosan kiosztja.');
          }}
        />
      )}
    </>
  );
}

function BuyModal({ product, categories, user, onClose, onDone }) {
  const [newName, setNewName] = useState('');
  const [creator, setCreator] = useState(() => initialCreator(user));
  const [creatorOk, setCreatorOk] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const missing = product.price - user.credits;
  const rename = product.service === 'rename';
  const Icon = CAT_ICON[product.category] || Package;

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      const code = product.price > 0 ? creator.trim() : undefined;
      await post('/shop/buy', { productId: product.id, params: rename ? { newName } : {}, ...(code !== undefined ? { creatorCode: code } : {}) });
      if (code !== undefined) storeCreator(code);
      await onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Vásárlás megerősítése"
      icon={ShoppingCart}
      onClose={onClose}
      footer={
        missing > 0 ? (
          <Link className="btn gold" to="/kredit">
            <Gem /> Kredit feltöltése
          </Link>
        ) : (
          <>
            <button className="btn outline" onClick={onClose}>
              Mégse
            </button>
            <button className="btn" onClick={buy} disabled={busy || (rename && !newName) || !creatorOk}>
              {busy ? <Spinner inline /> : <BadgeCheck />}
              {busy ? 'Vásárlás…' : 'Megveszem'}
            </button>
          </>
        )
      }
    >
      <div className="stack">
        <div className="summary">
          <Tile icon={Icon} tone={CAT_TONE[product.category]} />
          <div className="grow">
            <div style={{ fontWeight: 650 }}>{product.name}</div>
            <div className="faint">{categories[product.category]}</div>
          </div>
          <span className="price">
            <Gem /> {num(product.price)}
            {product.originalPrice && <s className="old-price">{num(product.originalPrice)}</s>}
          </span>
        </div>
        {product.discount > 0 && (
          <Pill tone="ok" icon={BadgePercent}>
            {product.discount}% kedvezménnyel
          </Pill>
        )}
        {rename && (
          <Field label="Új játékosnév" hint="A tárgyaid, a rangod és a telkeid megmaradnak. A launcherbe ezután az új névvel lépsz be.">
            <IconInput icon={UserCog} value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={16} autoFocus placeholder="pl. UjNevem" />
          </Field>
        )}
        <div className="ledger">
          <div>
            <span>Jelenlegi egyenleg</span>
            <Credits value={user.credits} />
          </div>
          <div>
            <span>Ár</span>
            <span className="amount-minus">−{num(product.price)}</span>
          </div>
          <div>
            <span>Új egyenleg</span>
            <Credits value={Math.max(0, user.credits - product.price)} />
          </div>
        </div>
        {product.price > 0 && missing <= 0 && <CreatorCodeField value={creator} onChange={setCreator} onValid={setCreatorOk} />}
        {product.category !== 'cosmetic' && product.category !== 'service' && (
          <p className="faint" style={{ margin: 0 }}>
            Ha a csomaghoz online kell lenned a szerveren, a következő belépésedkor kapod meg.
          </p>
        )}
        <Alert kind="error">{error}</Alert>
        {missing > 0 && (
          <Alert kind="warn" title="Nincs elég kredited">
            Még <strong>{num(missing)}</strong> kredit hiányzik ehhez a vásárláshoz.
          </Alert>
        )}
      </div>
    </Modal>
  );
}

export function TopUp() {
  const { user, refresh } = useAuth();
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [creator, setCreator] = useState(() => initialCreator(user));
  const [creatorOk, setCreatorOk] = useState(true);

  useEffect(() => {
    get('/shop/credit-packages')
      .then(setData)
      .catch((e) => {
        setError(e.message);
        setData({ enabled: false, packages: [] });
      });
    if (params.get('sikeres')) {
      // a Tebex webhookja pár másodpercen belül jóváír
      const t = [3000, 8000, 15000].map((ms) => setTimeout(refresh, ms));
      return () => t.forEach(clearTimeout);
    }
    return undefined;
  }, [params, refresh]);

  async function checkout(id) {
    setBusy(id);
    setError(null);
    try {
      const r = await post('/shop/checkout', { packageId: id, creatorCode: creator.trim() });
      storeCreator(creator.trim());
      window.location.href = r.url;
    } catch (e) {
      setError(e.message);
      setBusy(null);
    }
  }

  const packs = data?.packages || [];
  const best = packs.length >= 3 ? packs[Math.floor(packs.length / 2)]?.id : null;

  return (
    <>
      <PageHead
        icon={Gem}
        tone="gold"
        title="Kreditfeltöltés"
        sub="A kreditet a boltban rangokra, csomagokra, köpenyekre és fiókszolgáltatásokra válthatod. A fizetést a Tebex biztonságos oldala intézi."
        actions={
          user && (
            <span className="server-chip" style={{ height: 42, fontSize: '0.95rem' }}>
              Egyenleg: <Credits value={user.credits} />
            </span>
          )
        }
      />
      <div className="stack">
        {params.get('sikeres') && (
          <Alert kind="ok" title="Köszönjük a vásárlást!">
            A kredit pár másodpercen belül megjelenik az egyenlegeden.
          </Alert>
        )}
        {params.get('megszakitva') && <Alert kind="warn">A fizetés megszakadt, nem terheltünk meg semmit.</Alert>}
        <Alert kind="error">{error}</Alert>
        {user && data?.enabled && packs.length > 0 && (
          <div className="card pad creator-card">
            <CreatorCodeField value={creator} onChange={setCreator} onValid={setCreatorOk} />
          </div>
        )}
      </div>

      {!data ? (
        <Spinner />
      ) : !data.enabled || !packs.length ? (
        <div className="card mt">
          <Empty icon={Gem} title="A kreditfeltöltés hamarosan indul" text="Amint elérhető, itt tudsz majd kreditet vásárolni bankkártyával vagy PayPallal." />
        </div>
      ) : (
        <div className="packs" style={{ marginTop: 28 }}>
          {packs.map((p) => (
            <div key={p.id} className={`card ${p.id === best ? 'glow best' : 'hover'} pack`}>
              {p.id === best && (
                <span className="best-tag">
                  <Pill tone="gold" icon={Flame}>
                    Legnépszerűbb
                  </Pill>
                </span>
              )}
              <div className="gem">
                <Gem />
              </div>
              <div className="amount">{num(p.credits)}</div>
              <div className="unit">kredit</div>
              <div className="cost">
                {money(p.price, p.currency)}
              </div>
              {user ? (
                <button className={`btn block ${p.id === best ? '' : 'outline'}`} onClick={() => checkout(p.id)} disabled={busy !== null || !creatorOk}>
                  {busy === p.id ? <Spinner inline /> : <CreditCard />}
                  {busy === p.id ? 'Átirányítás…' : 'Feltöltöm'}
                </button>
              ) : (
                <Link className="btn outline block" to="/belepes?vissza=/kredit">
                  Belépés a vásárláshoz
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="trust" style={{ margin: '32px 0 8px' }}>
        <span>
          <ShieldCheck /> Biztonságos fizetés a Tebexen keresztül
        </span>
        <span>
          <CreditCard /> Bankkártya, PayPal és más módok
        </span>
        <span>
          <Zap /> Azonnali jóváírás
        </span>
      </div>
      <p className="faint center">
        A kredit pénzre nem váltható vissza. Ha a fizetés után nem kaptad meg, <Link to="/ticketek/uj">nyiss ticketet</Link>{' '}
        <LifeBuoy size={13} style={{ verticalAlign: '-2px' }} /> a „Vásárlás, kredit” kategóriában.
      </p>
    </>
  );
}
