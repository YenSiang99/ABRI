# ABRI — User Workflow: Signup & Claim Business

**Source of truth:** backend routes (`backend/src/routes/auth.js`, `backend/src/routes/businesses.js`, `backend/src/routes/admin.js`), claim libraries (`backend/src/lib/businessClaim.js`, `backend/src/lib/claimCode.js`), mailer (`backend/src/lib/mailer.js`), and the registration frontend (`frontend/src/pages/auth/Register.jsx`).

This knowledgebase documents every step a user goes through when signing up or claiming a business on ABRI, and every email the platform generates and sends along the way.

---

## Table of Contents

1. [Overview: Two Entry Doors](#overview-two-entry-doors)
2. [Path A — Bare Signup (no business claim)](#path-a--bare-signup-no-business-claim)
3. [Path B — Claim Business (new user, not logged in)](#path-b--claim-business-new-user-not-logged-in)
4. [Path C — Claim Business (already logged in, bare account)](#path-c--claim-business-already-logged-in-bare-account)
5. [Verification Paths Within a Claim](#verification-paths-within-a-claim)
6. [Post-Claim: SSM Verification & Verified Badge](#post-claim--ssm-verification--verified-badge)
7. [Email Catalogue (all platform-generated emails)](#email-catalogue-all-platform-generated-emails)
8. [Admin Actions & Their Emails](#admin-actions--their-emails)
9. [Resend, Reset & Recovery Flows](#resend-reset--recovery-flows)
10. [State Machine Summary](#state-machine-summary)
11. [Key Files Reference](#key-files-reference)

---

## Overview: Two Entry Doors

A user arrives at ABRI through one of two doors:

| Door | Trigger | What happens |
|------|---------|--------------|
| **Bare signup** | `/register` with no business preselected | Creates an account only. No business is claimed. Email verification gates login. |
| **Claim business** | `/register` with `?business=<id>` or `?name=<invite>` or a card tap (`?card=<token>`) | Creates an account AND submits a claim on a business in one flow. |

Both doors converge on the same registration form (`Register.jsx`) which steps through:

```
Search → Details → Personal → Verify → Submitted
```

---

## Path A — Bare Signup (no business claim)

**Used when:** A user wants an ABRI account but isn't claiming a specific business (yet).

### Step-by-step

| Step | Screen | Action | Backend |
|------|--------|--------|---------|
| 1 | `/register` | User enters email, password (≥8 chars), name, phone, role | `POST /register` |
| 2 | — | Account created with `emailVerified: false` | `prisma.account.create` |
| 3 | Email | **Confirmation email sent** ("Confirm your ABRI account") | `sendAccountConfirmation` → `sendVerificationEmail` |
| 4 | Browser | User clicks the confirm link (`/verify-claim/:token`) | `POST /verify-claim/:token` |
| 5 | — | `emailVerified` set to `true`; session started; user logged in | `startSession` |
| 6 | `/app` | User lands on dashboard (or ClaimHome if no business claimed) | `loadAccountView` |

### Email generated

- **Confirm your ABRI account** — sent immediately after account creation. Link valid 24 hours. If the user never clicks it, login returns `403` ("Please verify your email before logging in").


---

## Path B — Claim Business (new user, not logged in)

**Used when:** A user finds an unclaimed listing (T0) in the directory, or is invited to claim a business, and wants to create an account + claim at the same time.

### Step-by-step

| Step | Screen | User action |
|------|--------|-------------|
| 1 | **Search** | Searches seeded listings by name/category. Can also "Register it manually" (new business not in directory). If arriving from `?business=<id>`, that listing is preselected. If arriving from `?name=<invite>`, skips straight to Details with the name filled in. |
| 2 | **Details** | Confirms business name, category, location, SSM registration number. For manual entry: "Our team will check these details." |
| 3 | **Personal** | Enters full name, email, phone, role (job title), password (or signs up with Google). |
| 4 | **Verify** | Explains what happens next — depends on verification path (see below). |
| 5 | **Submit** | Submits claim via `claimOrRegister(form)` → `POST /claim`. |
| 6 | **Submitted** | "Check your email" screen (or immediate login on Google path). |

### Backend: POST /claim

The route is in `backend/src/routes/businesses.js`. Depending on the circumstances, the claim lands on one of four verification paths (see next section).


---

## Path C — Claim Business (already logged in, bare account)

**Used when:** A user has a bare signup account (no approved business) and claims from inside the app.

### Step-by-step

| Step | Screen | Action |
|------|--------|--------|
| 1 | `/app` | User with `claimStatus !== "approved"` is confined to `ClaimHome` (the claimant home), the directory, and business profiles. |
| 2 | Claim screen | User selects a business (`?business=<id>` preselect carries over) and submits via `POST /businesses/me/claim`. |
| 3 | — | Backend creates/updates the claim. Since the email is already confirmed (bare signup required verification at login), the claim is **approved on the spot** — no new confirmation email is needed. |
| 4 | `/app` | User now has an approved business and sees the full dashboard. |

> Reference: `routes/businesses.js` comment at the claim route: *"A claim from someone already logged in: a claimant whose last claim was rejected (or lost to a rival), or a bare signup that never claimed. Their email is already confirmed, which is all a claim needs since 11 Dec 2026, so it is approved on the spot."*



---

## Verification Paths Within a Claim

When `POST /claim` is submitted, the backend decides the path:

| Path | Condition | What happens | Email? |
|------|-----------|--------------|--------|
| **Google** | `googleCredential` present | Google already proved email ownership. Claim approved immediately, user logged in (`signedIn: true`). | No |
| **Domain match** | Claimant's email domain matches the business's website domain | Account created with `claimStatus: "pending"`. Confirmation email sent. Clicking the link approves the claim and logs in. | Yes — "Confirm your claim on {businessName}" |
| **Claim code** | Listing has a unique email on file; claimant requests a code | 6-digit code emailed to the listing's inbox. Claimant types the code; correct code approves the claim. | Yes — "{code} is your code to claim {businessName} on ABRI" |
| **Admin review** | None of the above (manual entry, no domain match, no claim code) | Account created with `claimStatus: "pending"`. No email sent at claim time. Admin reviews later (1–3 business days). | No (at claim time) |

### Claim code details (`lib/claimCode.js`)

- 6-digit numeric code, TTL 15 minutes.
- Max 5 attempts per code; max 3 sends per account per hour; max 5 sends per business per day.
- Code is sent to the listing's own email (from public register data), masked in the API response (`i***@domain.my`).
- The email tells the recipient who asked, what the code does, and that ignoring it is safe.

### Domain match details (`lib/domainVerification.js`)

- If the claimant's email domain matches the business's `domain` field, the confirmation link also **approves the claim** on click (verification method `email-match`).
- If no domain match, the claim goes to admin review; the confirmation link only verifies the email (verification method `email-confirmed`).



---

## Post-Claim: SSM Verification & Verified Badge

After a claim is approved (`claimStatus: "approved"`, business at `CLAIMED` / L1):

| Step | Action | Timeline |
|------|--------|----------|
| 1 | Claim approved | On email confirm (domain/claim-code paths) or admin approval (manual path) |
| 2 | SSM number copied to business | `claimSsm` moved from Account to Business on approval |
| 3 | Business enters SSM queue | L1 + `ssm` set = in the SSM review queue (`/admin/ssm-reviews`) |
| 4 | Member submits SSM documents | Via `POST /businesses/me/ssm` (document upload) |
| 5 | Admin verifies SSM | `POST /admin/businesses/:id/verify-ssm` → business moves to `SSM_VERIFIED` (L2) |
| 6 | ABRI Verified badge | Displayed on the public business page |

> The Register frontend's Verify step tells the user: *"Our team checks your registration number … before it shows as ABRI Verified. Usually within a couple of business days."*

### Founding programme

While the Founding programme is open (`lib/founding.js`), every claim approval grants **Founding Pro** (free until the programme end date). After it closes, approvals start on **Free**. The `isFoundingMember` flag, once earned, is never revoked.




---

## Email Catalogue (all platform-generated emails)

All emails are sent through `lib/mailer.js` via SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`). If no SMTP is configured, no email is sent — links/codes are shown on screen only in local dev (never in production). Every email is logged in the `MailEvent` table.

| # | Email | Subject | Trigger | Sent by | Link validity |
|---|-------|---------|---------|---------|---------------|
| 1 | **Confirm your ABRI account** | `Confirm your ABRI account` | After bare signup (`POST /register`) | `sendAccountConfirmation` → `sendVerificationEmail` | 24 hours |
| 2 | **Confirm your claim on {business}** | `Confirm your claim on {businessName}` | Claim submitted via domain-match path (`POST /claim`) | `sendVerificationEmail` via `verify-claim` token | Claim TTL |
| 3 | **Confirm your claim on {business}** (resend) | `Confirm your claim on {businessName}` | User requests resend (`POST /resend-verification` with claim token) | `sendVerificationEmail` | Claim TTL |
| 4 | **{code} is your code to claim {business} on ABRI** | `{code} is your code to claim {business.name} on ABRI` | Claimant requests claim code (`sendClaimCode`) | `sendMail` (custom HTML, not `sendVerificationEmail`) | 15 minutes |
| 5 | **Your claim on {business} wasn't approved** | `Your claim on {businessName} wasn't approved` | Admin rejects a pending claim (`POST /admin/claims/:id/reject`) | `emailRejectedClaimant` | N/A (links to `/login`) |
| 6 | **Your claim on {business} has been approved** | `Your claim on {businessName} has been approved` | Admin approves a pending claim whose email is already verified (`POST /admin/claims/:id/approve`) | `sendVerificationEmail` | N/A (links to `/login`) |
| 7 | **Your claim on {business} has been approved** (confirm-first) | `Your claim on {businessName} has been approved` | Admin approves a pending claim whose email is NOT yet verified | `sendVerificationEmail` with `/verify-claim/:token` link | 7 days (`MANUAL_APPROVAL_TOKEN_TTL_MS`) |
| 8 | **Rival claim rejection** | `Your claim on {businessName} wasn't approved` | When one claim is approved, all rival pending claims on the same business are rejected and emailed | `emailRejectedClaimant` (called from `approveClaimAndRejectRivals`) | N/A |
| 9 | **Reset your ABRI password** | `Reset your ABRI password` | Forgot password (`POST /forgot-password`) | `sendVerificationEmail` | 1 hour |

### Email format

Every email uses a shared template (`sendVerificationEmail` in `lib/mailer.js`):
- ABRI header, heading, short message, one CTA button (label derived from the link path: "Confirm my email", "Choose a new password", or "Log in to ABRI")
- Fallback plain-text link if the button doesn't work
- Footer: *"You're receiving this because this email address was used on ABRI (abri.asia), Malaysia's verified business network. If that wasn't you, you can ignore this email. Questions? Just reply."*

### Emails NOT sent

- No email is sent when a claim is approved via Google (instant sign-in).
- No email is sent when a claim is approved via email confirmation (the user just gets logged in).
- No "welcome" or "account created" email beyond the confirmation email.
- No email on SSM verification — the member is notified via an in-app activity event (`ssm_verified`), not email.
- No email on SSM rejection — only an activity event (`ssm_rejected`).
- No email when a claim is revoked by an admin.





---

## Admin Actions & Their Emails

| Admin action | Route | Email sent? | Email |
|--------------|-------|-------------|-------|
| Approve claim (email already verified) | `POST /admin/claims/:accountId/approve` | Yes | "Your claim on {business} has been approved" → link to `/login` |
| Approve claim (email not verified) | `POST /admin/claims/:accountId/approve` + `confirmEmail: true` | Yes | "Your claim on {business} has been approved" → confirm-and-log-in link (7-day TTL) |
| Reject claim | `POST /admin/claims/:accountId/reject` | Yes | "Your claim on {business} wasn't approved" → link to `/login` |
| Approve claim + reject rivals | `approveClaimAndRejectRivals` (internal) | Yes, to each rival | "Your claim on {business} wasn't approved" |
| Verify SSM | `POST /admin/businesses/:id/verify-ssm` | No | In-app activity event only |
| Reject SSM | `POST /admin/businesses/:id/reject-ssm` | No | In-app activity event only |
| Revoke approved claim | `POST /admin/claims/:accountId/revoke` | No | — |




---

## Resend, Reset & Recovery Flows

### Resend verification (`POST /resend-verification`)

Triggered from two places:
1. **Login screen** — after "please verify your email" error. Password is checked first (prevents inbox flooding and email enumeration).
2. **Old confirmation link page** — the token proves inbox access; a new link is sent to the same address.

Behavior:
- If the token has a `claimPayload` (old-style claim link) and no account exists yet → a fresh claim token is minted and the claim confirmation email is re-sent.
- Otherwise → a fresh account confirmation token is minted and the standard confirmation email is re-sent.
- Cooldown: 60 seconds between emails to the same address ("We just sent one. Wait a minute before asking again.").

### Forgot password (`POST /forgot-password`)

- If an account exists for the email → password reset token minted, **reset email sent** (1-hour TTL).
- If no account exists → generic "if an account exists, we've sent a link" response (prevents email enumeration).
- Cooldown: 60 seconds.

### Reset password (`POST /reset-password/:token`)

- Clicking the reset link proves inbox access → sets a new password AND marks `emailVerified: true` (so a reset also unsticks an unconfirmed signup).
- Session started immediately after reset.



---

## State Machine Summary

### Account claim status

```
null (never claimed) ──┐
                       ├─▶ pending ──┬─▶ approved ──┐
                       │             │              ├─▶ SSM queue → SSM_VERIFIED (L2)
                       │             │              └─▶ revoked → deleted, business → T0
                       │             └─▶ rejected ──┬─▶ can claim again from app
                       │                             └─▶ account stays, businessId cleared
                       └─▶ (bare signup, stays null until claim)
```

### Business verification level

```
T0 (Unclaimed) ──▶ T1 (Claimed) ──▶ L2 (SSM_VERIFIED / ABRI Verified)
       ▲              │                    │
       │              │                    └─▶ revoked → back to T1
       │              └─▶ revoked (full unwind) → T0
       └─▶ created by claim (manual entry) → T0 (unclaimed, new business)
```

### Email verification

```
emailVerified: false ──▶ (click confirm link) ──▶ emailVerified: true ──▶ login allowed
       │                                                      │
       └─▶ (reset password) ──────────────────────────────────┘
```




---

## Hub Opportunity Flow — Post & Bid

**Source of truth:** `backend/src/routes/opportunities.js`, `backend/src/lib/activityEvents.js`, `frontend/src/pages/app/opportunities/Opportunities.jsx`, `frontend/src/pages/app/opportunities/OpportunityDetail.jsx`, `frontend/src/lib/api/opportunities.js`.

The Hub Opportunity board is where a business posts a need ("I need a photographer"), other verified businesses reply to bid ("I'd like to work on this"), the poster picks partners from the replies, and picking starts a project whose progress everyone reports on a timeline.

### Prerequisite

Only an account with an **approved claim** on a business can post or reply. Reads need only a session.

```
Business claimed (claimStatus: "approved") ───▶ can post / reply on opportunities
```

### Status Ladder

| Status | Meaning |

**Dialog fields:**
1. **Who do you need?** — Title/headline (max 80 chars), e.g. "Photographer for product photos"
2. **What kind of business is that?** — Category dropdown (from BUSINESS_CATEGORIES), optional "Not sure / any"
3. **What does your business do?** — About line (max 300 chars)
4. **What do you need done?** — Need (max 1200 chars, required)
5. **Budget** (optional, max 40 chars)
6. **When** (optional, max 40 chars)

**Action buttons:**
- **Cancel** — closes dialog, discards draft
- **Post** — submits; toast: "Posted. Businesses that can help will reply here." Then navigates to `/app/opportunities/:id`

**Trigger to another party:** Posting triggers `watched_business_posted` activity event → every business watching the poster's business gets: *"{PosterName} posted an opportunity."*

|--------|---------|
| `open` | Taking replies |
| `in_progress` | Poster has picked partners; project started; no new replies accepted |
| `completed` | Work marked done by the poster |
| `closed` | Poster closed it without picking (or after completion/cancellation) |

### Step 2: View replies (poster only)

On `/app/opportunities/:id`, the poster sees the **Replies** section:

| Element | Meaning |
|---------|---------|
| Reply list | Every reply with business name, category, location, verification badge, message, and timestamp |
| "Select" button (per reply) | Select a pending reply to pick |
| "Selected" button | Deselect |
| **Start project with N partner(s)** / **Add N to the project** | Picks the selected replies |

**Constraints:**
- Cannot reply to your own opportunity
- Cannot pick if status is not `open` or `in_progress`
- Cannot pick a reply that is not `pending` (already picked)
- Max 8 participants total (poster included)
- Picking when no project exists creates the project (poster = owner) and sets status to `in_progress`


---

## User A — Who Posts (the Poster)

### Step 1: Post an opportunity

| Where | Button / Trigger | Action | Backend |
|-------|------------------|--------|---------|
| `/app/opportunities` (board header) | **Post what you need** (`+` icon) | Opens the "Post what you need" dialog | `POST /opportunities` |
| Home page | **Post what you need** (`?post=1`) | Opens the same dialog on arrival | `POST /opportunities` |

### Step 3: Manage the project (poster only, once active)

| Button | Trigger | Action | Notifies |
|--------|---------|--------|----------|
| **Mark complete** | Poster clicks in Project section (active project) | Marks project `completed`, adds "completed" timeline update | `project_completed` → all participants |
| **Cancel project** (⋯ menu) | Poster clicks "Cancel project" or "Close opportunity" | Cancels project (`cancelled`) and closes opportunity (`closed`) | `project_cancelled` → all participants |

### Step 4: Close (poster only, no project yet)

| Button | Trigger | Action |
|--------|---------|--------|
| **Close opportunity** (⋯ menu) | Poster closes an open opportunity with no project | Sets status `closed`, stops taking replies |

---

## User B — Who Bids (the Replier)

| Empty states (Open / My posts tabs) | **Post what you need** button | Opens the dialog | `POST /opportunities` |



---

## Key Files Reference

| File | Purpose |
|------|---------|
| `backend/src/routes/auth.js` | Signup, login, resend, forgot-password, reset-password, verify-claim |

### Step 1: Browse and open an opportunity

| Where | Trigger | Action |
|-------|---------|--------|
| `/app/opportunities` board | Click any opportunity card | Opens `/app/opportunities/:id` detail |
| Board | Filter by category / tab (Open / My posts / My projects) | Narrows the list |

**Board cards show:** status pill, title, preview of detail, category, "Yours" tag (if poster), "You're on the project" / "You replied" tag (if replier), reply count, participant count, posted-by business + verification badge.

### Step 2: Reply (bid)

| Element | Action |
|---------|--------|
| **Interested?** section | Textarea: "Tell them why you're a good fit. Only the poster sees your reply." (max 1000 chars) |
| **I'd like to work on this** button | Submits reply → `POST /opportunities/:id/replies` |

**Constraints:**
- Cannot reply to your own opportunity
- Cannot reply if status is not `open`
- Can only reply once (duplicate → 409 "You've already replied to this opportunity")
- Only the poster sees replies; repliers see only their own

**Trigger to another party:** Replying triggers `opportunity_reply` activity event → sent to the **poster**: *"{ReplierName} replied to your opportunity — they'd like to work with you."*

**After replying:** The "Your reply" section shows the message. If still `pending` and opportunity still `open`, a **Withdraw reply** button appears.

| `backend/src/routes/businesses.js` | POST /claim (claim submission), claim code check |
| `backend/src/routes/admin.js` | Approve/reject/revoke claims, SSM review queue |
| `backend/src/lib/businessClaim.js` | `approveClaimAndRejectRivals`, `emailRejectedClaimant`, `findOrCreateClaimTarget` |
| `backend/src/lib/claimCode.js` | `sendClaimCode`, `checkClaimCode` (6-digit listing-email codes) |
| `backend/src/lib/mailer.js` | `sendVerificationEmail`, `sendMail`, SMTP transport, `devOnlyToken` |
| `frontend/src/pages/auth/Register.jsx` | Registration form: Search → Details → Personal → Verify → Submitted |



### Step 3: Withdraw your reply (replier only, while pending)

| Button | Trigger | Action |
|--------|---------|--------|
| **Withdraw reply** | Replier clicks while their reply is `pending` and opportunity is `open` | Deletes the reply → `DELETE /opportunities/:id/reply` |

Cannot withdraw a `picked` reply ("A picked reply can't be withdrawn.").

### Step 4: Be picked (replier → partner)

When the poster picks the replier's reply:
- Reply status → `picked`
- Replier becomes a `partner` participant in the project
- Project status → `active` (if first pick) or adds to existing project

**Trigger to another party:** Picking triggers `opportunity_picked` activity event → sent to each picked business: *"{PosterName} picked you for their opportunity. The project has started."*

### Step 5: Participate in the project (partner)

| Element | Action | Notifies |
|---------|--------|----------|
| **Post update** button | Partner posts a progress update (max 2000 chars) → `POST /opportunities/:id/updates` | `project_update` → all other participants |
| Timeline | Reads progress updates from all participants | — |

**Constraint:** Only project participants can post updates or see the timeline. Others see: "Only the businesses on this project can see its progress."


---

### Activity Notifications (triggers to another party)

All opportunity/project notifications are in-app activity events (not emails). Each is stored on the recipient business's activity feed and shown in the dashboard/notification area.

| Triggered by | Activity type | Recipient | Message |
|--------------|---------------|-----------|---------|
| Poster posts an opportunity | `watched_business_posted` | Businesses watching the poster | "{Poster} posted an opportunity." |
| Replier bids on an opportunity | `opportunity_reply` | The poster | "{Replier} replied to your opportunity — they'd like to work with you." |
| Poster picks a partner | `opportunity_picked` | Each picked business | "{Poster} picked you for their opportunity. The project has started." |
| Partner posts a project update | `project_update` | All other participants | "{Partner} posted a progress update on your project." |
| Poster marks complete | `project_completed` | All participants | "{Poster} marked your project complete." |
| Poster cancels project | `project_cancelled` | All participants | "{Poster} cancelled your project." |

> **No email is sent for any opportunity action.** All notifications are in-app activity events only. See `backend/src/lib/activityEvents.js` for message templates.

---

### API Reference (opportunities)

| Endpoint | Method | Actor | Purpose |
|----------|--------|-------|---------|
| `POST /opportunities` | POST | Poster (approved claim) | Create an opportunity |
| `GET /opportunities` | GET | Any session | List board (`?view=open\|mine\|working`, `?category=`) |
| `GET /opportunities/:id` | GET | Any session | Detail view (filtered by viewer role) |
| `POST /opportunities/:id/replies` | POST | Replier (approved claim, not poster, status open) | Bid / reply |
| `DELETE /opportunities/:id/reply` | DELETE | Replier (own pending reply) | Withdraw reply |
| `POST /opportunities/:id/pick` | POST | Poster only | Pick partners → starts project |
| `POST /opportunities/:id/updates` | POST | Project participant | Post progress update |
| `POST /opportunities/:id/complete` | POST | Poster only | Mark project complete |
| `POST /opportunities/:id/close` | POST | Poster only | Close opportunity / cancel project |
