// Social platform marks, drawn in lucide's line style (24px box, 2px round
// stroke, currentColor) so they sit beside its Phone and Mail icons as one
// set. lucide-react 1.x dropped its brand icons, hence these. Simplified
// marks for recognition, not the platforms' official logos.

function Line({ className, children, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

function LinkedinIcon(props) {
  return (
    <Line {...props}>
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect x="2" y="9" width="4" height="12" />
      <circle cx="4" cy="4" r="2" />
    </Line>
  );
}

function FacebookIcon(props) {
  return (
    <Line {...props}>
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </Line>
  );
}

function InstagramIcon(props) {
  return (
    <Line {...props}>
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </Line>
  );
}

function TiktokIcon(props) {
  return (
    <Line {...props}>
      <path d="M12 3v12.5a3.5 3.5 0 1 1-3.5-3.5" />
      <path d="M12 3c.4 2.9 2.6 5 5.5 5.2" />
    </Line>
  );
}

// A speech bubble with a handset: WhatsApp's shape without its logo.
function WhatsappIcon(props) {
  return (
    <Line {...props}>
      <path d="M3.5 20.5l1.3-4A8.5 8.5 0 1 1 8 19.6z" />
      <path d="M9 9.2c0 3 2.8 5.8 5.8 5.8l1-1.3-2-1-.9.8a4.6 4.6 0 0 1-2.4-2.4l.8-.9-1-2z" />
    </Line>
  );
}

export { LinkedinIcon, FacebookIcon, InstagramIcon, TiktokIcon, WhatsappIcon };
