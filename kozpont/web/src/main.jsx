import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/sora';
import './styles.css';
import { AuthProvider, useAuth } from './auth.jsx';
import Shell, { AuthLayout, RequireUser } from './components/Layout.jsx';
import { Empty, Spinner, ToastProvider } from './components/ui.jsx';
import { Forgot, Login, Register, ResetPassword, Verify } from './pages/Auth.jsx';
import { AccountLayout, Dashboard, History, Settings, SkinPage } from './pages/Account.jsx';
import { Shop, TopUp } from './pages/Shop.jsx';
import { NewTicket, Tickets, TicketView } from './pages/Tickets.jsx';
import {
  AdminAudit,
  AdminCosmetics,
  AdminDeliveries,
  AdminHome,
  AdminLayout,
  AdminNews,
  AdminPayments,
  AdminProducts,
  AdminReleases,
  AdminTickets,
  AdminUsers,
} from './pages/admin/Admin.jsx';

const user = (el) => <RequireUser>{el}</RequireUser>;

/** A Központ címe: belépve az áttekintés, különben a belépés. */
function Home() {
  const { user: u } = useAuth();
  if (u === undefined) return <Spinner />;
  return <Navigate to={u ? '/fiok' : '/belepes'} replace />;
}

/** A régi, weboldalra költözött címek (hírek, letöltés, szabályzat) átirányítása. */
function ToWebsite() {
  const { site } = useAuth();
  const loc = useLocation();
  useEffect(() => {
    if (site.websiteUrl) window.location.replace(site.websiteUrl + loc.pathname);
  }, [site.websiteUrl, loc.pathname]);
  return site.websiteUrl ? <Spinner /> : <NotFound />;
}

function NotFound() {
  return (
    <div className="card" style={{ maxWidth: 560, margin: '40px auto' }}>
      <Empty icon={Compass} title="Ez az oldal nem létezik" text="Lehet, hogy elírtad a címet, vagy az oldal megszűnt.">
        <Link className="btn" to="/">
          <ArrowLeft /> Vissza a Központba
        </Link>
      </Empty>
    </div>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="belepes" element={<Login />} />
              <Route path="regisztracio" element={<Register />} />
              <Route path="elfelejtett-jelszo" element={<Forgot />} />
              <Route path="uj-jelszo" element={<ResetPassword />} />
              <Route path="megerosites" element={<Verify />} />
            </Route>
            <Route index element={<Home />} />
            <Route path="hirek/*" element={<ToWebsite />} />
            <Route path="letoltes" element={<ToWebsite />} />
            <Route path="szabalyzat" element={<ToWebsite />} />
            <Route element={<Shell />}>
              <Route path="bolt" element={<Shop />} />
              <Route path="kredit" element={<TopUp />} />
              <Route path="fiok" element={user(<AccountLayout />)}>
                <Route index element={<Dashboard />} />
                <Route path="skin" element={<SkinPage />} />
                <Route path="elozmenyek" element={<History />} />
                <Route path="beallitasok" element={<Settings />} />
              </Route>
              <Route path="ticketek" element={user(<Tickets />)} />
              <Route path="ticketek/uj" element={user(<NewTicket />)} />
              <Route path="ticketek/:id" element={user(<TicketView />)} />
              <Route path="admin" element={<RequireUser staff><AdminLayout /></RequireUser>}>
                <Route index element={<AdminHome />} />
                <Route path="felhasznalok" element={<AdminUsers />} />
                <Route path="ticketek" element={<AdminTickets />} />
                <Route path="termekek" element={<AdminProducts />} />
                <Route path="kozmetikumok" element={<AdminCosmetics />} />
                <Route path="hirek" element={<AdminNews />} />
                <Route path="kiosztasok" element={<AdminDeliveries />} />
                <Route path="fizetesek" element={<AdminPayments />} />
                <Route path="kiadasok" element={<AdminReleases />} />
                <Route path="naplo" element={<AdminAudit />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
