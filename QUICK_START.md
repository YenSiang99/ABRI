# Email Templates - Quick Start Guide

## For Admins

### View All Email Templates
1. Log in to ABRI with admin account
2. Navigate to: **Settings → Admin → Email Templates**  
   (or directly to: `/app/admin/email-templates`)
3. See list of all 9 email templates used by ABRI

### Preview a Template
1. Click any template in the list
2. Right panel shows:
   - Template description
   - Subject line
   - Email heading and message
   - Variable inputs (if any)
   - Full HTML rendering of email

### Test with Different Variables
1. Edit variables in the input fields (e.g., business name)
2. Preview updates in real-time
3. See HTML rendering update immediately
4. Test different values to verify email looks good

### Templates List

| Template | Purpose | Variables |
|----------|---------|-----------|
| Confirm your ABRI account | After signup | None |
| Confirm your claim | Email verification for claim | `businessName` |
| Confirm your claim (resend) | Resend claim link | `businessName` |
| Claim code | 6-digit claim code | `code`, `businessName` |
| Claim rejected | Admin rejected claim | `businessName` |
| Claim approved | Admin approved (email verified) | `businessName` |
| Claim approved (verify email) | Admin approved (needs verification) | `businessName` |
| Reset password | Forgot password flow | None |

---

## For Developers

### Send Email Using Template

```javascript
import { sendTemplatedEmail } from "../lib/mailer.js";

// Simple template, no variables
await sendTemplatedEmail({
  to: user.email,
  templateId: "confirm_account",
  link: verificationLink,
});

// Template with variables
await sendTemplatedEmail({
  to: user.email,
  templateId: "confirm_claim",
  variables: { businessName: "My Business" },
  link: verificationLink,
});
```

### Template IDs (Use These)

```javascript
"confirm_account"              // Confirm account after signup
"confirm_claim"                // Confirm claim via domain match
"confirm_claim_resend"         // Resend claim link
"claim_code"                   // 6-digit claim code
"claim_rejected"               // Admin rejected claim
"claim_approved"               // Admin approved (verified email)
"claim_approved_confirm_email" // Admin approved (unverified email)
"reset_password"               // Reset password
```

### Add a New Template

1. Edit `backend/src/templates/emails/index.js`
2. Add entry to `EMAIL_TEMPLATES` object:

```javascript
NEW_TEMPLATE: {
  id: "new_template",
  name: "Email name with optional {variable}",
  subject: "Subject with optional {variable}",
  heading: "Heading",
  message: "Message body with optional {variable}",
  description: "When this email is sent",
  variables: ["variable"],
},
```

3. Add dummy data to `getDummyDataForTemplate()`:

```javascript
const dummyData = {
  businessName: "Acme Corporation",
  code: "123456",
  variable: "dummy value",  // Add new one here
};
```

4. Test in admin panel: `/app/admin/email-templates`

---

## API Endpoints

All require admin authentication.

### List All Templates
```
GET /api/admin/email-templates
```

### Get Template with Preview
```
GET /api/admin/email-templates/:templateId
```

### Custom Preview
```
POST /api/admin/email-templates/:templateId/preview
Body: { "variables": { "businessName": "Test" } }
```

---

## File Locations

| File | Purpose |
|------|---------|
| `backend/src/templates/emails/index.js` | Template definitions |
| `backend/src/routes/emailTemplates.js` | Admin API routes |
| `backend/src/lib/mailer.js` | Email sending (uses templates) |
| `frontend/src/pages/admin/AdminEmailTemplates.jsx` | Admin panel component |
| `frontend/src/pages/admin/AdminEmailTemplates.module.css` | Admin panel styles |

---

## Troubleshooting

### Templates not loading in admin panel?
- Check browser console for errors
- Verify admin authentication
- Check that emailTemplatesRouter is registered in `backend/src/index.js`

### Variables not showing preview?
- Variables must be defined in template's `variables` array
- Variable names in template must match (case-sensitive)
- Dummy data must be added to `getDummyDataForTemplate()`

### Need to edit template text?
- Currently edit in `backend/src/templates/emails/index.js`
- Rebuild frontend and restart backend
- Future: Can add database-backed templates for live editing

---

## Documentation

- **[EMAIL_TEMPLATES.md](./EMAIL_TEMPLATES.md)** - Complete guide
- **[MIGRATION_EXAMPLES.md](./MIGRATION_EXAMPLES.md)** - Code examples
- **[IMPLEMENTATION_SUMMARY.md](./IMPLEMENTATION_SUMMARY.md)** - Architecture overview
- **[KNOWLEDGEBASE_USER_WORKFLOW.md](./KNOWLEDGEBASE_USER_WORKFLOW.md#email-catalogue)** - Email specs

---

## Key Benefits

✓ **Single source of truth** - All email copy in one place  
✓ **Admin visibility** - Preview all emails without code  
✓ **Easy testing** - Dummy data built in  
✓ **Variable support** - Personalize emails (business name, codes)  
✓ **Backward compatible** - Old code still works  
✓ **Well documented** - Complete guides included  
✓ **Future-proof** - Easy to add more features (analytics, versioning, etc.)
