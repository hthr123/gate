-- Watchpost Phase 1.2.1: enforce a single default currency per company.
CREATE UNIQUE INDEX IF NOT EXISTS company_currencies_one_default_idx
  ON company_currencies (company_id)
  WHERE is_default = true;
