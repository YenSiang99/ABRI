import { Link } from "react-router-dom";

import logoWhite from "@/assets/home/logo-white.png";

// The black footer from "ABRI Website – Light BG" (Dec 2026): the logo and
// one row of links on the left, the small print on the right; stacked on a
// phone. Black in both themes.
const FOOTER_LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { to: "/about", label: "About" },
  { to: "/faq", label: "FAQ" },
  { to: "/contact", label: "Contact" },
  { to: "/privacy", label: "Privacy" },
  { to: "/terms", label: "Terms" },
];

const LINK = "text-[17px] text-white transition-colors hover:text-yellow lg:text-[15px]";

function Footer() {
  return (
    <footer className="relative overflow-hidden bg-black text-white">
      {/* The design's purple and pink, glowing up from the bottom corners. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_120%_at_0%_100%,rgba(133,6,101,0.45),transparent_70%),radial-gradient(55%_120%_at_100%_100%,rgba(98,56,194,0.5),transparent_70%)]"
      />
      <div className="relative mx-auto flex w-full max-w-[1720px] flex-col gap-10 px-5 pt-12 pb-12 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:px-[60px] lg:py-14 2xl:px-[100px]">
        <div className="flex flex-col gap-10 lg:flex-row lg:items-center lg:gap-11">
          <Link to="/" aria-label="ABRI home" className="w-fit">
            <img src={logoWhite} alt="ABRI" className="h-[58px] w-auto" />
          </Link>
          <nav aria-label="Footer" className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:gap-x-10 lg:gap-y-3">
            {FOOTER_LINKS.map((link) =>
              link.to ? (
                <Link key={link.label} to={link.to} className={LINK}>
                  {link.label}
                </Link>
              ) : (
                <a key={link.label} href={link.href} className={LINK}>
                  {link.label}
                </a>
              ),
            )}
          </nav>
        </div>

        <div className="space-y-1 text-[15px] leading-relaxed text-white/85 lg:text-right lg:text-[14px]">
          <p>© 2026 ABRI. Prelaunch preview. Photography is illustrative, not actual ABRI members.</p>
          {/* Required by the data licences: OpenStreetMap's ODbL and Overture
              Maps' terms both ask for a visible credit wherever their data
              is shown. */}
          <p>
            Listing data includes{" "}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="hover:text-yellow">
              © OpenStreetMap contributors
            </a>{" "}
            and{" "}
            <a href="https://overturemaps.org" target="_blank" rel="noreferrer" className="hover:text-yellow">
              Overture Maps Foundation
            </a>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

export { Footer };
