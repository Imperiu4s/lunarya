import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Newspaper, Pin, UserRound } from 'lucide-react';
import { date, useApi, useTitle } from '../api.js';
import { NewsCard } from './Home.jsx';

export function NewsList() {
  useTitle('Hírek');
  const { data, loading, error } = useApi('/api/news?limit=50');
  const news = data?.news ?? [];
  return (
    <>
      <header className="page-hero">
        <div className="wrap">
          <div className="eyebrow">
            <Newspaper />
            Hírek
          </div>
          <h1>Hírek és frissítések</h1>
          <p>Újdonságok a szerverről, a kliensről és a közösségből.</p>
        </div>
      </header>
      <div className="page">
        <div className="wrap">
          {loading ? (
            <div className="news-grid">
              {[0, 1, 2].map((i) => (
                <div key={i} className="card skel" style={{ height: 230 }} />
              ))}
            </div>
          ) : error ? (
            <div className="card empty">
              <span className="icon-tile">
                <Newspaper />
              </span>
              A hírek most nem tölthetők be. Próbáld újra később.
            </div>
          ) : news.length === 0 ? (
            <div className="card empty">
              <span className="icon-tile">
                <Newspaper />
              </span>
              Még nincs hír. Nézz vissza később!
            </div>
          ) : (
            <div className="news-grid">
              {news.map((n) => (
                <NewsCard key={n.id} news={n} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function NewsPost() {
  const { id } = useParams();
  const { data, loading, error } = useApi(`/api/news/${encodeURIComponent(id)}`);
  const n = data?.news;
  useTitle(n?.title ?? (error ? 'Nincs ilyen hír' : 'Hírek'));
  return (
    <>
      <header className="page-hero">
        <div className="wrap article">
          <Link to="/hirek" className="back">
            <ArrowLeft />
            Vissza a hírekhez
          </Link>
          {loading ? (
            <>
              <div className="skel" style={{ height: 56, width: '70%', marginBottom: 16 }} />
              <div className="skel" style={{ height: 22, width: 240 }} />
            </>
          ) : n ? (
            <>
              <h1>{n.title}</h1>
              <div className="row faint">
                {n.pinned && (
                  <span className="tag gold">
                    <Pin />
                    Kiemelt
                  </span>
                )}
                {n.tag && <span className="tag">{n.tag}</span>}
                <span className="row" style={{ gap: 6 }}>
                  <CalendarDays size={16} />
                  {date(n.publishedAt, true)}
                </span>
                {n.author && (
                  <span className="row" style={{ gap: 6 }}>
                    <UserRound size={16} />
                    {n.author}
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <h1>Nincs ilyen hír</h1>
              <p>Lehet, hogy törölték, vagy rossz a link.</p>
            </>
          )}
        </div>
      </header>
      <div className="page">
        <div className="wrap article">
          {loading ? (
            <div className="skel" style={{ height: 200 }} />
          ) : (
            n && <div className="body">{n.body}</div>
          )}
        </div>
      </div>
    </>
  );
}
