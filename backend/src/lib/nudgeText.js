import { LIMITS } from "./limits.js";

// The words of every follow-up email, and an example of each for the admin's
// Emails page. lib/nudges.js decides who gets them and when.
//
//   title, when: how the admin page names it
//   write(d, step): d is what the rule found, plus the member's business
//     `name` and `category`. step 2 is the second and last reminder.
//     It may add `stats`, big numbers, or `rows`, a short list
//     (lib/emailTemplate.js).
//   samples: made-up d's, one per version of the email worth seeing.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
const short = (text, max = 70) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

const row = (title, note) => ({ title: short(title), note });
// Up to three, and how many more there are.
const some = (titles) => [...titles.slice(0, 3).map((t) => row(t)), ...(titles.length > 3 ? [row(`${titles.length - 3} more`)] : [])];
const upgrade = (kind) => {
  const [free, plus] = [LIMITS[kind].free, LIMITS[kind].plus];
  return `${free} → ${plus ?? "no limit"}`;
};

const HERE = "What you wrote is saved in the browser you used.";
const ME = { name: "Kedai Baru", category: "Catering" };
const POST = { id: "example", title: "Lunch for 40 people every Friday" };

const TEXT = {
  confirm_email: {
    title: "Email not confirmed",
    when: "1 day and 3 days after signing up",
    write: ({ name, token }, step) => ({
      subject: step === 1 ? `One click left${name ? ` to claim ${name}` : " to join ABRI"}` : `${name ?? "Your ABRI account"} is still waiting for you`,
      heading: "One click and you're in",
      message: name ? `Confirm this email address to finish claiming ${name}.` : "Confirm this email address to finish joining ABRI.",
      rows: [
        { title: "Create your account", done: true },
        { title: "Confirm your email", done: false },
      ],
      path: `/verify-claim/${token}`,
      button: "Confirm my email",
    }),
    samples: [{ ...ME, token: "example" }],
  },
  no_business: {
    title: "No business claimed",
    when: "1 day and 5 days after signing up",
    write: (d, step) => ({
      subject: step === 1 ? "Is your business already on ABRI?" : "Your ABRI account has no business yet",
      heading: "Find your business",
      message: "Many Malaysian businesses are already listed. Search for yours and claim it, or add it if it isn't there.",
      rows: [
        { title: "Create your account", done: true },
        { title: "Claim your business", note: "Free", done: false },
      ],
      path: "/app",
      button: "Find my business",
    }),
    samples: [{}],
  },
  documents: {
    title: "No SSM documents sent",
    when: "2 days and 7 days after claiming",
    write: ({ name }, step) => ({
      subject: step === 1 ? "You're one document away from ABRI Verified" : `Get ${name} verified`,
      heading: "One document to go",
      message: `Send ${name}'s SSM number and document. We'll check it, usually within a couple of working days, and then you can reply, post and connect.`,
      rows: [
        { title: "Claim your business", done: true },
        { title: "Send your SSM document", note: "Free", done: false },
        { title: "ABRI Verified", done: false },
      ],
      path: "/app/settings/verification",
      button: "Send my SSM document",
    }),
    samples: [ME],
  },
  draft: {
    title: "Post or reply not sent",
    when: "1 day after they stopped writing",
    write: ({ name, replyTo }) =>
      replyTo
        ? {
            subject: "Your reply hasn't been sent yet",
            heading: "Ready to send it?",
            message: `You started a reply, and they're still looking. ${HERE}`,
            rows: [row(replyTo.title, "Still open")],
            path: `/app/opportunities/${replyTo.id}`,
            button: "Finish my reply",
          }
        : {
            subject: "Your opportunity is still waiting to be posted",
            heading: "Ready to post it?",
            message: `You started writing what ${name} needs. ${HERE}`,
            path: "/app/opportunities?post=1",
            button: "Finish my post",
          },
    samples: [ME, { ...ME, replyTo: POST }],
  },
  plan: {
    title: "Looked at the plans",
    when: "2 days after, Free members only",
    write: () => ({
      subject: "Still thinking about Plus?",
      heading: "What Plus gives you",
      message: "Here's what changes from Free. Questions? Just reply to this email.",
      rows: [
        row("Replies a month", upgrade("replies")),
        row("Posts open at once", upgrade("openPosts")),
        row("Connection requests a month", upgrade("requests")),
      ],
      path: "/app/settings/plan",
      button: "Compare plans",
    }),
    samples: [ME],
  },
  new_replies: {
    title: "New replies to their opportunity",
    when: "Same day, once a day at most",
    write({ businesses, posts }) {
      const one = posts.length === 1;
      const said = `${plural(businesses, "business", "businesses")} replied to your ${one ? "opportunity" : "opportunities"}`;
      return {
        subject: said,
        heading: said,
        message: "They'd like to help. See what they offer.",
        rows: some(posts.map((p) => p.title)),
        path: one ? `/app/opportunities/${posts[0].id}` : "/app/opportunities?tab=mine",
        button: "Read the replies",
      };
    },
    samples: [{ ...ME, businesses: 3, posts: [POST] }],
  },
  choose: {
    title: "Replies, but nobody chosen",
    when: "7 days after the first reply",
    write({ post, replies }) {
      const said = `${plural(replies, "business is", "businesses are")} waiting to hear from you`;
      return {
        subject: said,
        heading: said,
        message: "Choose one, or close the post if you no longer need it.",
        rows: [row(post.title, plural(replies, "reply", "replies"))],
        path: `/app/opportunities/${post.id}`,
        button: "See the replies",
      };
    },
    samples: [{ ...ME, post: POST, replies: 3 }],
  },
  chosen: {
    title: "Chosen for a job",
    when: "Straight away, any hour",
    write: ({ name, by, post }) => ({
      subject: `${by} chose you`,
      heading: `${by} chose you`,
      message: `They picked ${name} for this job. Get in touch to agree the details.`,
      rows: [row(post.title)],
      path: `/app/opportunities/${post.id}`,
      button: "See the job",
    }),
    samples: [{ ...ME, by: "Studio Contoh", post: POST }],
  },
  waiting: {
    title: "Requests waiting for an answer",
    when: "After 3 days, all in one email",
    write: ({ name, items }) => ({
      subject: `Waiting for your answer: ${list(items)}`,
      heading: "Other businesses are waiting for you",
      message: `These are for ${name}. It takes a minute to answer.`,
      rows: items.map((i) => row(i)),
      path: "/app/inbox",
      button: "Open my inbox",
    }),
    samples: [{ ...ME, items: ["2 connection requests", "1 endorsement"] }],
  },
  complete: {
    title: "Job not marked completed",
    when: "30 days after choosing a business",
    write: ({ chose, post }) => ({
      subject: `Is the job with ${chose} finished?`,
      heading: "Is this job finished?",
      message: "If it's done, mark it completed and it becomes past work on both your profiles. If not, there's nothing to do.",
      rows: [row(post.title, chose)],
      path: `/app/opportunities/${post.id}`,
      button: "Mark it completed",
    }),
    samples: [{ ...ME, chose: "Dapur Contoh", post: POST }],
  },
  feedback: {
    title: "No feedback left",
    when: "3 days after the job, to the business that hired",
    write: ({ did, job }) => ({
      subject: `How did ${did} do?`,
      heading: `How did ${did} do?`,
      message: "Pick a couple of words and say how it went. It helps them, and the next business that hires them.",
      rows: job ? [row(job)] : [],
      path: "/app/inbox",
      button: "Leave feedback",
    }),
    samples: [{ ...ME, did: "Dapur Contoh", job: POST.title }],
  },
  verified: {
    title: "Just became ABRI Verified",
    when: "Straight away, any hour",
    write: ({ name }) => ({
      subject: "You're ABRI Verified",
      heading: "You're ABRI Verified",
      message: `${name} now carries the badge. Here's what you can do.`,
      rows: ["Reply to opportunities", "Post what you need", "Connect with other businesses"].map((title) => ({ title, done: true })),
      path: "/app/opportunities",
      button: "See open opportunities",
    }),
    samples: [ME],
  },
  profile: {
    title: "Profile not finished",
    when: "5 days after claiming",
    write: ({ name, missing }) => ({
      subject: `${name} is missing ${list(missing)}`,
      heading: "Finish your profile",
      message: "It's the first thing other businesses see, and fuller profiles come up higher in the directory.",
      rows: missing.map((m) => ({ title: `Add ${m}`, done: false })),
      path: "/app/profile",
      button: "Finish my profile",
    }),
    samples: [{ ...ME, missing: ["a logo", "a description"] }],
  },
  views: {
    title: "Profile views",
    when: "Monthly, only if there were some",
    write({ name, viewers }) {
      const said = `${plural(viewers, "business", "businesses")} viewed you this month`;
      return {
        subject: said,
        heading: "Your month on ABRI",
        message: `How many businesses opened ${name}'s profile in the last 30 days.`,
        stats: [{ n: viewers, label: viewers === 1 ? "business viewed you" : "businesses viewed you" }],
        path: "/app/profile/viewers",
        button: "See my profile views",
      };
    },
    samples: [{ ...ME, viewers: 12 }],
  },
  opportunities: {
    title: "New opportunities in their category",
    when: "Weekly, only if there are some",
    write: ({ category, posts }) => ({
      subject: `${plural(posts.length, "new opportunity", "new opportunities")} in ${category}`,
      heading: "New this week",
      message: `Businesses looking for help in ${category}.`,
      rows: some(posts.map((p) => p.title)),
      path: posts.length === 1 ? `/app/opportunities/${posts[0].id}` : `/app/opportunities?category=${encodeURIComponent(category)}`,
      button: posts.length === 1 ? "See it" : "See them all",
    }),
    samples: [{ ...ME, posts: [POST, { id: "b", title: "Buffet for an office opening" }, { id: "c", title: "Weekly fruit boxes" }] }],
  },
  away: {
    title: "Not logged in for a month",
    when: "After 30 days, only if something happened",
    write({ category, viewers, posts }) {
      const news = [
        viewers && `${plural(viewers, "business", "businesses")} viewed your profile`,
        posts && `${plural(posts, "new opportunity", "new opportunities")} came up in ${category}`,
      ].filter(Boolean);
      return {
        subject: `${news[0]} while you were away`,
        heading: "While you were away",
        message: "Here's what happened since you were last here.",
        stats: [
          viewers && { n: viewers, label: viewers === 1 ? "business viewed you" : "businesses viewed you" },
          posts && { n: posts, label: `new in ${category}` },
        ].filter(Boolean),
        path: viewers ? "/app/profile/viewers" : `/app/opportunities?category=${encodeURIComponent(category)}`,
        button: "Take a look",
      };
    },
    samples: [{ ...ME, viewers: 4, posts: 2 }],
  },
};

export { TEXT, plural };
