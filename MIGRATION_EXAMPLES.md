/**
 * Example: How to migrate existing routes to use the centralized email template system
 * 
 * This file demonstrates the before/after pattern for integrating the new template
 * system into existing email-sending routes.
 */

// ============================================================================
// BEFORE: Traditional inline template definition
// ============================================================================

// In backend/src/routes/auth.js (OLD WAY - still works)
async function sendAccountConfirmation_OLD(account) {
  const token = await createToken(account.id, "account_verification");
  
  await sendVerificationEmail({
    to: account.email,
    subject: "Confirm your ABRI account",
    heading: "Confirm your account",
    message: "Click below to verify your email and log in.",
    link: `${process.env.FRONTEND_URL}/verify-claim/${token.token}`,
  });

  return token;
}

// ============================================================================
// AFTER: Template-based approach (NEW WAY)
// ============================================================================

import { sendTemplatedEmail } from "../lib/mailer.js";

async function sendAccountConfirmation_NEW(account) {
  const token = await createToken(account.id, "account_verification");
  
  await sendTemplatedEmail({
    to: account.email,
    templateId: "confirm_account",
    link: `${process.env.FRONTEND_URL}/verify-claim/${token.token}`,
  });

  return token;
}

// ============================================================================
// Example 1: Simple template with no variables
// ============================================================================

// BEFORE
await sendVerificationEmail({
  to: account.email,
  subject: "Reset your ABRI password",
  heading: "Reset your password",
  message:
    "Click below to choose a new password. The link works for one hour. If you didn't ask for this, you can ignore this email.",
  link: resetLink,
});

// AFTER
await sendTemplatedEmail({
  to: account.email,
  templateId: "reset_password",
  link: resetLink,
});

// ============================================================================
// Example 2: Template with single variable
// ============================================================================

// BEFORE
await sendVerificationEmail({
  to: account.email,
  subject: `Confirm your claim on ${businessName}`,
  heading: "Confirm your claim",
  message: `Confirm your email to claim ${businessName} on ABRI. Your claim is approved as soon as you click below, and you'll be logged in as its owner.`,
  link: claimLink,
});

// AFTER
await sendTemplatedEmail({
  to: account.email,
  templateId: "confirm_claim",
  variables: { businessName },
  link: claimLink,
});

// ============================================================================
// Example 3: Template with multiple variables
// ============================================================================

// BEFORE
await sendMail({
  to: email,
  subject: `${code} is your code to claim ${business.name} on ABRI`,
  html: `
    <div style="font-family: Arial, Helvetica, sans-serif;">
      <p>Your claim code: <strong>${code}</strong></p>
      <p>Enter this code on ABRI to claim ${business.name}. Code expires in 15 minutes.</p>
    </div>
  `,
  text: `Your claim code: ${code}\nEnter this code on ABRI to claim ${business.name}. Code expires in 15 minutes.`,
});

// AFTER
await sendTemplatedEmail({
  to: email,
  templateId: "claim_code",
  variables: { code, businessName: business.name },
  // Note: claim_code template expects 'link' but for codes it might be omitted
});

// ============================================================================
// Example 4: Admin approval email
// ============================================================================

// BEFORE
await sendVerificationEmail({
  to: claimant.email,
  subject: `Your claim on ${business.name} has been approved`,
  heading: "Your claim was approved",
  message: `An ABRI admin has approved your claim on ${business.name}. Log in to start using your business page.`,
  link: loginLink,
});

// AFTER
await sendTemplatedEmail({
  to: claimant.email,
  templateId: "claim_approved",
  variables: { businessName: business.name },
  link: loginLink,
});

// ============================================================================
// Example 5: Admin approval with email verification needed
// ============================================================================

// BEFORE
await sendVerificationEmail({
  to: claimant.email,
  subject: `Your claim on ${business.name} has been approved`,
  heading: "Your claim was approved",
  message: `An ABRI admin has approved your claim on ${business.name}. Click below to verify your email and log in.`,
  link: verificationLink,
});

