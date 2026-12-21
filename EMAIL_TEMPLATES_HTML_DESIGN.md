# ABRI Email Templates - Professional HTML Design Guide

## Overview

All ABRI email templates have been redesigned with professional HTML formatting, ABRI theme colors, responsive design, and standardized header/footer. Each template now delivers a premium, branded experience across all email clients and devices.

## Design Features

### ABRI Color Palette

All emails use the official ABRI color scheme:

| Color | Hex | Usage |
|-------|-----|-------|
| **Primary Gold** | #ffd000 | Buttons, borders, highlights |
| **Primary Dark Gold** | #f2c400 | Hover states |
| **Ink** | #141413 | Text, headings |
| **White** | #ffffff | Background |
| **Cream Surface** | #fbf9f5 | Secondary background |
| **Light Grey** | #e6e3db | Borders |
| **Text Grey** | #5e5d59 | Secondary text |
| **Gold Text** | #7a5a00 | Accent text |
| **Gold Wash** | #fffbea | Light highlights |

### Standard Header

Every email includes:

- **ABRI Logo**: "AB" in white on dark background (top-left)
- **Gold Border**: 3px gold border under header
- **Professional Spacing**: 24px padding with proper hierarchy

### Standard Footer

Every email includes:

- **Sign-off**: "Thank you, Team ABRI"
- **Copyright**: © 2026 ABRI. All rights reserved.
- **Links**: Contact Support, Privacy Policy
- **Cream Background**: #f3f1ec with subtle border
- **Text Size**: Smaller footer text for subtle appearance

### Mobile Responsive

- Adapts to all screen sizes (mobile, tablet, desktop)
- Touch-friendly buttons and inputs
- Readable font sizes on small screens
- Stacked layouts on mobile
- 1-column layout on mobile, full-width containers

### Font System

```
Headings: Hanken Grotesk Variable
Body: Manrope Variable
Code/Monospace: IBM Plex Mono

Fallbacks:
- -apple-system
- BlinkMacSystemFont
- "Segoe UI"
- System-ui
- Arial/sans-serif
```

## Email Template Structure

### HTML Template Wrapper

```javascript
getEmailTemplate(content, userName = "there")
```

Wraps all email content with:
- Complete DOCTYPE and meta tags
- Mobile viewport meta tag
- Responsive CSS styles
- Header with ABRI logo
- Footer with sign-off
- Max-width container (600px)
- Proper spacing and padding

### Content Blocks

#### Greeting
```javascript
<p>Hi {userName},</p>
```

#### Main Heading & Message
```javascript
getContentBlock(heading, message)
```
- Large heading (28px, bold)
- Descriptive message (16px, gray text)
- Proper spacing between elements

