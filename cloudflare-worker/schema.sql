-- KEIOL License & Private Release Management Schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS licenses (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_norm TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  key_hint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  max_devices INTEGER NOT NULL DEFAULT 1,
  bound_device_id TEXT,
  bound_device_pubkey TEXT,
  bound_device_name TEXT,
  bound_platform TEXT,
  bound_app_version TEXT,
  note TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  activated_at INTEGER,
  last_seen_at INTEGER,
  expires_at INTEGER,
  revoked_at INTEGER,
  revoke_reason TEXT
);

CREATE INDEX IF NOT EXISTS idx_licenses_username_norm ON licenses(username_norm);
CREATE INDEX IF NOT EXISTS idx_licenses_status ON licenses(status);
CREATE INDEX IF NOT EXISTS idx_licenses_bound_device ON licenses(bound_device_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  username TEXT,
  license_id TEXT,
  device_id TEXT,
  ip_hash TEXT,
  detail TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_username ON audit_logs(username);

CREATE TABLE IF NOT EXISTS rate_limits (
  rate_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_releases (
  platform TEXT PRIMARY KEY CHECK (platform IN ('desktop', 'mobile')),
  version TEXT NOT NULL,
  min_supported_version TEXT NOT NULL,
  force_update INTEGER NOT NULL DEFAULT 0,
  force_update_message TEXT DEFAULT '',
  changelog TEXT DEFAULT '',
  release_date TEXT NOT NULL,
  asset_filename TEXT NOT NULL,
  r2_key TEXT DEFAULT '',
  github_tag TEXT DEFAULT '',
  updated_at INTEGER NOT NULL
);

-- Seed initial release metadata (editable anytime from /admin panel)
INSERT OR IGNORE INTO app_releases (
  platform, version, min_supported_version, force_update, force_update_message,
  changelog, release_date, asset_filename, r2_key, github_tag, updated_at
) VALUES (
  'desktop',
  '2.4.0',
  '2.4.0',
  0,
  'Pembaruan wajib diperlukan untuk mengaktifkan sistem lisensi KEIOL.',
  '- Sistem lisensi perangkat tunggal (max 1 perangkat per key) dengan verifikasi kriptografis.\n- Pembaruan aplikasi melalui server privat Cloudflare.',
  '2026-12-09',
  'KEIOL-Setup-2.4.0.exe',
  'desktop/KEIOL-Setup-2.4.0.exe',
  'v2.4.0',
  0
);

INSERT OR IGNORE INTO app_releases (
  platform, version, min_supported_version, force_update, force_update_message,
  changelog, release_date, asset_filename, r2_key, github_tag, updated_at
) VALUES (
  'mobile',
  '1.0.0',
  '1.0.0',
  0,
  'Pembaruan wajib diperlukan untuk mengaktifkan sistem lisensi KEIOL Mobile.',
  '- Sistem lisensi perangkat tunggal (max 1 perangkat per key) dengan hardware binding Android.\n- Pengecekan pembaruan privat melalui web resmi KEIOL.',
  '2026-12-09',
  'KEIOL-Mobile-1.0.0.apk',
  'mobile/KEIOL-Mobile-1.0.0.apk',
  'v2.4.0',
  0
);
