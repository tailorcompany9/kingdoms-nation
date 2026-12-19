export type ApiError = { code: string; details?: unknown };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const err: ApiError = data?.error || { code: `http_${res.status}` };
    throw err;
  }
  return data as T;
}

export const api = {
  meta: () => request<MetaResponse>('/meta'),
  me: () => request<Identity>('/auth/me'),
  register: (body: RegisterBody) => request<Identity>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { identifier: string; password: string }) =>
    request<Identity | MfaChallenge>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  mfaEnroll: (challenge: string) =>
    request<{ secret: string; otpauthUrl: string; qrDataUrl: string }>('/auth/mfa/enroll', {
      method: 'POST',
      body: JSON.stringify({ challenge }),
    }),
  mfaConfirm: (challenge: string, code: string) =>
    request<Identity & { recoveryCodes: string[] }>('/auth/mfa/enroll/confirm', {
      method: 'POST',
      body: JSON.stringify({ challenge, code }),
    }),
  mfaVerify: (challenge: string, code: string) =>
    request<Identity>('/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ challenge, code }) }),
  claimThrone: (claimCode: string) =>
    request<{ ok: boolean }>('/royal/claim', { method: 'POST', body: JSON.stringify({ claimCode }) }),
  logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
  profile: () => request<Profile>('/profile'),
  updateProfile: (body: Partial<Pick<Profile, 'displayName' | 'bio' | 'locale'> & { cityCode: string }>) =>
    request<Profile>('/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/profile/password', { method: 'POST', body: JSON.stringify(body) }),
  audit: () => request<{ entries: AuditEntry[] }>('/profile/audit'),
  royalSummary: () => request<RoyalSummary>('/royal/summary'),
};

export type RegisterBody = {
  username: string;
  email: string;
  password: string;
  displayName: string;
  cityCode: string;
  locale: string;
};

export type Profile = {
  id: string;
  username: string;
  email: string;
  displayName: string;
  bio: string | null;
  locale: 'ar' | 'en';
  city: { code: string; nameAr: string; nameEn: string; kind: string } | null;
  joinedAt: string;
  lastLoginAt: string | null;
  reputation: number;
  wallet: { accountNo: string; balance: number; currency: string } | null;
  counters: { properties: number; companies: number; employments: number };
};

export type MfaChallenge = { mfa: 'enroll_required' | 'code_required'; challenge: string };

export type Role = { code: string; nameAr: string; nameEn: string; rank: number };
export type Identity = { profile: Profile; roles: Role[]; permissions: string[] };

export type City = {
  code: string;
  nameAr: string;
  nameEn: string;
  kind: string;
  population: number;
  areaKm2: number;
  budget: number;
  isCapital: boolean;
};

export type MetaResponse = {
  nation: {
    nameAr: string;
    nameEn: string;
    mottoAr: string;
    mottoEn: string;
    foundedAt: string;
    currency: { code: string; nameAr: string; nameEn: string };
    capitalCityCode: string;
    hasMonarch: boolean;
  };
  cities: City[];
  roles: Role[];
  stats: {
    citizens: number;
    properties: number;
    companies: number;
    landParcels: number;
    simEvents: number;
    moneyInCirculation: number;
  };
  build: { phase: number; label: string };
};

export type AuditEntry = {
  id: number;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type RoyalSummary = {
  treasury: { accountNo: string; balance: number; currency: string } | null;
  counts: {
    citizens: number;
    land_parcels: number;
    properties: number;
    companies: number;
    employments: number;
  };
  ministries: { code: string; nameAr: string; nameEn: string; budget: number; status: string }[];
  recentAudit: { action: string; created_at: string; username: string | null }[];
};
