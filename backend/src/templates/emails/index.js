/**
 * Centralized email template definitions with professional HTML formatting
 * All platform-generated emails are defined here with HTML, subject, copy, and variables
 * Features: ABRI theme colors, responsive design, standard header/footer
 */

// ABRI Theme Colors
const COLORS = {
  primary: "#ffd000", // Gold
  primaryDark: "#f2c400",
  ink: "#141413", // Dark text
  white: "#ffffff",
  surface: "#fbf9f5", // Cream background
  surface2: "#f3f1ec",
  grey100: "#eceae5",
  grey200: "#e6e3db",
  grey500: "#8b877e",
  grey600: "#5e5d59",
  gold: "#ffd000",
  goldText: "#7a5a00",
  goldWash: "#fffbea",
};

// Email header and footer template
const getEmailHeader = (userName = "there") => `
<table width="100%" cellpadding="0" cellspacing="0" style="background-color: ${COLORS.white}; border-bottom: 3px solid ${COLORS.primary};">
  <tr>
    <td style="padding: 24px 20px; max-width: 600px; margin: 0 auto;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="padding-bottom: 20px;">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
              <rect width="32" height="32" rx="6" fill="${COLORS.ink}"/>
              <text x="50%" y="50%" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${COLORS.primary}" text-anchor="middle" dy=".3em">AB</text>
            </svg>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
`;

const getEmailFooter = () => `
<table width="100%" cellpadding="0" cellspacing="0" style="background-color: ${COLORS.surface2}; border-top: 1px solid ${COLORS.grey200};">
  <tr>
    <td style="padding: 32px 20px; max-width: 600px; margin: 0 auto; text-align: center;">
      <p style="margin: 0 0 16px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; line-height: 1.6; color: ${COLORS.grey600};">
        <strong>Thank you,</strong><br>
        Team ABRI
      </p>
      <p style="margin: 0 0 12px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 12px; line-height: 1.6; color: ${COLORS.grey500};">
        © 2026 ABRI. All rights reserved.
      </p>
      <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-size: 12px; line-height: 1.6; color: ${COLORS.grey500};">
        <a href="#" style="color: ${COLORS.goldText}; text-decoration: none;">Contact Support</a> • 
        <a href="#" style="color: ${COLORS.goldText}; text-decoration: none;">Privacy Policy</a>
      </p>
    </td>
  </tr>
</table>
`;

const getEmailTemplate = (content, userName = "there") => `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body {
      font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
      line-height: 1.6;
      color: ${COLORS.ink};
      background-color: ${COLORS.surface};
      margin: 0;
      padding: 0;
    }
    .email-container {
      max-width: 600px;
      margin: 0 auto;
      background-color: ${COLORS.white};
    }
    .content-wrapper {
      padding: 32px 20px;
      background-color: ${COLORS.white};
    }
    @media (max-width: 600px) {
      .content-wrapper {
        padding: 24px 16px;
      }
      table {
        width: 100% !important;
      }
    }
  </style>
</head>
<body style="background-color: ${COLORS.surface}; margin: 0; padding: 0;">
  <div class="email-container">
    ${getEmailHeader(userName)}
    <div class="content-wrapper">
      ${content}
    </div>
    ${getEmailFooter()}
  </div>
</body>
</html>
`;

const getContentBlock = (heading, message) => `
<div style="padding: 0;">
  <h1 style="margin: 0 0 20px 0; font-family: 'Hanken Grotesk', 'Manrope', Arial, sans-serif; font-size: 28px; font-weight: 700; line-height: 1.2; color: ${COLORS.ink};">
    ${heading}
  </h1>
  <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
    ${message}
  </p>
</div>
`;

const getCTAButton = (text, url) => `
<div style="margin: 32px 0; text-align: center;">
  <a href="${url}" style="display: inline-block; padding: 14px 32px; background-color: ${COLORS.primary}; color: ${COLORS.ink}; text-decoration: none; font-weight: 600; border-radius: 8px; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; transition: background-color 0.2s;">
    ${text}
  </a>
  <p style="margin: 12px 0 0 0; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; color: ${COLORS.grey500};">
    or copy this link: <code style="background-color: ${COLORS.goldWash}; padding: 2px 6px; border-radius: 4px; color: ${COLORS.goldText}; font-family: 'IBM Plex Mono', monospace;">${url}</code>
  </p>
</div>
`;

