import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';
import { useTitle } from '../api.js';

export default function NotFound() {
  useTitle('Nincs ilyen oldal');
  return (
    <header className="page-hero" style={{ minHeight: '70vh', display: 'flex', alignItems: 'center' }}>
      <div className="wrap center">
        <span className="icon-tile" style={{ margin: '0 auto 22px', width: 64, height: 64 }}>
          <Compass />
        </span>
        <h1>Eltévedtél a csillagok között</h1>
        <p style={{ margin: '0 auto 30px' }}>Ez az oldal nem létezik, vagy elköltözött.</p>
        <Link className="btn" to="/">
          <Home />
          Vissza a kezdőlapra
        </Link>
      </div>
    </header>
  );
}
