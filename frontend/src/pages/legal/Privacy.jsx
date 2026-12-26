import { Link } from "react-router-dom";

import { InfoPage } from "./InfoPage";
import { CONTACT_EMAIL, COMPANY_LEGAL_NAME } from "@/lib/site";

// A DRAFT for legal review (lib/site.js LEGAL_DRAFT). Written to describe
// what the product actually does as of Oct 2026 — if a feature changes what
// is collected or who sees it, this page changes with it. Malaysia's
// Personal Data Protection Act 2010 is the frame: notice, purpose, who it is
// disclosed to, access and correction, and who to contact.
function Privacy() {
  return (
    <InfoPage eyebrow="Legal" title="Privacy notice" updated="26 December 2026" legal>
      <p>
        ABRI is a directory and trust network for businesses in Malaysia, operated by{" "}
        {COMPANY_LEGAL_NAME} (&ldquo;ABRI&rdquo;, &ldquo;we&rdquo;). This notice explains what
        personal data we hold, where it comes from, what we use it for and who can see it, as
        required by the Personal Data Protection Act 2010.
      </p>

      <h2>1. Business listings from public sources</h2>
      <p>
        Most listings in the directory were not created by the business. We compile them from
        sources that publish business information openly:
      </p>
      <ul>
        <li>open map data (Overture Maps Foundation and OpenStreetMap contributors);</li>
        <li>
          public government registers and open data, such as DBKL trade licences, CIDB contractor
          registrations, myProcurement contract awards, JAKIM halal certifications, MOTAC
          licences, MDEC listings and data.gov.my;
        </li>
        <li>the business&rsquo;s own website, where it publishes how to contact it.</li>
      </ul>
      <p>
        A listing may hold the business&rsquo;s name, category, address, map location, opening
        hours, website, and published phone number, WhatsApp number and email address. We also
        keep a record of which source said what, including any registration number a public
        register lists. Where a business is run by an individual, such as a sole proprietor,
        some of this may be personal data.
      </p>
      <p>
        <b>Who can see it.</b> Anyone can see a listing&rsquo;s name, category, area, address,
        website and opening hours. Phone numbers, WhatsApp numbers and email addresses are shown
        only to members who are logged in. Registration numbers from public sources are used for
        our own checks and are not shown on the listing.
      </p>
      <p>
        <b>Correcting a listing.</b> The owner of a business can claim its listing and then edit
        or remove these details from their profile. If you are not the owner but a listing
        holds your personal data, write to us (section 8).
      </p>

      <h2>2. When you create an account or claim a business</h2>
      <p>We collect:</p>
      <ul>
        <li>your name, email address, phone number and role in the business;</li>
        <li>a password, which we store only in a scrambled (hashed) form we cannot read back;</li>
        <li>
          if you sign in with Google or Facebook, your name, your email address and the ID they
          give us for you. We don&rsquo;t receive your password or post anything for you;
        </li>
        <li>
          the browser and IP address of each place you are signed in, so you can see them and sign
          them out;
        </li>
        <li>
          the business you claim, the SSM registration number you give us and the documents you
          upload, which our team reviews to verify the business;
        </li>
        <li>anything you add to your business profile.</li>
      </ul>
      <p>
        We use this to run your account, to check that you are authorised to represent the
        business, and to contact you about your account and claim. Your SSM registration number
        is shown on your public profile only after we have verified it.
      </p>

      <h2>3. Claim codes and emails we send</h2>
      <p>
        If you claim a listing that already has an email address on file, we can send a one-time
        code to that address so the business can confirm the claim. We also send emails to
        confirm your address, to tell you the outcome of a claim, and about activity on your
        account. If a member tells us they worked with your business, they can give us your email
        so we can ask you to confirm it. We use it for that invitation and one reminder, and every
        invitation links to a page where you can stop them. Emails are delivered through an email service provider acting on our behalf.
      </p>
      <p>
        We also send members follow-up emails: when another business is waiting for you, when you
        started something and didn&rsquo;t finish, and short summaries such as new opportunities or
        how many businesses viewed you. To do this we keep a note of which ones we sent, when you
        last used ABRI, and that you began a post or reply or looked at our plans. What you wrote
        stays in your own browser until you send it. Every one of these emails has a link that
        stops them, and you can turn each kind off in Settings.
      </p>

      <h2>4. What you do on ABRI</h2>
      <p>
        We record activity that the product is built on: endorsements you give and receive and their
        testimonials, past work you add with its photos, feedback on that work, connections and follows, businesses you check or watch, and which
        businesses open your profile. We also keep what you tell us when you first open the app, such as your
        team size, what you want from ABRI and the kinds of business you want to meet. We use it to
        suggest businesses and opportunities and to understand who uses ABRI. Other members don&rsquo;t see
        those answers, apart from the services you pick, which go on your profile. Some of this is visible to others by design:
      </p>
      <ul>
        <li>published endorsements and testimonials appear on both businesses&rsquo; profiles;</li>
        <li>
          past work appears on both businesses&rsquo; profiles once both have agreed to it, and
          either can hide it from their own;
        </li>
        <li>
          feedback on past work appears on the other business&rsquo;s profile, unless they hide
          or dispute it. A problem you report to us about a job is seen only by our team;
        </li>
        <li>
          when you open a business&rsquo;s profile, that business can see that it was viewed.
          Members on plans that include it can see which business viewed them, unless the
          viewer has turned on private browsing in their settings;
        </li>
        <li>verification changes appear in the network&rsquo;s trust feed.</li>
      </ul>

      <h2>5. Cookies and your browser</h2>
      <p>
        We use one cookie to keep you logged in. We store a few preferences, such as light or
        dark theme, and posts or replies you haven't sent yet, in your browser. We do not use advertising or third-party tracking cookies.
      </p>

      <h2>6. Who we share data with</h2>
      <p>
        We do not sell personal data. We share it only with service providers that run ABRI for
        us (hosting and email delivery), under their obligations to protect it, and where the law
        requires us to.
      </p>

      <h2>7. How long we keep it</h2>
      <p>
        We keep account data while your account is open and for a reasonable period afterwards
        to meet legal and record-keeping obligations. Listing data from public sources is kept
        while the listing is in the directory, and refreshed from those sources from time to
        time. We keep an activity log of changes our team makes, and of the main things members
        do: claims, profile and sign-in changes, opportunities, past work, connections,
        endorsements and feedback. It says what was done, by whom and when, not what your messages
        said, and only our team can see it. Entries are kept for up to 7 years, or 2 years for
        dealings between members, including after an account is deleted.
      </p>

      <h2>8. Your rights, and how to contact us</h2>
      <p>
        You may ask us what personal data we hold about you, ask us to correct it, or withdraw
        your consent to our processing it. Write to <b>{CONTACT_EMAIL}</b>. We will reply within
        21 days. If you are not satisfied with our reply, you may contact the Personal Data
        Protection Commissioner of Malaysia.
      </p>
      <p>
        See also our <Link to="/terms">Terms of use</Link>.
      </p>
    </InfoPage>
  );
}

export { Privacy };
