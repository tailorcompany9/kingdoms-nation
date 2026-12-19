import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, MetaResponse } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

export default function Landing() {
  const { t, pick, lang } = useI18n();
  const { identity } = useAuth();
  const [meta, setMeta] = useState<MetaResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .meta()
      .then(setMeta)
      .catch(() => setError(t('error_generic')));
  }, [t]);

  const nation = meta?.nation;
  const stats = meta?.stats;

  return (
    <div className="landing">
      <section className="hero">
        <span className="kicker">{t('heroKicker')}</span>
        <h1>
          {nation ? pick(nation.nameAr, nation.nameEn) : t('brand')}
          <span className="hero-sub">{t('heroTitle')}</span>
        </h1>
        <p className="hero-text">{t('heroText')}</p>
        <div className="hero-actions">
          {identity ? (
            <>
              <Link className="btn gold lg" to="/world">
                {t('enterWorld')}
              </Link>
              <Link className="btn ghost lg" to="/dashboard">
                {t('ctaDashboard')}
              </Link>
            </>
          ) : (
            <>
              <Link className="btn gold lg" to="/register">
                {t('ctaStart')}
              </Link>
              <Link className="btn ghost lg" to="/login">
                {t('login')}
              </Link>
            </>
          )}
        </div>
        {nation && (
          <div className="hero-meta">
            <span>
              {t('capital')}: <strong>{pick(
                meta?.cities.find((c) => c.code === nation.capitalCityCode)?.nameAr ?? '—',
                meta?.cities.find((c) => c.code === nation.capitalCityCode)?.nameEn ?? '—',
              )}</strong>
            </span>
            <span>
              {t('currency')}: <strong>{pick(nation.currency.nameAr, nation.currency.nameEn)}</strong>
            </span>
            <span>
              {t('founded')}:{' '}
              <strong>
                {new Date(nation.foundedAt).toLocaleDateString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </strong>
            </span>
          </div>
        )}
      </section>

      {error && <div className="alert">{error}</div>}

      {stats && (
        <section className="stats-strip" aria-label="State numbers">
          <Stat value={stats.citizens} label={t('statCitizens')} />
          <Stat value={meta?.cities.length ?? 0} label={t('statCities')} />
          <Stat value={stats.landParcels} label={t('statLand')} />
          <Stat value={stats.companies} label={t('statCompanies')} />
          <Stat value={stats.moneyInCirculation.toLocaleString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB')} label={t('statMoney')} />
        </section>
      )}

      <section className="cards">
        <article className="card">
          <h3>{t('cardIdentityTitle')}</h3>
          <p>{t('cardIdentityText')}</p>
        </article>
        <article className="card">
          <h3>{t('cardDbTitle')}</h3>
          <p>{t('cardDbText')}</p>
        </article>
        <article className="card">
          <h3>{t('cardMapTitle')}</h3>
          <p>{t('cardMapText')}</p>
        </article>
      </section>

      <section className="panel">
        <h2>{t('whatWorks')}</h2>
        <p className="muted">{t('whatWorksText')}</p>
        <div className="next-phase">
          <span className="badge">{t('nextPhase')}</span>
          <p>{t('nextPhaseText')}</p>
        </div>
      </section>

      {meta && (
        <section className="panel">
          <h2>{t('statCities')}</h2>
          <ul className="city-list">
            {meta.cities.map((city) => (
              <li key={city.code}>
                <span className="city-name">{pick(city.nameAr, city.nameEn)}</span>
                <span className="city-kind">
                  {city.isCapital ? t('capital') : city.kind === 'town' ? t('kindTown') : t('kindCity')}
                </span>
                <span className="city-pop">
                  {city.population.toLocaleString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
