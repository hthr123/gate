# Watchpost organisation management

## Initial company setup

1. Sign in with the Firebase account that should own the security company.
2. Open **Organisation** in the management portal.
3. Create the security company. The signed-in account is assigned the initial `company_owner` membership.
4. Select the company and configure its enabled currencies and default currency.
5. Add each client organisation under that company.
6. Use **Edit Sites** in the left navigation to create the monitored sites. Authenticated site creation starts with no fabricated guards, checkpoints, sensors or shifts.
7. Return to **Organisation**, review the company site list and assign each owned site to the correct client.

## Current access boundary

- Company membership controls access to company and client administration and currency configuration.
- Site assignment currently links a site owned by the signed-in account to a client in the same company.
- Operational records remain owner-scoped. Company membership alone does not grant access to another user's guards, checkpoints, incidents, shifts, visitor records, armory records or reports.
- Do not treat the current company/client setup as a complete employee invitation or client-portal workflow. Site-level user assignments and company-wide operational permissions are a later security phase.

## Currency configuration

- Choose one or more enabled currencies for the company.
- Exactly one enabled currency is the default.
- The supported currency list currently includes USD, ZWG, ZAR, BWP, GBP and EUR in the portal. The API accepts three-letter currency codes for future configuration.
- Existing companies migrated from the earlier schema start with their existing default currency enabled.
