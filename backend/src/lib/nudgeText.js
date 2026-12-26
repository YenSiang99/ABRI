import { LIMITS } from "./limits.js";

// The words of every follow-up email, and an example of each for the admin's
// Emails page. lib/nudges.js decides who gets them and when.
//
//   title, when: how the admin page names it
//   write(d, step): d is what the rule found, plus the member's business
//     `name` and `category`. step 2 is the second and last reminder.
//   samples: made-up d's, one per version of the email worth seeing.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
const short = (text, max = 70) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const quoted = (titles) => titles.slice(0, 3).map((t) => `“${short(t)}”`);

const HERE = "What you wrote is saved in the browser you used.";
const ME = { name: "Kedai Baru", category: "Catering" };
const POST = { id: "example", title: "Lunch for 40 people every Friday" };

const TEXT = {
  confirm_email: {
    title: "Email not confirmed",
    when: "1 day and 3 days after signing up",
    write: ({ name, token }, step) => ({
      subject: step === 1 ? `One click left${name ? ` to claim ${name}` : " to join ABRI"}` : `${name ?? "Your ABRI account"} is still waiting for you`,
      heading: "Confirm your email",
      message: name
        ? `Your claim on ${name} is ready. Confirm this email address and you're in.`
        : "Your account is ready. Confirm this email address and you're in.",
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
      message: "Many Malaysian businesses are already listed. Search for yours and claim it, or add it if it isn't there. It's free.",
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
      message: `Send ${name}'s SSM number and document, and we'll check it, usually within a couple of working days. Then you can reply, post and connect. It's free.`,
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
            message: `You started a reply to “${replyTo.title}”, and it's still open. ${HERE}`,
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
      message: `${LIMITS.replies.plus} replies a month instead of ${LIMITS.replies.free}, and as many open posts and connection requests as you like. Questions? Just reply to this email.`,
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
        message: one
          ? `They'd like to help with “${posts[0].title}”. See what they offer.`
          : `New replies on ${list(posts.length > 3 ? [...quoted(posts.map((p) => p.title)), "more"] : quoted(posts.map((p) => p.title)))}.`,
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
        message: `They replied to “${post.title}”. Choose one, or close the post if you no longer need it.`,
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
      message: `They picked ${name} for “${post.title}”. Get in touch to agree the details.`,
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
      message: `${name} has ${list(items)}. It takes a minute to answer.`,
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
      message: `You chose ${chose} for “${post.title}”. If it's done, mark it completed and it becomes past work on both your profiles. If not, there's nothing to do.`,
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
      message: `${job ? `They finished “${job}”` : "They finished a job for you"}. Pick a couple of words and say how it went. It helps them, and the next business that hires them.`,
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
      message: `${name} now carries the badge. You can reply to opportunities, post what you need and connect with other businesses.`,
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
      message: `${name} is still missing ${list(missing)}. It's the first thing other businesses see, and fuller profiles come up higher in the directory.`,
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
        heading: said,
        message: `That's how many opened ${name}'s profile in the last 30 days.`,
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
      message: `Businesses are looking for: ${list(posts.length > 3 ? [...quoted(posts.map((p) => p.title)), `${posts.length - 3} more`] : quoted(posts.map((p) => p.title)))}.`,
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
        message: `${list(news)}.`,
        path: viewers ? "/app/profile/viewers" : `/app/opportunities?category=${encodeURIComponent(category)}`,
        button: "Take a look",
      };
    },
    samples: [{ ...ME, viewers: 4, posts: 2 }],
  },
};

export { TEXT, plural };
