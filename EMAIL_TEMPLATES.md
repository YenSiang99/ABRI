# Email Template System

This document describes the centralized email template system for ABRI.

## Overview

All email templates are now centralized in `backend/src/templates/emails/index.js`. This consolidation provides:

- **Single source of truth** for all email templates
- **Admin panel** to view and preview templates with dummy data
- **Unified template rendering** with variable substitution
- **Easy maintenance** as email copy changes

## Architecture

### Files

- **`backend/src/templates/emails/index.js`** - Template definitions and rendering functions
- **`backend/src/lib/mailer.js`** - Email sending with SMTP, now includes template lookup
- **`backend/src/routes/emailTemplates.js`** - Admin API endpoints for template management
- **`frontend/src/pages/admin/AdminEmailTemplates.jsx`** - Admin panel UI
- **`frontend/src/pages/admin/AdminEmailTemplates.module.css`** - Admin panel styles

### API Endpoints

All endpoints require admin authentication.

#### `GET /api/admin/email-templates`

List all available email templates.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "confirm_account",
      "name": "Confirm your ABRI account",
      "subject": "Confirm your ABRI account",
      "description": "Sent after bare signup (POST /register)",
      "variables": [],
      "type": "link"
    },
    {
      "id": "confirm_claim",
      "name": "Confirm your claim on {businessName}",
      "subject": "Confirm your claim on {businessName}",
      "description": "Sent when user claims via domain match (POST /claim)",
      "variables": ["businessName"],
      "type": "link"
    },
    ...
  ]
}
```

#### `GET /api/admin/email-templates/:templateId`

Get a specific template with preview rendered using dummy data.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "confirm_claim",
    "name": "Confirm your claim on {businessName}",
    "subject": "Confirm your claim on {businessName}",
    "heading": "Confirm your claim",
    "message": "Confirm your email to claim {businessName} on ABRI...",
    "description": "Sent when user claims via domain match (POST /claim)",
    "variables": ["businessName"],
    "type": "link",
    "preview": {
      "subject": "Confirm your claim on Acme Corporation",
      "heading": "Confirm your claim",
      "message": "Confirm your email to claim Acme Corporation on ABRI...",
      "dummyData": {
        "businessName": "Acme Corporation"
      }
    }
  }
}
```

#### `POST /api/admin/email-templates/:templateId/preview`

Preview a template with custom variables.

**Request:**
```json
{
  "variables": {
    "businessName": "My Custom Business"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "confirm_claim",
    "name": "Confirm your claim on {businessName}",
    "preview": {
      "subject": "Confirm your claim on My Custom Business",
      "heading": "Confirm your claim",
      "message": "Confirm your email to claim My Custom Business on ABRI...",
      "variables": {
        "businessName": "My Custom Business"
      }
    }
  }
}
```

## Template Definitions

All templates are defined in `EMAIL_TEMPLATES` object in `backend/src/templates/emails/index.js`.

### Template Structure

```javascript
{
  id: "template_id",
  name: "Display name with optional {variables}",
  subject: "Email subject with optional {variables}",
  heading: "Email heading (plain text)",
  message: "Email message (plain text, can have {variables})",
  description: "Where and why this email is sent",
  variables: ["var1", "var2"],  // List of variable names used in subject/heading/message
  type: "link" | "code"  // "link" for button, "code" for inline code
}
```

### Available Templates

1. **CONFIRM_ACCOUNT** - After signup (no business claimed)
   - Variables: none
   - Trigger: `sendAccountConfirmation()` in `backend/src/routes/auth.js`

2. **CONFIRM_CLAIM** - Claim via domain match
   - Variables: `businessName`
   - Trigger: Claim route when domain matches

3. **CONFIRM_CLAIM_RESEND** - Resend claim verification
   - Variables: `businessName`
   - Trigger: `POST /resend-verification`

4. **CLAIM_CODE** - 6-digit claim code
   - Variables: `code`, `businessName`
   - Trigger: Claim code request (email domain match method)

5. **CLAIM_REJECTED** - Admin rejects claim
   - Variables: `businessName`
   - Trigger: Admin rejects claim

6. **CLAIM_APPROVED** - Admin approves claim (email verified)
   - Variables: `businessName`
   - Trigger: Admin approves verified claim

