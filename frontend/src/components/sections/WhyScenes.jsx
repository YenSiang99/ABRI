import { useLayoutEffect, useRef, useState } from "react";
import { BadgeCheck, Check, FileText, Handshake, MapPin, Phone as PhoneIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import "./WhyScenes.css";

// The "Why ABRI" pictures (owner's brief, 5 Dec 2026): one made-up
// business, Lebuh Coffee, followed through the four things ABRI does, one
// chapter per card. Each chapter is a phone screen plus things floating
// beside it, in front of the phone or behind it. Their motion is plain CSS
// keyframes in WhyScenes.css on one shared cycle (--d); SceneStage pauses
// them and sets their time from the scroll, so scrolling a card in plays its
// chapter and scrolling back rewinds it.
//
// Everything is drawn on a fixed 560 x 420 stage, scaled to fit its box, so
// nothing inside reflows at different widths.

const STAGE_W = 560;
const STAGE_H = 420;
const CYCLE_MS = 7000;

// How far into its cycle each chapter's finished picture is: scrolling
// through a chapter plays its cycle from 0 to here, then holds.
const CHAPTER_END = [0.72, 0.7, 0.92, 0.55];

const clamp01 = (x) => Math.min(1, Math.max(0, x));

function Avatar({ children, gold, className }) {
  return <span className={cn("ws-av", gold && "ws-av-gold", className)}>{children}</span>;
}

function Profile({ meta = "Roaster · Penang" }) {
  return (
    <div className="ws-prof">
      <Avatar>LC</Avatar>
      <div className="min-w-0">
        <b>Lebuh Coffee</b>
        <small>{meta}</small>
      </div>
    </div>
  );
}

// ---- 01 Get verified: the owner sends the SSM document from the profile,
// and the badge turns from "Claimed" to "ABRI Verified".
const verify = {
  Screen: () => (
    <>
      <p className="ws-kicker">Your profile</p>
      <Profile />
      <div className="ws-pillslot">
        <span className="ws-pill ws-pill-grey v-claimed">Claimed</span>
        <span className="ws-pill ws-pill-gold v-verified">
          <BadgeCheck className="size-3.5" />
          ABRI Verified
        </span>
      </div>
      <div className="ws-skel">
        <i style={{ width: "90%" }} />
        <i style={{ width: "70%" }} />
        <i style={{ width: "80%" }} />
      </div>
      <div className="ws-btnslot">
        <div className="ws-btn ws-btn-dark v-cta">Get verified</div>
        <span className="ws-tap v-tap" />
      </div>
      <div className="ws-sheet v-sheet">
        <b>Upload your SSM document</b>
        <div className="ws-doc">
          <FileText className="size-4" />
          <span>SSM e-Info.pdf</span>
        </div>
        <div className="ws-bar">
          <i className="v-bar" />
        </div>
        <div className="ws-done v-done">
          <Check className="size-3.5" strokeWidth={3} />
          Sent for review
        </div>
      </div>
    </>
  ),
  Front: () => (
    <>
      <div className="ws-float ws-docfly v-fly">
        <FileText className="size-4" />
        SSM e-Info.pdf
      </div>
      <div className="ws-float ws-toast v-toast">
        <span className="ws-tick">
          <Check className="size-3.5" strokeWidth={3} />
        </span>
        <div>
          <b>SSM record matched</b>
          <small>Registered · Active</small>
        </div>
      </div>
    </>
  ),
};

// ---- 02 Earn endorsements: a customer hires them through ABRI, the job
// gets done, and the customer taps to endorse on their phone.
const endorse = {
  Screen: () => (
    <>
      <p className="ws-kicker">Order update</p>
      <Profile />
      <div className="ws-job">
        <b>Coffee for 120 guests</b>
        <div className="ws-bar">
          <i className="e-bar" />
        </div>
      </div>
      <ul className="ws-steps">
        {["Order confirmed", "Delivered to the venue", "Event done"].map((step, i) => (
          <li key={step}>
            <span className="ws-chk">
              <span className={`e-c${i + 1}`}>
                <Check className="size-2.5" strokeWidth={4} />
              </span>
            </span>
            {step}
          </li>
        ))}
      </ul>
      <div className="ws-btnslot">
        <div className="ws-btn ws-btn-dark e-btn">Endorse Lebuh Coffee</div>
        <div className="ws-btn ws-btn-gold e-btn2">
          <Check className="size-3.5" strokeWidth={3} />
          Endorsed
        </div>
        <span className="ws-tap e-tap" />
      </div>
    </>
  ),
  Front: () => (
    <>
      <div className="ws-float ws-chip e-hand">
        <Handshake className="size-4" />
        Hired through ABRI
      </div>
      <div className="ws-float ws-quote e-quote">
        <p>“Great coffee, and on time for all 120 guests.”</p>
        <small>Daniel T. · Penang</small>
        <div className="ws-count">
          <span>Endorsements</span>
          <span className="ws-num">
            <i className="e-n1">2</i>
            <i className="e-n2">3</i>
          </span>
        </div>
      </div>
    </>
  ),
};

// ---- 03 Get introduced: the happy customer introduces them to a bean
// grower, the two shake on it, and the work starts.
const introduce = {
  Screen: () => (
    <>
      <p className="ws-kicker">Introduction</p>
      <div className="ws-graph">
        <svg viewBox="0 0 182 150" className="ws-lines">
          <path className="ws-line i-l1" pathLength="1" d="M91 26 L38 112" />
          <path className="ws-line i-l2" pathLength="1" d="M91 26 L144 112" />
          <path className="ws-line ws-line-gold i-l3" pathLength="1" d="M58 112 L124 112" />
        </svg>
        <div className="ws-node" style={{ left: 91, top: 26 }}>
          <Avatar gold>DT</Avatar>
        </div>
        <div className="ws-node" style={{ left: 38, top: 112 }}>
          <Avatar>LC</Avatar>
          <small>Lebuh Coffee</small>
        </div>
        <div className="ws-node" style={{ left: 144, top: 112 }}>
          <Avatar>HB</Avatar>
          <small>Highland Beans</small>
        </div>
        <span className="ws-shake i-shake" style={{ left: 91, top: 112 }}>
          <Handshake className="size-4" />
        </span>
      </div>
      <div className="ws-msg i-msg">Daniel: Lebuh, meet Highland Beans.</div>
      <div className="ws-proj i-proj">
        <b>Monthly bean supply</b>
        <small>With Highland Beans</small>
        <div className="ws-bar">
          <i className="i-bar" />
        </div>
        <small className="ws-proj-state">Under way</small>
      </div>
    </>
  ),
  Front: () => (
    <div className="ws-float ws-chip ws-chip-r i-chip">
      <BadgeCheck className="size-4" />
      Introduction accepted
    </div>
  ),
};

// ---- 04 Tap your NFC card: at a meetup the owner taps their card on
// someone's phone, and the business card comes out of the top of the screen.
// The phone drops down the stage for this chapter (see phoneDrop).
const nfc = {
  Screen: () => (
    <>
      <div className="ws-idle n-idle">
        <svg viewBox="0 0 40 40" className="ws-nfc">
          <path d="M14 13a10 10 0 0 1 0 14M20 9a16 16 0 0 1 0 22M26 5a22 22 0 0 1 0 30" />
        </svg>
        Hold near an ABRI card
      </div>
      <div className="ws-contact n-contact">
        <p className="ws-kicker">Contact received</p>
        <div className="ws-btn ws-btn-gold">Save contact</div>
        <div className="ws-btn ws-btn-line">Message</div>
      </div>
    </>
  ),
  Back: () => (
    <div className="ws-bcard n-bc">
      <div className="flex items-center gap-2.5">
        <span className="ws-mark">A</span>
        <div className="min-w-0">
          <b>Aisyah Rahman</b>
          <small>Founder · Lebuh Coffee</small>
        </div>
      </div>
      <span className="ws-pill ws-pill-gold mt-3">
        <BadgeCheck className="size-3.5" />
        ABRI Verified
      </span>
      <div className="ws-bc-rows">
        <span>
          <PhoneIcon className="size-3" /> +60 12-xxx xxxx
        </span>
        <span>
          <MapPin className="size-3" /> George Town, Penang
        </span>
      </div>
    </div>
  ),
  Front: () => (
    <>
      <span className="ws-wave n-w1" />
      <span className="ws-wave n-w2" />
      <div className="ws-card n-card">
        <span className="ws-mark">A</span>
        <i />
      </div>
    </>
  ),
};

const CHAPTERS = [verify, endorse, introduce, nfc];
// The NFC chapter's phone sits lower, to make room for the business card
// coming out above it.
const NFC_CHAPTER = 3;
const PHONE_DROP = 182;

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// One chapter on its scaled stage. `at` is how far the reader has scrolled
// it in (0-1): the chapter's animations are paused and set to that point of
// their cycle, finished at 1. Without `at` the chapter loops by itself. With
// reduced motion it shows the finished picture either way.
function SceneStage({ index, at, className }) {
  const box = useRef(null);
  const stage = useRef(null);
  const [scale, setScale] = useState(1);
  const { Back, Screen, Front } = CHAPTERS[index];

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setScale(Math.min(el.clientWidth / STAGE_W, el.clientHeight / STAGE_H) || 1);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    const anims = stage.current?.getAnimations({ subtree: true }) ?? [];
    // No `at`: the chapter loops by itself, like a video.
    if (at == null && !reducedMotion()) {
      anims.forEach((a) => a.play());
      return;
    }
    const t = (at == null || reducedMotion() ? 1 : clamp01(at)) * CHAPTER_END[index] * CYCLE_MS;
    anims.forEach((a) => {
      a.pause();
      a.currentTime = t;
    });
  }, [at, index]);

  return (
    <div ref={box} className={cn("relative overflow-hidden", className)} aria-hidden>
      <div ref={stage} className="ws-stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        {Back && (
          <div className="ws-layer">
            <Back />
          </div>
        )}
        <div className="ws-phone" style={index === NFC_CHAPTER ? { transform: `translateY(${PHONE_DROP}px)` } : undefined}>
          <div className="ws-screen">
            <div className="ws-screen-layer">
              <Screen />
            </div>
            <span className="ws-notch" />
          </div>
        </div>
        <div className="ws-layer">
          <Front />
        </div>
      </div>
    </div>
  );
}

export { SceneStage };
