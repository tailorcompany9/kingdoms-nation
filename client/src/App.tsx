import React from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { useI18n } from './i18n';
import Landing from './pages/Landing';
import Register from './pages/Register';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import ProfilePage from './pages/ProfilePage';
import Royal from './pages/Royal';
import Roadmap from './pages/Roadmap';
import World from './pages/World';

function Header() {
  const { t, lang, setLang } = useI18n();
  const { identity, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const isKing = identity?.permissions.includes('royal.view');

  return (
    <header className="site-header">
      <Link to="/" className="brand">
        <span className="brand-mark" aria-hidden="true">
          ♛
        </span>
        <span className="brand-text">
          <strong>{t('brand')}</strong>
          <small>{t('brandSub')}</small>
        </span>
      </Link>

      <nav className="site-nav">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
          {t('navHome')}
        </NavLink>
        {identity && (
          <NavLink to="/dashboard" className={({ isActive }) => (isActive ? 'active' : '')}>
            {t('navDashboard')}
          </NavLink>
        )}
        {identity && (
          <NavLink to="/world" className={({ isActive }) => (isActive ? 'active' : '')}>
            {t('navWorld')}
          </NavLink>
        )}
        {identity && (
          <NavLink to="/profile" className={({ isActive }) => (isActive ? 'active' : '')}>
            {t('navProfile')}
          </NavLink>
        )}
        {identity && isKing && (
          <NavLink to="/royal" className={({ isActive }) => (isActive ? 'active' : '')}>
            {t('navRoyal')}
          </NavLink>
        )}
        <NavLink to="/roadmap" className={({ isActive }) => (isActive ? 'active' : '')}>
          {t('navRoadmap')}
        </NavLink>
      </nav>

      <div className="header-actions">
        <div className="lang-toggle" role="group" aria-label="Language">
          <button type="button" className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')}>
            ع
          </button>
          <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>
            EN
          </button>
        </div>
        {identity ? (
          <>
            <span className="signed-in" title={identity.profile.username}>
              {identity.profile.displayName}
            </span>
            <button
              type="button"
              className="btn ghost"
              onClick={async () => {
                await logout();
                if (location.pathname !== '/') navigate('/');
              }}
            >
              {t('logout')}
            </button>
          </>
        ) : (
          <>
            <Link className="btn ghost" to="/login">
              {t('login')}
            </Link>
            <Link className="btn gold" to="/register">
              {t('register')}
            </Link>
          </>
        )}
      </div>
    </header>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { identity, loading } = useAuth();
  const { t } = useI18n();
  if (loading) return <div className="page-loading">{t('loading')}</div>;
  if (!identity) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  const { t } = useI18n();
  return (
    <div className="app-shell">
      <Header />
      <main className="site-main">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />
          <Route
            path="/world"
            element={
              <Protected>
                <World />
              </Protected>
            }
          />
          <Route
            path="/dashboard"
            element={
              <Protected>
                <Dashboard />
              </Protected>
            }
          />
          <Route
            path="/profile"
            element={
              <Protected>
                <ProfilePage />
              </Protected>
            }
          />
          <Route
            path="/royal"
            element={
              <Protected>
                <Royal />
              </Protected>
            }
          />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="*" element={<div className="page-loading">{t('notFound')}</div>} />
        </Routes>
      </main>
      <footer className="site-footer">
        <span>{t('footer')}</span>
        <span className="dot" aria-hidden="true" />
        <span>v0.1.0</span>
      </footer>
    </div>
  );
}