7. **CLAIM_APPROVED_CONFIRM_EMAIL** - Admin approves, needs email verification
   - Variables: `businessName`
   - Trigger: Admin approves unverified claim with `confirmEmail: true`

8. **RESET_PASSWORD** - Forgot password flow
   - Variables: none
   - Trigger: `POST /forgot-password`

## Using Templates in Code

### Sending with Template ID

Instead of manually specifying subject, heading, and message:

```javascript
// Before: manual template
await sendVerificationEmail({
  to: email,
  subject: "Confirm your ABRI account",
  heading: "Confirm your account",
  message: "Click below to verify your email and log in.",
  link: verificationLink,
});

// After: template-based
await sendTemplatedEmail({
  to: email,
  templateId: "confirm_account",
  link: verificationLink,
});

// With variables
await sendTemplatedEmail({
  to: email,
  templateId: "confirm_claim",
  variables: { businessName: "Acme Corp" },
  link: verificationLink,
});
```

### Template Rendering

```javascript
import { getTemplate, renderTemplate } from "../templates/emails/index.js";

const template = getTemplate("confirm_claim");
const { subject, heading, message } = renderTemplate(template, {
  businessName: "My Business"
});

console.log(subject);  // "Confirm your claim on My Business"
console.log(heading);  // "Confirm your claim"
console.log(message);  // "Confirm your email to claim My Business on ABRI..."
```

### Getting Dummy Data

```javascript
import { getDummyDataForTemplate } from "../templates/emails/index.js";

const dummyData = getDummyDataForTemplate("confirm_claim");
// { businessName: "Acme Corporation" }
```

## Admin Panel

Access the email templates admin panel at: `/app/admin/email-templates`

### Features

- **Template List** - View all available templates
- **Template Details** - View full template with description
- **Variable Editor** - Edit template variables to see real-time preview
- **Email Preview** - See how email will render with current variables
- **HTML Rendering** - Full WYSIWYG preview of email appearance

### Screenshots

The panel shows:
1. Left sidebar with all templates
2. Right panel with selected template details
3. Variable input fields for dynamic preview
4. Full HTML rendering showing how email looks to recipients

## Migration Guide

### For Routes Sending Email

Old pattern:
```javascript
await sendVerificationEmail({
  to: account.email,
  subject: `Confirm your claim on ${businessName}`,
  heading: "Confirm your claim",
  message: `Confirm your email to claim ${businessName} on ABRI...`,
  link: claimLink,
});
```

New pattern:
```javascript
await sendTemplatedEmail({
  to: account.email,
  templateId: "confirm_claim",
  variables: { businessName },
  link: claimLink,
});
```

### Benefits
- **Consistency**: All emails use same template structure
- **Single point of change**: Edit template once, all usages update
- **Admin visibility**: Marketing/admin can preview all emails
- **Easier testing**: Mock templates for tests

## Dummy Data

Default dummy data provided in `getDummyDataForTemplate()`:

- `businessName` → "Acme Corporation"
- `code` → "123456"

Add more dummy data as new variables are introduced:

```javascript
const dummyData = {
  businessName: "Acme Corporation",
  code: "123456",
  // Add new ones here
  newVariable: "dummy value",
};
```

## Extending Templates

To add a new email template:

1. Add entry to `EMAIL_TEMPLATES` in `backend/src/templates/emails/index.js`
2. Include all variables used in `subject`, `heading`, or `message`
3. Add dummy data to `getDummyDataForTemplate()` if needed
4. Update routes to use `sendTemplatedEmail()` with the new template ID
5. Test via admin panel at `/app/admin/email-templates`

Example:

```javascript
NEW_TEMPLATE: {
  id: "new_template",
  name: "New email name with {variable}",
  subject: "New email subject with {variable}",
  heading: "New email heading",
  message: "New email message with {variable} inside.",
  description: "When and why this email is sent",
  variables: ["variable"],
},
```

## Related Files

- Knowledgebase: `KNOWLEDGEBASE_USER_WORKFLOW.md` - Email Catalogue section
- Schema: `prisma/schema.prisma` - `MailEvent` model for logging
- Mailer config: Environment variables for SMTP setup
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`
  - `MAIL_FROM`, `MAIL_REPLY_TO`

## Testing

The admin panel allows live preview with any variables. Test by:

1. Navigate to `/app/admin/email-templates`
2. Select a template
3. Change variables in the input fields
4. See real-time preview update
5. Verify HTML rendering matches expected format