const getCodeBlock = (code) => `
<div style="margin: 32px 0; padding: 24px; background-color: ${COLORS.goldWash}; border-left: 4px solid ${COLORS.primary}; border-radius: 8px; text-align: center;">
  <p style="margin: 0 0 12px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px; color: ${COLORS.grey600};">
    Your Code
  </p>
  <p style="margin: 0; font-family: 'IBM Plex Mono', monospace; font-size: 32px; font-weight: 700; letter-spacing: 4px; color: ${COLORS.ink};">
    ${code}
  </p>
  <p style="margin: 12px 0 0 0; font-family: 'Manrope', Arial, sans-serif; font-size: 12px; color: ${COLORS.grey600};">
    This code expires in 15 minutes
  </p>
</div>
`;

const getNote = (text) => `
<div style="margin: 24px 0; padding: 16px; background-color: ${COLORS.grey100}; border-radius: 8px; border-left: 4px solid ${COLORS.grey500};">
  <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; line-height: 1.6; color: ${COLORS.grey600};">
    ${text}
  </p>
</div>
`;

export const EMAIL_TEMPLATES = {
  CONFIRM_ACCOUNT: {
    id: "confirm_account",
    name: "Confirm your ABRI account",
    subject: "Welcome to ABRI – Confirm your account",
    description: "Sent after bare signup (POST /register)",
    variables: ["userName", "confirmUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Welcome to ABRI",
        "We're excited to have you join our community. To get started, please confirm your email address by clicking the button below."
      )}
      ${getCTAButton("Confirm Email", "{confirmUrl}")}
      ${getNote(
        "This link will expire in 24 hours. If you didn't create this account, you can safely ignore this email."
      )}
      `
    ),
  },

  CONFIRM_CLAIM: {
    id: "confirm_claim",
    name: "Confirm your claim on {businessName}",
    subject: "Claim {businessName} on ABRI – Verify your email",
    description: "Sent when user claims via domain match (POST /claim)",
    variables: ["userName", "businessName", "confirmUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Claim {businessName}",
        "Thank you for claiming {businessName} on ABRI. We've recognized your domain and verified your ownership. Click below to confirm your email and complete your claim."
      )}
      ${getCTAButton("Confirm Email & Claim Business", "{confirmUrl}")}
      ${getNote(
        "Your claim will be approved immediately upon email confirmation, and you'll be logged in as the business owner. This link expires in 24 hours."
      )}
      `
    ),
  },

  CONFIRM_CLAIM_RESEND: {
    id: "confirm_claim_resend",
    name: "Confirm your claim on {businessName} (resend)",
    subject: "Re-send: Claim {businessName} on ABRI",
    description: "Sent when user requests resend of claim verification",
    variables: ["userName", "businessName", "confirmUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Here's your claim link",
        "Here's a fresh link to confirm your email and claim {businessName} on ABRI. Click below to verify and get started."
      )}
      ${getCTAButton("Confirm Email & Claim Business", "{confirmUrl}")}
      ${getNote(
        "This link works for 24 hours. If you need help claiming your business, feel free to contact our support team."
      )}
      `
    ),
  },

  CLAIM_CODE: {
    id: "claim_code",
    name: "{code} is your code to claim {businessName} on ABRI",
    subject: "Your code to claim {businessName}: {code}",
    description: "Sent when user requests claim code (email domain match)",
    variables: ["userName", "code", "businessName"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Your claim code",
        "Here's your verification code to claim {businessName} on ABRI. Enter this code on the ABRI website to complete your claim."
      )}
      ${getCodeBlock("{code}")}
      ${getNote(
        "Enter this code at abri.com/claim. If you didn't request this code, you can safely ignore this email."
      )}
      `
    ),
  },

  CLAIM_REJECTED: {
    id: "claim_rejected",
    name: "Your claim on {businessName} wasn't approved",
    subject: "Claim status for {businessName}: Not approved",
    description: "Sent when admin rejects a pending claim",
    variables: ["userName", "businessName"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Claim not approved",
        "Thank you for trying to claim {businessName} on ABRI. Unfortunately, our team was unable to verify your ownership at this time."
      )}
      <div style="margin: 24px 0; padding: 16px; background-color: ${COLORS.goldWash}; border-radius: 8px; border-left: 4px solid ${COLORS.goldText};">
        <p style="margin: 0 0 8px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; font-weight: 600; color: ${COLORS.goldText};">
          Next steps
        </p>
        <ul style="margin: 8px 0 0 0; padding-left: 20px; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; line-height: 1.6; color: ${COLORS.grey600};">
          <li>Verify your domain records are correctly configured</li>
          <li>Try again from your registered business email</li>
          <li>Contact our support team if you need assistance</li>
        </ul>
      </div>
      `
    ),
  },

  CLAIM_APPROVED: {
    id: "claim_approved",
    name: "Your claim on {businessName} has been approved",
    subject: "Great news! Your claim on {businessName} is approved",
    description: "Sent when admin approves a claim with verified email",
    variables: ["userName", "businessName", "loginUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Your claim is approved!",
        "Congratulations! Your claim on {businessName} has been approved by our team. You're now the verified owner on ABRI."
      )}
      <div style="margin: 24px 0; padding: 16px; background-color: ${COLORS.goldWash}; border-radius: 8px; border-left: 4px solid ${COLORS.primary};">
        <p style="margin: 0; font-family: 'Manrope', Arial, sans-serif; font-size: 14px; color: ${COLORS.grey600};">
          <strong>What's next?</strong> Log in to your ABRI account to manage your business page, respond to reviews, and connect with your audience.
        </p>
      </div>
      ${getCTAButton("Log In to Your Business", "{loginUrl}")}
      `
    ),
  },

  CLAIM_APPROVED_CONFIRM_EMAIL: {
    id: "claim_approved_confirm_email",
    name: "Your claim on {businessName} has been approved (verify email)",
    subject: "Great news! Your claim on {businessName} is approved",
    description: "Sent when admin approves a claim that needs email verification",
    variables: ["userName", "businessName", "confirmUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Your claim is approved!",
        "Great news! Your claim on {businessName} has been approved by our team. To complete the process and start managing your business page, please verify your email by clicking below."
      )}
      ${getCTAButton("Verify Email & Get Started", "{confirmUrl}")}
      ${getNote(
        "This link expires in 24 hours. After verification, you'll be logged in and can start managing your business profile."
      )}
      `
    ),
  },

  RESET_PASSWORD: {
    id: "reset_password",
    name: "Reset your ABRI password",
    subject: "Reset your ABRI password",
    description: "Sent when user requests password reset (POST /forgot-password)",
    variables: ["userName", "resetUrl"],
    getHtml: (vars) => getEmailTemplate(
      `
      <p style="margin: 0 0 24px 0; font-family: 'Manrope', Arial, sans-serif; font-size: 16px; line-height: 1.6; color: ${COLORS.grey600};">
        Hi {userName},
      </p>
      ${getContentBlock(
        "Reset your password",
        "We received a request to reset the password for your ABRI account. Click the button below to create a new password."
      )}
      ${getCTAButton("Reset Password", "{resetUrl}")}
      ${getNote(
        "This link expires in 1 hour. If you didn't request this password reset or have any concerns about your account security, contact our support team immediately."
      )}
      `
    ),
  },
};

/**
 * Get template by ID
 */
export function getTemplate(templateId) {
  return Object.values(EMAIL_TEMPLATES).find((t) => t.id === templateId);
}

/**
 * Get all templates
 */
export function getAllTemplates() {
  return Object.values(EMAIL_TEMPLATES);
}

/**
 * Render template with variables and return both HTML and plain text versions
 */
export function renderTemplate(template, variables = {}) {
  if (!template.getHtml) {
    throw new Error(`Template ${template.id} is missing getHtml function`);
  }

  let subject = template.subject;

  // Replace variables in subject
  Object.entries(variables).forEach(([key, value]) => {
    const placeholder = `{${key}}`;
    subject = subject.replace(new RegExp(placeholder, "g"), value);
  });

  // Generate HTML from template
  let html = template.getHtml(variables);

  // Replace all variables in HTML
  Object.entries(variables).forEach(([key, value]) => {
    const placeholder = `{${key}}`;
    html = html.replace(new RegExp(placeholder, "g"), value);
  });

  return {
    subject,
    html,
    text: `From ABRI Team - ${subject}`, // Fallback plain text
  };
}

/**
 * Get dummy data for a template for preview
 */
export function getDummyDataForTemplate(templateId) {
  const dummyData = {
    userName: "Sarah",
    businessName: "Acme Corporation",
    code: "123456",
    confirmUrl: "https://abri.com/confirm/abc123def456",
    loginUrl: "https://abri.com/login",
    resetUrl: "https://abri.com/reset/xyz789",
  };

  const template = getTemplate(templateId);
  if (!template) return {};

  const result = {};
  template.variables.forEach((v) => {
    result[v] = dummyData[v] || `{${v}}`;
  });

  return result;
}
