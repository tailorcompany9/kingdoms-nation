import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

type Lang = 'ar' | 'en';

const dict = {
  ar: {
    brand: 'كينجدومز',
    brandSub: 'دولة حيّة تُبنى من الصفر',
    navHome: 'الرئيسية',
    navDashboard: 'لوحة المواطن',
    navProfile: 'ملفي',
    navRoyal: 'لوحة الملك',
    navRoadmap: 'المراحل',
    login: 'دخول',
    register: 'إنشاء حساب',
    logout: 'خروج',
    heroKicker: 'المرحلة الأولى — تأسيس الدولة',
    heroTitle: 'دولة افتراضية حيّة، يبنيها مواطنوها',
    heroText:
      'كينجدومز ليست لعبة أرقام على الشاشة. أرض تُشترى وتُبنى، شركات تُؤسَّس وتُوظّف، بنك يحرّك المال، حكومة تضع القوانين، ومحاكاة لا تتوقف عندما تخرج.',
    ctaStart: 'أسّس مواطنتك',
    ctaDashboard: 'ادخل لوحة المواطن',
    statCitizens: 'مواطن مسجّل',
    statCities: 'مدينة',
    statLand: 'قطعة أرض',
    statCompanies: 'شركة',
    statMoney: 'دينار متداول',
    statSimEvents: 'حدث محاكاة',
    founded: 'تاريخ التأسيس',
    currency: 'العملة',
    capital: 'العاصمة',
    whatWorks: 'ما يعمل فعلًا الآن',
    whatWorksText:
      'التسجيل والدخول والجلسات محفوظة في قاعدة بيانات على السيرفر، وكل حساب يملك ملفًا شخصيًا ورصيدًا وحسابًا بنكيًا وسجلًا للعمليات. لا شيء من هذا مخزّن في المتصفح.',
    cardIdentityTitle: 'هوية وحساب',
    cardIdentityText: 'كلمات المرور مشفّرة، الجلسات على السيرفر، وتسجيل الدخول يتحقق من الصلاحيات في كل طلب.',
    cardDbTitle: 'قاعدة بيانات واحدة للحقيقة',
    cardDbText: 'المال والملكيات والوظائف والأراضي كلها في Postgres، وأي حركة مالية تمر في معاملة واحدة لا تتجزأ.',
    cardMapTitle: 'الأساس للمراحل القادمة',
    cardMapText: 'جداول المدن والأحياء والأراضي والعقارات والشركات والوزارات جاهزة، وكل مرحلة تبني فوقها.',
    loginTitle: 'دخول المواطنين',
    loginSubtitle: 'باسم المستخدم أو البريد الإلكتروني',
    identifier: 'اسم المستخدم أو البريد',
    password: 'كلمة المرور',
    registerTitle: 'تأسيس مواطنة',
    registerSubtitle: 'خطوة واحدة تفصلك عن دولة تبدأ من الصفر',
    displayName: 'الاسم في الدولة',
    username: 'اسم المستخدم',
    email: 'البريد الإلكتروني',
    city: 'مدينتك',
    kindCity: 'مدينة',
    kindTown: 'بلدة',
    submitLogin: 'دخول',
    submitRegister: 'إنشاء الحساب',
    haveAccount: 'عندك حساب؟',
    noAccount: 'مش عندك حساب؟',
    welcome: 'أهلًا بك',
    dashboardTitle: 'لوحة المواطن',
    wallet: 'الحساب البنكي',
    balance: 'الرصيد',
    accountNo: 'رقم الحساب',
    joined: 'تاريخ الانضمام',
    roles: 'الصفة في الدولة',
    counters: 'الممتلكات',
    properties: 'عقارات',
    companies: 'شركات',
    employments: 'وظائف',
    recentActivity: 'آخر عمليات حسابك',
    noActivity: 'لا توجد عمليات بعد',
    profileTitle: 'ملفي الشخصي',
    save: 'حفظ',
    saved: 'تم الحفظ',
    bio: 'نبذة',
    language: 'اللغة',
    changePassword: 'تغيير كلمة المرور',
    currentPassword: 'كلمة المرور الحالية',
    newPassword: 'كلمة المرور الجديدة',
    royalTitle: 'لوحة الملك',
    royalLocked: 'هذه اللوحة مقصورة على الملك. الصلاحية تُفحص في السيرفر قبل إرسال أي بيانات.',
    royalLockedNote: 'لوحة الملك محمية بصلاحية royal.view. الحساب الحالي لا يملكها.',
    treasury: 'خزينة الدولة',
    ministries: 'الوزارات',
    ministry: 'الوزارة',
    budget: 'الميزانية',
    status: 'الحالة',
    roadmapTitle: 'مراحل بناء الدولة',
    roadmapSubtitle: 'خمس عشرة مرحلة. لا ننتقل لمرحلة قبل اختبار اللي قبلها.',
    phaseDone: 'مكتملة',
    phaseNow: 'قيد التنفيذ',
    phaseNext: 'بعد كده',
    nextPhase: 'المرحلة القادمة',
    nextPhaseText: 'قاعدة البيانات والخادم والمصادقة: تسجيل ودخول وصلاحيات وجلسات على السيرفر.',
    error_generic: 'حدث خطأ. جرّب تاني.',
    error_invalid_credentials: 'بيانات الدخول غير صحيحة.',
    error_username_taken: 'اسم المستخدم محجوز.',
    error_email_taken: 'البريد مستخدم بالفعل.',
    error_invalid_username: 'اسم المستخدم 3 إلى 24 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية.',
    error_invalid_email: 'البريد الإلكتروني غير صحيح.',
    error_invalid_display_name: 'اكتب اسمًا بين حرفين و48 حرفًا.',
    error_invalid_city: 'اختر مدينة.',
    error_weak_password: 'كلمة المرور لازم 10 أحرف على الأقل وفيها حرف ورقم.',
    error_password_too_common: 'كلمة المرور شائعة جدًا.',
    error_current_password_wrong: 'كلمة المرور الحالية غير صحيحة.',
    error_account_locked: 'الحساب مقفول مؤقتًا بعد محاولات كثيرة.',
    error_rate_limited: 'محاولات كتير. استنى دقيقة.',
    error_bio_too_long: 'النبذة أطول من المسموح.',
    requiredAuth: 'لازم تسجل دخول الأول.',
    loading: 'جارٍ التحميل…',
    footer: 'كينجدومز — المرحلة ١: الهوية والحسابات وقاعدة البيانات',
    notFound: 'الصفحة غير موجودة',
  },
  en: {
    brand: 'KINGDOMS',
    brandSub: 'A living state, built from nothing',
    navHome: 'Home',
    navDashboard: 'Citizen dashboard',
    navProfile: 'My profile',
    navRoyal: 'Royal dashboard',
    navRoadmap: 'Phases',
    login: 'Sign in',
    register: 'Create account',
    logout: 'Sign out',
    heroKicker: 'Phase 1 — Founding the state',
    heroTitle: 'A living virtual state, built by its citizens',
    heroText:
      'KINGDOMS is not a spreadsheet of numbers. Land is bought and built on, companies hire, a bank moves money, a government writes laws, and the simulation keeps running when you log out.',
    ctaStart: 'Claim your citizenship',
    ctaDashboard: 'Open your dashboard',
    statCitizens: 'registered citizens',
    statCities: 'cities',
    statLand: 'land parcels',
    statCompanies: 'companies',
    statMoney: 'dinars in circulation',
    statSimEvents: 'simulation events',
    founded: 'Founded',
    currency: 'Currency',
    capital: 'Capital',
    whatWorks: 'What actually works today',
    whatWorksText:
      'Registration, sign-in and sessions live in a server database. Every account owns a profile, a wallet, a bank account and an audit trail. None of it is kept in the browser.',
    cardIdentityTitle: 'Identity and accounts',
    cardIdentityText: 'Passwords are hashed, sessions are server-side, and every request re-checks permissions in the database.',
    cardDbTitle: 'One database as the truth',
    cardDbText: 'Money, property, jobs and land live in Postgres, and every money movement runs in a single atomic transaction.',
    cardMapTitle: 'The base for later phases',
    cardMapText: 'Cities, districts, land, property, companies and ministries are modelled, and each phase builds on them.',
    loginTitle: 'Citizen sign-in',
    loginSubtitle: 'Use your username or email',
    identifier: 'Username or email',
    password: 'Password',
    registerTitle: 'Claim citizenship',
    registerSubtitle: 'One step from a state that starts from zero',
    displayName: 'Name in the state',
    username: 'Username',
    email: 'Email',
    city: 'Your city',
    kindCity: 'city',
    kindTown: 'town',
    submitLogin: 'Sign in',
    submitRegister: 'Create account',
    haveAccount: 'Already have an account?',
    noAccount: 'No account yet?',
    welcome: 'Welcome',
    dashboardTitle: 'Citizen dashboard',
    wallet: 'Bank account',
    balance: 'Balance',
    accountNo: 'Account number',
    joined: 'Joined',
    roles: 'Standing in the state',
    counters: 'Holdings',
    properties: 'properties',
    companies: 'companies',
    employments: 'jobs',
    recentActivity: 'Recent account activity',
    noActivity: 'No activity yet',
    profileTitle: 'My profile',
    save: 'Save',
    saved: 'Saved',
    bio: 'About',
    language: 'Language',
    changePassword: 'Change password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    royalTitle: 'Royal dashboard',
    royalLocked: 'This dashboard belongs to the King. Access is checked on the server before any data is sent.',
    royalLockedNote: 'The royal dashboard requires the royal.view permission. This account does not have it.',
    treasury: 'State treasury',
    ministries: 'Ministries',
    ministry: 'Ministry',
    budget: 'Budget',
    status: 'Status',
    roadmapTitle: 'Phases of building the state',
    roadmapSubtitle: 'Fifteen phases. No phase starts before the previous one is tested.',
    phaseDone: 'Done',
    phaseNow: 'In progress',
    phaseNext: 'Later',
    nextPhase: 'Next phase',
    nextPhaseText: 'Database, server and authentication: registration, sign-in, permissions and server-side sessions.',
    error_generic: 'Something went wrong. Try again.',
    error_invalid_credentials: 'Those credentials are not correct.',
    error_username_taken: 'That username is taken.',
    error_email_taken: 'That email is already in use.',
    error_invalid_username: 'Username must be 3-24 letters, digits or underscores.',
    error_invalid_email: 'That email is not valid.',
    error_invalid_display_name: 'Enter a name between 2 and 48 characters.',
    error_invalid_city: 'Choose a city.',
    error_weak_password: 'Use at least 10 characters with a letter and a digit.',
    error_password_too_common: 'That password is too common.',
    error_current_password_wrong: 'Current password is not correct.',
    error_account_locked: 'Account temporarily locked after too many attempts.',
    error_rate_limited: 'Too many attempts. Wait a minute.',
    error_bio_too_long: 'That bio is too long.',
    requiredAuth: 'Please sign in first.',
    loading: 'Loading…',
    footer: 'KINGDOMS — Phase 1: identity, accounts and the database',
    notFound: 'Page not found',
  },
} as const;

export type Dict = typeof dict.ar;

type I18nValue = {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  t: (key: keyof Dict) => string;
  setLang: (lang: Lang) => void;
  pick: (ar: string, en: string) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = localStorage.getItem('kingdoms_lang');
    return stored === 'en' ? 'en' : 'ar';
  });

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('kingdoms_lang', lang);
  }, [lang]);

  const value = useMemo<I18nValue>(
    () => ({
      lang,
      dir: lang === 'ar' ? 'rtl' : 'ltr',
      t: (key) => dict[lang][key] ?? String(key),
      setLang: setLangState,
      pick: (ar, en) => (lang === 'ar' ? ar : en),
    }),
    [lang],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

export function useErrorMessage() {
  const { t } = useI18n();
  return (code: string | undefined) => {
    if (!code) return t('error_generic');
    const key = `error_${code}` as keyof Dict;
    const message = dict.ar[key] ? t(key) : null;
    return message || t('error_generic');
  };
}
