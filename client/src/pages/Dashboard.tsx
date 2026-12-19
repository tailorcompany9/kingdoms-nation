import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, AuditEntry } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';

export default function Dashboard() {
  const { t, pick, lang } = useI18n();
  const { identity } = useAuth();
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .audit()
      .then((res) => setAudit(res.entries))
      .catch(() => setError(t('error_generic')));
  }, [t]);

  if (!identity) return null;
  const { profile, roles } = identity;

  const money = (value: number) =>
    value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="dashboard">
      <header className="page-head">
        <h1>
          {t('welcome')}, {profile.displayName}
        </h1>
        <p className="muted">
          {profile.city ? `${pick(profile.city.nameAr, profile.city.nameEn)} · ` : ''}
          {t('joined')} {new Date(profile.joinedAt).toLocaleDateString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB')}
        </p>
      </header>

      {error && <div className="alert">{error}</div>}

      <section className="grid-2">
        <article className="card">
          <h3>{t('wallet')}</h3>
          <p className="balance">
            {profile.wallet ? money(profile.wallet.balance) : '0.00'} <small>{profile.wallet?.currency ?? 'KGD'}</small>
          </p>
          <p className="muted mono" dir="ltr">
            {profile.wallet?.accountNo ?? '—'}
          </p>
        </article>

        <article className="card">
          <h3>{t('roles')}</h3>
          <ul className="role-list">
            {roles.map((role) => (
              <li key={role.code}>
                <span className="badge">{pick(role.nameAr, role.nameEn)}</span>
              </li>
            ))}
          </ul>
        </article>

        <article className="card">
          <h3>{t('counters')}</h3>
          <div className="counters">
            <div>
              <strong>{profile.counters.properties}</strong>
              <span>{t('properties')}</span>
            </div>
            <div>
              <strong>{profile.counters.companies}</strong>
              <span>{t('companies')}</span>
            </div>
            <div>
              <strong>{profile.counters.employments}</strong>
              <span>{t('employments')}</span>
            </div>
          </div>
        </article>

        <article className="card">
          <h3>{t('recentActivity')}</h3>
          {audit.length === 0 ? (
            <p className="muted">{t('noActivity')}</p>
          ) : (
            <ul className="audit-list">
              {audit.slice(0, 6).map((entry) => (
                <li key={entry.id}>
                  <span className="mono">{entry.action}</span>
                  <span className="muted">
                    {new Date(entry.created_at).toLocaleString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      <section className="panel">
        <div className="next-phase">
          <span className="badge">{t('nextPhase')}</span>
          <p>{t('nextPhaseText')}</p>
        </div>
        <div className="hero-actions">
          <Link className="btn gold" to="/world">
            {t('enterWorld')}
          </Link>
          <Link className="btn ghost" to="/profile">
            {t('navProfile')}
          </Link>
          <Link className="btn ghost" to="/roadmap">
            {t('navRoadmap')}
          </Link>
        </div>
      </section>
    </div>
  );
}