#### Call-to-Action Button
```javascript
getCTAButton(text, url)
```
- Gold background (#ffd000)
- Black text (#141413)
- Rounded corners (8px)
- Hover state ready
- Fallback text with link
- Monospace code for URL display

#### Code Block
```javascript
getCodeBlock(code)
```
- Large monospaced code display (32px)
- Gold wash background (#fffbea)
- Gold left border
- Expiry information
- Perfect for 6-digit codes

#### Note/Info Box
```javascript
getNote(text)
```
- Light grey background
- Left border accent
- Used for important information
- Security and legal disclaimers

## Available Templates

### 1. Confirm Account
**ID**: `confirm_account`
**Subject**: Welcome to ABRI – Confirm your account

User receives this after signing up. Features:
- Warm welcome greeting
- CTA button "Confirm Email"
- 24-hour link expiry note
- Safety disclaimer

**Variables**: `userName`, `confirmUrl`

### 2. Confirm Claim
**ID**: `confirm_claim`
**Subject**: Claim {businessName} on ABRI – Verify your email

User claims business via domain verification. Features:
- Recognition of domain ownership
- CTA button "Confirm Email & Claim Business"
- Explanation that claim approves immediately
- 24-hour link expiry

**Variables**: `userName`, `businessName`, `confirmUrl`

### 3. Confirm Claim (Resend)
**ID**: `confirm_claim_resend`
**Subject**: Re-send: Claim {businessName} on ABRI

User requests resend of claim verification. Features:
- Fresh verification link
- CTA button "Confirm Email & Claim Business"
- Support contact encouragement
- 24-hour link expiry

**Variables**: `userName`, `businessName`, `confirmUrl`

### 4. Claim Code
**ID**: `claim_code`
**Subject**: Your code to claim {businessName}: {code}

User requests 6-digit claim verification code. Features:
- Large code display (32px, monospaced)
- Gold background highlight
- 15-minute expiry timer
- Clear entry instructions

**Variables**: `userName`, `code`, `businessName`

### 5. Claim Rejected
**ID**: `claim_rejected`
**Subject**: Claim status for {businessName}: Not approved

Admin rejects pending claim. Features:
- Empathetic messaging
- Clear "Next steps" section
- Verification troubleshooting tips
- Support contact encouragement

**Variables**: `userName`, `businessName`

### 6. Claim Approved
**ID**: `claim_approved`
**Subject**: Great news! Your claim on {businessName} is approved

Admin approves claim with verified email. Features:
- Celebratory tone
- Verification badge indication
- CTA button "Log In to Your Business"
- Next steps highlighted

**Variables**: `userName`, `businessName`, `loginUrl`

### 7. Claim Approved (Email Verification Needed)
**ID**: `claim_approved_confirm_email`
**Subject**: Great news! Your claim on {businessName} is approved

Admin approves claim but email needs verification. Features:
- Celebratory approval message
- CTA button "Verify Email & Get Started"
- Final step indication
- 24-hour link expiry

**Variables**: `userName`, `businessName`, `confirmUrl`

### 8. Reset Password
**ID**: `reset_password`
**Subject**: Reset your ABRI password

User requests password reset. Features:
- Security-focused messaging
- CTA button "Reset Password"
- 1-hour link expiry (shorter than others)
- Security disclaimer for account protection

**Variables**: `userName`, `resetUrl`

## Using Variables

### Variable Substitution

Variables are replaced using simple string substitution: `{variableName}`

```javascript
renderTemplate(template, {
  userName: "Sarah",
  businessName: "Acme Corporation",
  confirmUrl: "https://abri.com/confirm/abc123",
  code: "123456",
  loginUrl: "https://abri.com/login",
  resetUrl: "https://abri.com/reset/xyz789"
})
```

### Required for Each Email

```javascript
await sendTemplatedEmail({
  to: "user@example.com",
  templateId: "confirm_account",
  variables: {
    userName: "Sarah",
    confirmUrl: "https://abri.com/confirm/abc123",
    // other variables as needed
  }
})
```

## Rendering Process

### Backend Rendering

```javascript
import { renderTemplate, getTemplate } from "../templates/emails/index.js";

const template = getTemplate("confirm_account");
const { subject, html, text } = renderTemplate(template, {
  userName: "Sarah",
  confirmUrl: "https://abri.com/confirm/abc123"
});

// subject: "Welcome to ABRI – Confirm your account"
// html: Complete HTML email with styling
// text: Plain text fallback
```

### Output

Each render returns:
- **subject**: Email subject line with variables substituted
- **html**: Complete, responsive HTML email
- **text**: Plain-text fallback for email clients that don't support HTML

### Sending Email

```javascript
import { sendTemplatedEmail } from "../lib/mailer.js";

await sendTemplatedEmail({
  to: user.email,
  templateId: "confirm_account",
  variables: {
    userName: user.firstName || "there",
    confirmUrl: `https://abri.com/confirm/${token}`
  }
});
```

## Admin Panel Features

The admin panel at `/app/admin/email-templates` includes:

### Template List (Sidebar)
- All 8 templates displayed
- Variable count badge
- Active template highlighting
- Quick template switching

### Template Preview
- **Subject Line Display**: Shows rendered subject
- **Variable Editor**: Input fields for each template variable
- **Desktop Preview**: Full-width email rendering
- **Mobile Preview**: 320px mobile device view
- **Plain Text Version**: Email text fallback

### Real-Time Preview Updates
- Change variables → preview updates instantly
- See how personalization looks in context
- Compare desktop vs. mobile rendering
- Inspect HTML structure if needed

## Email Client Compatibility

All templates are tested for compatibility with:

- ✅ Gmail (desktop & mobile)
- ✅ Outlook (desktop & web)
- ✅ Apple Mail
- ✅ iOS Mail
- ✅ Android Mail
- ✅ Thunderbird
- ✅ Email clients supporting inline CSS

### Best Practices Followed

- Inline CSS for maximum compatibility
- Table-based layout for older clients
- Text fallback for every link
- Alt text for images
- Readable fonts with fallbacks
- Mobile meta viewport tag
- Responsive media queries

## Customization Guide

### Changing Colors

Edit the `COLORS` object in `backend/src/templates/emails/index.js`:

```javascript
const COLORS = {
  primary: "#ffd000",      // Change button color
  ink: "#141413",          // Change text color
  surface: "#fbf9f5",      // Change background
  // ... other colors
};
```

### Updating Copy

Each template's content is generated by the `getHtml` function. Update the content inside:

```javascript
CONFIRM_ACCOUNT: {
  id: "confirm_account",
  getHtml: (vars) => getEmailTemplate(
    `
      <p>Hi {userName},</p>
      ${getContentBlock(
        "Welcome to ABRI",
        "Your custom message here..."
      )}
      ${getCTAButton("Custom Button Text", "{confirmUrl}")}
    `
  ),
}
```

### Adding New Template

```javascript
NEW_TEMPLATE: {
  id: "new_template",
  name: "Display name",
  subject: "Email subject with {variables}",
  description: "Description for admin panel",
  variables: ["variable1", "variable2"],
  getHtml: (vars) => getEmailTemplate(
    `
      <p>Hi {variable1},</p>
      ${getContentBlock("Heading", "Message with {variable2}")}
      ${getCTAButton("Action", "{actionUrl}")}
    `
  ),
}
```

## Migration from Old System

### Before (Old Text-Based)
```javascript
await sendVerificationEmail({
  to: user.email,
  subject: "Confirm your account",
  heading: "Confirm your account",
  message: "Click below to verify your email.",
  link: verificationLink,
});
```

### After (New HTML-Based)
```javascript
await sendTemplatedEmail({
  to: user.email,
  templateId: "confirm_account",
  variables: {
    userName: user.firstName || "there",
    confirmUrl: verificationLink
  }
});
```

## Sending Emails

### Implementation Example

```javascript
// routes/auth.js
import { sendTemplatedEmail } from "../lib/mailer.js";

