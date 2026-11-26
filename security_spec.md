# Security Specification & Payload-First TDD (`firestore.rules`)

## 1. Data Invariants
1. **Master Gate & Default Deny**: Unmatched collections and paths must always return `PERMISSION_DENIED`.
2. **Public vs Draft Isolation (`/recommendations/{recommendationId}`)**:
   - Public visitors (`request.auth == null` or non-admin users) may only `get` or `list` recommendations where `resource.data.publishStatus == 'PUBLISHED'`.
   - Unauthenticated or non-admin users cannot read `DRAFT` recommendations (`list` queries without `where('publishStatus', '==', 'PUBLISHED')` fail for non-admins).
   - Only verified Admins (`isAdmin()`) can `create`, `update`, or `delete` recommendations.
3. **PII & Secret Isolation (`/settings/{settingId}`, `/alerts/{alertId}`, `/admins/{adminId}`)**:
   - `/settings/notifications` stores SMTP passwords (`smtpPass`), Telegram Bot Tokens (`telegramBotToken`), and email recipient lists (`emailRecipients`). Access (`get`, `list`, `write`) is strictly restricted to verified Admins (`isAdmin()`).
   - `/alerts/{alertId}` is readable and writable strictly by verified Admins (`isAdmin()`).
   - `/admins/{adminId}` can only be read (`get`) by the matching signed-in user (`request.auth.uid == adminId`) or an existing Admin, and written only by verified Admins.
4. **Bootstrapped Admin & Verified Email**:
   - `isAdmin()` requires `request.auth != null && request.auth.token.email_verified == true` AND either `request.auth.token.email == 'hoangdu612@gmail.com'` or an existing `/admins/$(request.auth.uid)` record.
5. **Validation Blueprint & Boundary Enforcement**:
   - All document IDs (`recommendationId`, `insightId`, `alertId`, `settingId`, `adminId`, `metaId`) must match `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, length `<= 128`).
   - All writes require `incoming().updatedAt == request.time`, strict required/allowed key allowlists (`hasAll` + `hasOnly`), string length bounds, valid enums, and bounded arrays (`priceHistory.size() <= 365`, `deliveries.size() <= 10`, `linkedRecommendationIds.size() <= 20`).
   - `createdAt` is immutable on updates (`incoming().createdAt == existing().createdAt`).
6. **Public vs Draft Isolation (`/marketInsights/{insightId}`)**:
   - Public visitors may only read (`get`/`list`) bulletins where `publishStatus == 'PUBLISHED'`.
   - Every bulletin enforces `dataCutoffTime`, `dataSource`, `dataSessionTag`, positive `vnIndex`/`vn30`, valid scenarios, and valid `scenarioVerification.status` (`UNVERIFIED` | `POSITIVE_HIT` | `NEGATIVE_HIT` | `NEUTRAL`).
7. **Client Portfolio PII & Margin Loan Isolation (`/clientPortfolios/{clientId}`)**:
   - Stores brokerage client names (`fullName`), account numbers (`accountNumber`), mobile/Zalo (`phone`), personal profile PII (`gender`, `birthDate`, `email`, `address`, `openedDate`, `accountStatus`), private advisor notes (`notes`), stock holdings (`holdings`), and margin loan tranches (`marginLoans`).
   - Strictly Admin-only (`get`/`create`/`update`/`delete` require `isAdmin()`, `list` requires `isBootstrappedAdmin()`). Public visitors and non-admin signed-in users are completely denied.
   - Enforces deterministic valid ID (`isValidId`), bounded strings/arrays (`holdings.size() <= 100`, `holdingTickers.size() <= 100`, `marginLoans.size() <= 50`), immutable `id`/`createdAt`, action-based `affectedKeys().hasOnly(...)` on update, and `updatedAt == request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Recommendation Create**: `auth: null`, `create /recommendations/rec-1` -> Denied (`!isAdmin()`).
2. **Non-Admin Draft Read (`get`)**: `auth: visitor@example.com`, `get /recommendations/rec-dgc-draft` (`publishStatus == 'DRAFT'`) -> Denied.
3. **Non-Admin Blanket List Query**: `auth: null`, `list /recommendations` without `where('publishStatus', '==', 'PUBLISHED')` -> Denied.
4. **Unverified Admin Email Spoof**: `auth: { email: 'hoangdu612@gmail.com', email_verified: false }`, `create /recommendations/rec-1` -> Denied (`email_verified != true`).
5. **Public Read of SMTP/Telegram Secrets**: `auth: null`, `get /settings/notifications` -> Denied.
6. **Non-Admin Read of Alert Logs**: `auth: visitor@example.com`, `list /alerts` -> Denied.
7. **Self-Privilege Escalation in `/admins`**: `auth: attackerUid`, `create /admins/attackerUid` with `{ role: 'ADMIN' }` -> Denied.
8. **Shadow/Ghost Field Injection on ClientPortfolio**: Admin `create /clientPortfolios/client-007c000506-01` with extra field `ghostField: true` -> Denied (`keys().hasOnly(...)`).
9. **ID Poisoning (Oversized/Invalid ID)**: Admin `create /clientPortfolios/007C000506.01` (contains dot) -> Denied (`!isValidId`).
10. **Non-Admin PII Read on ClientPortfolio**: `auth: visitor@example.com`, `get /clientPortfolios/client-007c000506-01` or `list /clientPortfolios` -> Denied (`!isAdmin()` / `!isBootstrappedAdmin()`).
11. **Fake Client Timestamp**: Admin `create /clientPortfolios/client-007c000506-01` with `updatedAt: '2026-01-01'` instead of `request.time` -> Denied.
12. **Immutable `createdAt` Tampering**: Admin `update /clientPortfolios/client-007c000506-01` changing `createdAt` -> Denied (`incoming().createdAt == existing().createdAt`).
