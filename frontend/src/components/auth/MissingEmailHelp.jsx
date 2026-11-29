// What to do when a confirmation email doesn't show up. Most of the time it
// arrived and a filter moved it: a work address behind a company mail filter
// (Mimecast, MailSentinel, Microsoft Defender) can quarantine mail from a
// sender it hasn't seen before, where the person never sees it at all. So the
// advice names the sender to look for and to ask IT to allow.

const SENDER = "hello@abri.asia";

function MissingEmailHelp({ className = "", children }) {
  return (
    <details className={`group text-[13px] text-grey-600 dark:text-muted-foreground ${className}`}>
      <summary className="cursor-pointer font-bold text-ink marker:text-grey-400 hover:underline dark:text-foreground">
        Didn&rsquo;t get the email?
      </summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <li>
          It can take a few minutes. Look for an email from <strong>{SENDER}</strong>, and check your
          Junk or Spam folder.
        </li>
        <li>
          Using a work email? Your company&rsquo;s mail filter may have held it in quarantine,
          where it won&rsquo;t show in your inbox. Ask your IT team to release it and to allow{" "}
          <strong>{SENDER}</strong>, then send a new link.
        </li>
        <li>
          Still nothing? Email us at <strong>{SENDER}</strong> from the same address and we can
          confirm your account for you.
        </li>
      </ul>
      {children}
    </details>
  );
}

export { MissingEmailHelp };
