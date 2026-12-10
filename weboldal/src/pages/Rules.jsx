import { Ban, Database, Gavel, MessagesSquare, ReceiptText, Scale, ScrollText, Swords } from 'lucide-react';
import { kz, useTitle } from '../api.js';

const SECTIONS = [
  {
    id: 'altalanos',
    icon: Scale,
    title: 'Általános szabályok',
    items: [
      'Tiszteld a többi játékost és a csapat tagjait. A sértegetés, a zaklatás és a gyűlöletkeltés tilos.',
      'A szerveren a csapat tagjainak utasításait be kell tartani. Ha nem értesz egyet, nyiss ticketet.',
      'A fiókodért te felelsz. Ne add meg senkinek a jelszavadat; a csapat soha nem kéri el.',
      'Egy játékosnak egy fiókja lehet. A kitiltás kijátszása új fiókkal végleges kitiltást von maga után.',
      'A szabályok nem ismerete nem mentesít a következmények alól.',
    ],
  },
  {
    id: 'chat',
    icon: MessagesSquare,
    title: 'Chat és kommunikáció',
    items: [
      'Tilos a spam, a flood, a csupa nagybetűs írás és más szerverek reklámozása.',
      'Tilos mások személyes adatainak megosztása (név, cím, telefonszám, kép).',
      'Tilos a trágár, a szexuális vagy a megbotránkoztató tartalom.',
      'A vitákat privátban vagy ticketben rendezd, ne a közös chatben.',
    ],
  },
  {
    id: 'jatek',
    icon: Swords,
    title: 'Játékmenet',
    items: [
      'Tilos más építményeinek szándékos lerombolása (grief) és a lopás, ahol a játékmód ezt nem engedi.',
      'Tilos a játékhibák (bug, glitch, duplikálás) kihasználása. Ha hibát találsz, jelentsd ticketben, ezért jutalom is járhat.',
      'Tilos a szerver terhelését célzó gépezetek (lag machine) építése.',
      'A kereskedés a játékosok közös felelőssége; a csapat a csalásokat vizsgálja, de a valódi pénzes adásvétel tilos.',
    ],
  },
  {
    id: 'csalas',
    icon: Ban,
    title: 'Csalás és kliensek',
    items: [
      'A szerverre csak a Lunarya klienssel lehet csatlakozni. A kliens módosítása vagy megkerülése tilos.',
      'Tilos minden csaló program, makró, autoclicker, X-ray textúracsomag és előnyt adó módosítás.',
      'A fiók megosztása, eladása vagy más fiókjának használata tilos.',
    ],
  },
  {
    id: 'aszf',
    icon: ReceiptText,
    title: 'Vásárlási feltételek (ÁSZF)',
    paragraphs: [
      'A Központban kreditet vásárolhatsz, amit a boltban rangokra, kozmetikumokra, csomagokra és fiókszolgáltatásokra válthatsz. A fizetést a Tebex (a szerverek hivatalos fizetési partnere) bonyolítja, a bankkártya-adataid nem jutnak el hozzánk.',
    ],
    items: [
      'A kredit és a megvásárolt tárgyak a játékon belüli, virtuális javak. Pénzre nem válthatók vissza, és nem ruházhatók át más fiókra.',
      'A digitális tartalom a vásárlás után azonnal teljesül, ezért a vásárlással elfogadod, hogy a teljesítés megkezdése után az elállási jog nem gyakorolható.',
      'Ha a vásárlás után nem kaptad meg a kreditet vagy a tárgyat, nyiss ticketet a „Vásárlás, kredit” kategóriában, és megoldjuk.',
      'A visszaterhelés (chargeback) vagy a fizetési csalás a fiók azonnali felfüggesztését vonja maga után.',
      'A szabályszegés miatti kitiltás nem jogosít fel a vásárlások visszatérítésére.',
      '18 éven aluliak csak a szüleik vagy gondviselőik engedélyével vásárolhatnak.',
    ],
  },
  {
    id: 'adatkezeles',
    icon: Database,
    title: 'Adatkezelés',
    paragraphs: [
      'A fiókodhoz a játékosnevet, az e-mail-címet és a jelszavad biztonságos, visszafejthetetlen lenyomatát tároljuk, valamint a vásárlásaidat, a ticketjeidet és a feltöltött skinedet. A biztonság érdekében a belépésekhez tartozó IP-címet és eszközt is naplózzuk.',
      'Az adataidat csak a szolgáltatás működtetésére használjuk, nem adjuk el és nem adjuk tovább, kivéve a fizetéshez szükséges adatokat a Tebexnek. Ha a fiókod vagy az adataid törlését kéred, nyiss ticketet.',
    ],
  },
  {
    id: 'buntetes',
    icon: Gavel,
    title: 'Büntetések és fellebbezés',
    paragraphs: [
      'A büntetés mértékét a csapat a szabályszegés súlyossága és az előzmények alapján határozza meg: figyelmeztetés, némítás, ideiglenes vagy végleges kitiltás.',
    ],
    items: [
      'A kitiltás ellen ticketben, a „Kitiltás fellebbezése” kategóriában lehet fellebbezni.',
      'A fellebbezésben írd le őszintén, mi történt. A sértő vagy valótlan fellebbezést elutasítjuk.',
      'A csapat döntése a fellebbezés elbírálása után végleges.',
    ],
  },
];

export default function Rules() {
  useTitle('Szabályzat és ÁSZF');
  return (
    <>
      <header className="page-hero">
        <div className="wrap">
          <div className="eyebrow">
            <ScrollText />
            Szabályzat
          </div>
          <h1>Szabályzat és ÁSZF</h1>
          <p>A Lunarya szerver, a kliens és a Központ használatának szabályai. A regisztrációval elfogadod őket.</p>
        </div>
      </header>
      <div className="page">
        <div className="wrap rules">
          <nav className="toc" aria-label="Tartalom">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`}>
                {s.title}
              </a>
            ))}
          </nav>
          <div>
            {SECTIONS.map(({ id, icon: Icon, title, paragraphs, items }) => (
              <section key={id} id={id} className="card rule">
                <h2>
                  <span className="icon-tile">
                    <Icon />
                  </span>
                  {title}
                </h2>
                {paragraphs?.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                {items && (
                  <ul>
                    {items.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
            <p className="faint" style={{ marginTop: 26 }}>
              Kérdésed van a szabályzattal kapcsolatban? Nyiss <a href={kz('/ticketek/uj')}>ticketet</a> a Központban. A
              szabályzat változhat; a lényeges változásokat a hírek között jelezzük.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