// AFTER
await sendTemplatedEmail({
  to: claimant.email,
  templateId: "claim_approved_confirm_email",
  variables: { businessName: business.name },
  link: verificationLink,
});

// ============================================================================
// INTEGRATION CHECKLIST
// ============================================================================

/*
When migrating a route to use templates:

1. IDENTIFY THE EMAIL
   - Locate sendVerificationEmail() or sendMail() call
   - Identify what template it matches from EMAIL_TEMPLATES
   - Look up template ID in backend/src/templates/emails/index.js

2. EXTRACT VARIABLES
   - Variables are marked with {variableName}
   - Examples: {businessName}, {code}, {emailDomain}
   - Add these as keys to the variables object

3. UPDATE THE CALL
   - Replace multi-line template definition with templateId
   - Move subject/heading/message/text generation to EMAIL_TEMPLATES
   - Keep link parameter as-is
   - Keep link validation logic as-is

4. TEST
   - Run existing tests to ensure backward compatibility
   - Use admin panel (/app/admin/email-templates) to preview
   - Send test email to verify formatting

5. VERIFY IN ADMIN PANEL
   - Open /app/admin/email-templates
   - Find the template you modified
   - Verify preview matches the new code

BENEFITS OF MIGRATION:
✓ Cleaner routes - no HTML/text duplication
✓ Consistent formatting - all emails use same structure
✓ Easier maintenance - change copy once, affects all uses
✓ Admin visibility - see all emails in one place
✓ Testing easier - use dummy data in admin panel

BACKWARD COMPATIBILITY:
✓ sendVerificationEmail() still works (not removed)
✓ Old routes don't need to change immediately
✓ Can migrate incrementally
✓ sendTemplatedEmail() is a wrapper around sendVerificationEmail()
✓ No breaking changes to email output format
*/

// ============================================================================
// ROUTES THAT SHOULD BE UPDATED (from KNOWLEDGEBASE)
// ============================================================================

/*
Email #1 - CONFIRM_ACCOUNT
  File: backend/src/routes/auth.js
  Function: sendAccountConfirmation()
  Current: Uses sendVerificationEmail with inline template
  
Email #2 - CONFIRM_CLAIM
  File: backend/src/routes/businesses.js, auth.js
  Function: Multiple claim verification calls
  Current: Uses sendVerificationEmail with inline template
  
Email #3 - CONFIRM_CLAIM_RESEND
  File: backend/src/routes/auth.js
  Route: POST /resend-verification
  Current: Uses sendVerificationEmail with inline template
  
Email #4 - CLAIM_CODE
  File: backend/src/routes/[needs identification]
  Trigger: Claim code request
  Current: Uses sendMail with custom HTML
  
Email #5 - CLAIM_REJECTED
  File: backend/src/routes/admin.js
  Function: emailRejectedClaimant()
  Current: Uses sendVerificationEmail with inline template
  
Email #6 - CLAIM_APPROVED
  File: backend/src/routes/admin.js
  Route: POST /admin/claims/:id/approve
  Current: Uses sendVerificationEmail with inline template
  
Email #7 - CLAIM_APPROVED_CONFIRM_EMAIL
  File: backend/src/routes/admin.js
  Route: POST /admin/claims/:id/approve with confirmEmail flag
  Current: Uses sendVerificationEmail with inline template
  
Email #8 - RIVAL_CLAIM_REJECTION (uses CLAIM_REJECTED template)
  File: backend/src/routes/admin.js
  Function: approveClaimAndRejectRivals()
  Current: Uses sendVerificationEmail -> emailRejectedClaimant()
  
Email #9 - RESET_PASSWORD
  File: backend/src/routes/auth.js
  Route: POST /forgot-password
  Current: Uses sendVerificationEmail with inline template
*/
