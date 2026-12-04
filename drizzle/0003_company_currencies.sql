-- Watchpost Phase 1.2: configurable company currencies.
CREATE TABLE IF NOT EXISTS company_currencies (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  currency_code text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS company_currencies_company_code_idx
  ON company_currencies (company_id, currency_code);

-- Existing companies retain their configured default and gain it as their
-- initial enabled currency; no existing financial records are rewritten.
INSERT INTO company_currencies (company_id, currency_code, is_enabled, is_default)
SELECT id, default_currency, true, true FROM companies
ON CONFLICT (company_id, currency_code) DO NOTHING;