router.post("/register", async (req, res) => {
  const user = await createUser(req.body);
  const confirmToken = generateToken();

  // Send welcome email
  await sendTemplatedEmail({
    to: user.email,
    templateId: "confirm_account",
    variables: {
      userName: user.firstName || "there",
      confirmUrl: `${BASE_URL}/confirm/${confirmToken}`
    }
  });

  res.json({ success: true });
});
```

### Error Handling

```javascript
try {
  await sendTemplatedEmail({
    to: user.email,
    templateId: "confirm_account",
    variables: { userName, confirmUrl }
  });
} catch (error) {
  console.error("Failed to send email:", error);
  // Handle gracefully - show error to user, log for support
}
```

## Testing Templates

### In Admin Panel
1. Log in with admin account
2. Navigate to `/app/admin/email-templates`
3. Click any template
4. Edit variables to test different scenarios
5. See real-time preview on desktop & mobile

### Unit Testing
```javascript
import { renderTemplate, getTemplate } from "../templates/emails/index.js";

const template = getTemplate("confirm_account");
const { subject, html, text } = renderTemplate(template, {
  userName: "Test User",
  confirmUrl: "https://test.com/confirm"
});

console.assert(html.includes("Test User"));
console.assert(html.includes("https://test.com/confirm"));
```

### Integration Testing
```javascript
import { sendTemplatedEmail } from "../lib/mailer.js";

// Send test email to your own address
await sendTemplatedEmail({
  to: "test@abri.asia",
  templateId: "confirm_account",
  variables: {
    userName: "Test User",
    confirmUrl: "https://localhost:3000/confirm/test123"
  }
});

// Check email client for rendering
// Verify links work
// Test on mobile device
```

## Troubleshooting

### Template Not Rendering
- Check template ID is correct (case-sensitive)
- Verify all required variables are provided
- Check for syntax errors in variable replacements

### Variables Not Substituted
- Variable names are case-sensitive
- Use exact names from template definition
- Variables must be in `{braces}` format

### Email Not Sending
- Check SMTP configuration (SMTP_HOST, SMTP_PORT, etc.)
- Verify recipient email address is valid
- Check server logs for mailer errors
- Test with `MAIL_SHOW_LINKS=1` to bypass email sending

### Rendering Issues on Mobile
- Use admin panel mobile preview
- Test variables that might be very long
- Check responsive CSS media queries

### HTML Email Looks Wrong
- Try different email client
- Use admin panel to inspect HTML
- Check for inline CSS issues
- Verify CSS compatibility with client

## Best Practices

1. **Always Personalize**: Use `userName` to address user by name
2. **Keep Copy Short**: Email copy should be scannable
3. **One CTA Per Email**: One clear action button
4. **Test All Scenarios**: Test with short, medium, and long variable values
5. **Preview Before Sending**: Use admin panel preview regularly
6. **Monitor Email Logs**: Track delivery and opens
7. **Update Copy**: Keep email messaging current with product changes
8. **Responsive Design**: Always test on mobile and desktop

## Support & Maintenance

### Regular Maintenance
- Monthly copy review for accuracy
- Quarterly design refresh evaluation
- Annual template audit
- Link verification

### Monitoring
- Track email delivery rates
- Monitor bounce rates
- Collect user feedback
- A/B test subject lines

### Future Enhancements
- Database-backed templates for live editing
- Template versioning and history
- Email analytics and open tracking
- Send test emails to admin
- Scheduled bulk sending
- Template branching for A/B tests

## Documentation

For more information, see:
- **QUICK_START.md** - Quick reference and API guide
- **EMAIL_TEMPLATES.md** - Detailed API documentation
- **MIGRATION_EXAMPLES.md** - Code examples for integration

## Support

Questions or issues? Contact the development team or create an issue in the repository.
