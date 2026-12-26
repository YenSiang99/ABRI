import { prisma } from "../prisma.js";
import { LIMITS, assertRoom } from "./limits.js";
import { mailReady, sendVerificationEmail } from "./mailer.js";
import { randomToken } from "./secrets.js";
import { ENDORSABLE_VERIFICATION_LEVELS } from "./verificationLevels.js";
import { profileCompleteness } from "./profileCompleteness.js";

// FOLLOW-UP EMAILS: a short note when something is waiting for a member, or
// was started and left. The aim is one useful email, not many, so:
//
//   - at most one a day and two in seven days, per person. "Somebody replied"
//     and "you were chosen" don't count: those are news they'd want at once.
//   - at most two about the same thing, and none once it's done.
//   - weekdays, 9am to 6pm in Malaysia. Being chosen and being verified are
//     the exceptions: they go out as they happen.
//   - every one can be stopped from the email itself or in Settings.
//   - real names and numbers only. Nothing to say means no email.
//
// Each rule below finds who is due; everything above is applied in one place,
// runNudges. The order of RULES is the priority when somebody is due several.

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MYT_MS = 8 * HOUR;
// How long after its day a reminder is still worth sending. Also what stops
// the first run from writing to people about things from months ago.
const GRACE_DAYS = 14;
const PER_WEEK = 2;
const FROM_HOUR = 9;
const TO_HOUR = 18;

// What the switches in Settings control: the Account column and its name.
const GROUPS = {
  waiting: { column: "mailWaiting", label: "when somebody is waiting for you" },
  reminders: { column: "mailReminders", label: "reminders to finish something" },
  news: { column: "mailNews", label: "news and summaries" },
};

const ago = (now, days) => new Date(now.getTime() - days * DAY);
const local = (d) => new Date(d.getTime() + MYT_MS);
const localDay = (d) => local(d).toISOString().slice(0, 10);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (items) => new Intl.ListFormat("en-GB", { type: "conjunction" }).format(items);
const short = (text, max = 70) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const verified = (business) => ENDORSABLE_VERIFICATION_LEVELS.has(business.verificationLevel);

function inSendingHours(now) {
  const d = local(now);
  const weekday = d.getUTCDay() >= 1 && d.getUTCDay() <= 5;
  return weekday && d.getUTCHours() >= FROM_HOUR && d.getUTCHours() < TO_HOUR;
}

// The people who run these businesses, each with the business.
const owners = (businessWhere) =>
  prisma.account.findMany({
    where: { isAdmin: false, emailVerified: true, claimStatus: "approved", business: { is: businessWhere } },
    include: { business: true },
  });

async function ownersById(businessIds) {
  const accounts = businessIds.length ? await owners({ id: { in: [...new Set(businessIds)] } }) : [];
  return (businessId) => accounts.filter((a) => a.businessId === businessId);
}

// When a reminder's window is open: from `first` days after it happened until
// GRACE_DAYS after `last`.
const between = (now, first, last = first) => ({ gte: ago(now, last + GRACE_DAYS), lte: ago(now, first) });

const lastSent = async (accountIds, kind) => {
  const rows = await prisma.nudge.groupBy({
    by: ["accountId"],
    where: { accountId: { in: accountIds }, kind },
    _max: { sentAt: true },
  });
  return new Map(rows.map((r) => [r.accountId, r._max.sentAt]));
};

// Open posts this business could answer, newest first.
const openFor = (business, since) =>
  prisma.opportunity.findMany({
    where: {
      status: "open",
      category: business.category,
      createdAt: { gt: since },
      postedById: { not: business.id },
      replies: { none: { businessId: business.id } },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true },
  });

const viewersSince = (businessId, since) =>
  prisma.profileView.count({ where: { viewedId: businessId, lastViewedAt: { gt: since } } });

// What other businesses are waiting for this one to answer.
async function waitingFor(business, createdAt) {
  const id = business.id;
  // On Free with no room left they can't accept another, so don't ask.
  const room = await assertRoom(business, "acceptedEndorsements").then(() => true, () => false);
  const either = [{ businessAId: id }, { businessBId: id }];
  const [connections, endorsements, work] = await Promise.all([
    prisma.connection.count({ where: { status: "pending", requestedById: { not: id }, OR: either, createdAt } }),
    room && verified(business) ? prisma.endorsement.count({ where: { toBusinessId: id, status: "pending", lastActionAt: createdAt } }) : 0,
    prisma.portfolioEntry.count({ where: { status: "pending", proposedById: { not: id }, OR: either, NOT: { hiddenFor: { has: id } }, createdAt } }),
  ]);
  return [
    connections && plural(connections, "connection request", "connection requests"),
    endorsements && plural(endorsements, "endorsement", "endorsements"),
    work && plural(work, "past job to confirm", "past jobs to confirm"),
  ].filter(Boolean);
}

// Each rule: find(now) returns [{ account, key, since, mail(step) }].
//   days     when it is due, counted from `since`; two numbers, two reminders
//   anytime  goes out as it happens, whatever the hour or the weekly limit
//   free     doesn't use up the weekly limit
// mail() runs only once the email is really going, and may still return null.
const RULES = [
  {
    kind: "chosen",
    group: "waiting",
    days: [0],
    anytime: true,
    free: true,
    async find(now) {
      const replies = await prisma.opportunityReply.findMany({
        where: { status: "picked", pickedAt: { gte: ago(now, 2) }, opportunity: { status: "in_progress" } },
        include: { opportunity: { include: { postedBy: { select: { name: true } } } } },
      });
      const of = await ownersById(replies.map((r) => r.businessId));
      return replies.flatMap(({ businessId, pickedAt, opportunity: o }) =>
        of(businessId).map((account) => ({
          account,
          key: o.id,
          since: pickedAt,
          mail: () => ({
            subject: `${o.postedBy.name} chose you`,
            heading: `${o.postedBy.name} chose you`,
            message: `They picked ${account.business.name} for “${o.title}”. Get in touch to agree the details.`,
            path: `/app/opportunities/${o.id}`,
            button: "See the job",
          }),
        })),
      );
    },
  },
  {
    kind: "verified",
    group: "news",
    days: [0],
    anytime: true,
    async find(now) {
      const events = await prisma.activityEvent.findMany({
        where: { type: "ssm_verified", createdAt: { gte: ago(now, 2) } },
      });
      const of = await ownersById(events.map((e) => e.businessId));
      return events.flatMap((e) =>
        of(e.businessId)
          .filter((a) => verified(a.business))
          .map((account) => ({
            account,
            key: e.businessId,
            since: e.createdAt,
            mail: () => ({
              subject: "You're ABRI Verified",
              heading: "You're ABRI Verified",
              message: `${account.business.name} now carries the badge. You can reply to opportunities, post what you need and connect with other businesses.`,
              path: "/app/opportunities",
              button: "See open opportunities",
            }),
          })),
      );
    },
  },
  {
    // One email a day at most, covering every reply since the last one that
    // they haven't already seen in the app.
    kind: "new_replies",
    group: "waiting",
    days: [0],
    free: true,
    async find(now) {
      const events = await prisma.activityEvent.findMany({
        where: { type: "opportunity_reply", readAt: null, createdAt: { gte: ago(now, 4) }, opportunity: { is: { status: "open" } } },
        include: { opportunity: { include: { replies: { where: { status: "pending" }, select: { businessId: true } } } } },
      });
      // A withdrawn reply leaves its notification behind.
      const live = events.filter((e) => e.opportunity.replies.some((r) => r.businessId === e.actorBusinessId));
      const accounts = await owners({ id: { in: [...new Set(live.map((e) => e.businessId))] } });
      const last = await lastSent(accounts.map((a) => a.id), "new_replies");
      return accounts.flatMap((account) => {
        const mine = live.filter((e) => e.businessId === account.businessId && !(e.createdAt <= last.get(account.id)));
        if (!mine.length) return [];
        const who = new Set(mine.map((e) => e.actorBusinessId)).size;
        const posts = [...new Map(mine.map((e) => [e.opportunityId, e.opportunity])).values()];
        const one = posts.length === 1;
        const said = `${plural(who, "business", "businesses")} replied to your ${one ? "opportunity" : "opportunities"}`;
        return {
          account,
          key: localDay(now),
          since: now,
          mail: () => ({
            subject: said,
            heading: said,
            message: one
              ? `They'd like to help with “${posts[0].title}”. See what they offer.`
              : `New replies on ${list(posts.slice(0, 3).map((p) => `“${short(p.title)}”`))}${posts.length > 3 ? " and more" : ""}.`,
            path: one ? `/app/opportunities/${posts[0].id}` : "/app/opportunities?tab=mine",
            button: "Read the replies",
          }),
        };
      });
    },
  },
  {
    kind: "waiting",
    group: "waiting",
    days: [0],
    async find(now) {
      // Requests lapse after 14 days, so nothing older than 13.
      const createdAt = { gte: ago(now, 13), lte: ago(now, 3) };
      const other = { select: { businessAId: true, businessBId: true, requestedById: true } };
      const [connections, endorsements, work] = await Promise.all([
        prisma.connection.findMany({ where: { status: "pending", createdAt }, ...other }),
        prisma.endorsement.findMany({ where: { status: "pending", lastActionAt: createdAt }, select: { toBusinessId: true } }),
        prisma.portfolioEntry.findMany({
          where: { status: "pending", businessBId: { not: null }, createdAt },
          select: { businessAId: true, businessBId: true, proposedById: true },
        }),
      ]);
      const notBy = (row, by) => (row.businessAId === by ? row.businessBId : row.businessAId);
      const accounts = await owners({
        id: {
          in: [
            ...new Set([
              ...connections.map((c) => notBy(c, c.requestedById)),
              ...endorsements.map((e) => e.toBusinessId),
              ...work.map((w) => notBy(w, w.proposedById)),
            ]),
          ],
        },
      });
      const last = await lastSent(accounts.map((a) => a.id), "waiting");
      const due = [];
      for (const account of accounts) {
        // Each thing is mentioned once: only what has come due since then.
        const before = last.get(account.id);
        const from = before ? new Date(Math.max(createdAt.gte, ago(before, 3))) : createdAt.gte;
        const items = await waitingFor(account.business, { gt: from, lte: createdAt.lte });
        if (!items.length) continue;
        due.push({
          account,
          key: localDay(now),
          since: now,
          mail: () => ({
            subject: `Waiting for your answer: ${list(items)}`,
            heading: "Other businesses are waiting for you",
            message: `${account.business.name} has ${list(items)}. It takes a minute to answer.`,
            path: "/app/inbox",
            button: "Open my inbox",
          }),
        });
      }
      return due;
    },
  },
  {
    kind: "choose",
    group: "waiting",
    days: [7],
    async find(now) {
      const posts = await prisma.opportunity.findMany({
        where: { status: "open", replies: { some: { status: "pending", createdAt: between(now, 7) } } },
        include: { replies: { where: { status: "pending" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } } },
      });
      const of = await ownersById(posts.map((o) => o.postedById));
      return posts.flatMap((o) =>
        of(o.postedById).map((account) => ({
          account,
          key: o.id,
          since: o.replies[0].createdAt,
          mail: () => {
            const n = plural(o.replies.length, "business is", "businesses are");
            return {
              subject: `${n} waiting to hear from you`,
              heading: `${n} waiting to hear from you`,
              message: `They replied to “${o.title}”. Choose one, or close the post if you no longer need it.`,
              path: `/app/opportunities/${o.id}`,
              button: "See the replies",
            };
          },
        })),
      );
    },
  },
  {
    kind: "confirm_email",
    group: "reminders",
    days: [1, 3],
    unconfirmed: true,
    async find(now) {
      const accounts = await prisma.account.findMany({
        where: { isAdmin: false, emailVerified: false, createdAt: between(now, 1, 3) },
        include: { business: true },
      });
      return accounts.map((account) => ({
        account,
        key: "account",
        since: account.createdAt,
        async mail(step) {
          const name = account.business?.name;
          return {
            subject: step === 1 ? `One click left${name ? ` to claim ${name}` : " to join ABRI"}` : `${name ?? "Your ABRI account"} is still waiting for you`,
            heading: "Confirm your email",
            message: name
              ? `Your claim on ${name} is ready. Confirm this email address and you're in.`
              : "Your account is ready. Confirm this email address and you're in.",
            path: `/verify-claim/${await confirmLink(account, now)}`,
            button: "Confirm my email",
          };
        },
      }));
    },
  },
  {
    kind: "documents",
    group: "reminders",
    days: [2, 7],
    async find(now) {
      const accounts = await owners({ verificationLevel: "L1", ssm: null });
      return accounts.map((account) => ({
        account,
        key: account.businessId,
        since: account.claimApprovedAt ?? account.createdAt,
        mail: (step) => ({
          subject: step === 1 ? "You're one document away from ABRI Verified" : `Get ${account.business.name} verified`,
          heading: "One document to go",
          message: `Send ${account.business.name}'s SSM number and document, and we'll check it, usually within a couple of working days. Then you can reply, post and connect. It's free.`,
          path: "/app/settings/verification",
          button: "Send my SSM document",
        }),
      }));
    },
  },
  {
    kind: "no_business",
    group: "reminders",
    days: [1, 5],
    async find(now) {
      const accounts = await prisma.account.findMany({
        where: {
          isAdmin: false,
          emailVerified: true,
          businessId: null,
          claimStatus: null,
          createdAt: between(now, 1, 5),
        },
      });
      return accounts.map((account) => ({
        account,
        key: "account",
        since: account.createdAt,
        mail: (step) => ({
          subject: step === 1 ? "Is your business already on ABRI?" : "Your ABRI account has no business yet",
          heading: "Find your business",
          message: "Many Malaysian businesses are already listed. Search for yours and claim it, or add it if it isn't there. It's free.",
          path: "/app",
          button: "Find my business",
        }),
      }));
    },
  },
  {
    kind: "draft",
    group: "reminders",
    days: [1],
    async find(now) {
      const left = await prisma.unfinishedAction.findMany({
        where: { kind: { in: ["post", "reply"] }, at: between(now, 1), account: { isAdmin: false, emailVerified: true, claimStatus: "approved" } },
        include: { account: { include: { business: true } } },
      });
      const due = [];
      for (const { id, kind, key, at, account } of left) {
        const { business } = account;
        // Until they're verified it couldn't be sent anyway.
        if (!business || !verified(business)) continue;
        if (!(await assertRoom(business, kind === "post" ? "openPosts" : "replies").then(() => true, () => false))) continue;
        const candidate = { account, key: id, since: at };
        const here = "What you wrote is saved in the browser you used.";
        if (kind === "post") {
          const posted = await prisma.opportunity.count({ where: { postedById: business.id, createdAt: { gt: new Date(at.getTime() - HOUR) } } });
          if (posted) continue;
          candidate.mail = () => ({
            subject: "Your opportunity is still waiting to be posted",
            heading: "Ready to post it?",
            message: `You started writing what ${business.name} needs. ${here}`,
            path: "/app/opportunities?post=1",
            button: "Finish my post",
          });
        } else {
          const o = await prisma.opportunity.findFirst({
            where: { id: key, status: "open", replies: { none: { businessId: business.id } } },
            select: { id: true, title: true },
          });
          if (!o) continue;
          candidate.mail = () => ({
            subject: "Your reply hasn't been sent yet",
            heading: "Ready to send it?",
            message: `You started a reply to “${o.title}”, and it's still open. ${here}`,
            path: `/app/opportunities/${o.id}`,
            button: "Finish my reply",
          });
        }
        due.push(candidate);
      }
      return due;
    },
  },
  {
    kind: "feedback",
    group: "reminders",
    days: [3],
    async find(now) {
      // The same jobs the Inbox asks about (GET /portfolio/feedback/waiting).
      const jobs = await prisma.portfolioEntry.findMany({
        where: { status: "confirmed", confirmedAt: between(now, 3), serviceProvidedById: { not: null }, businessBId: { not: null } },
        include: {
          businessA: { select: { id: true, name: true } },
          businessB: { select: { id: true, name: true } },
          feedback: { select: { fromBusinessId: true } },
          opportunity: { select: { title: true, problemReports: { select: { fromBusinessId: true } } } },
        },
      });
      const open = jobs.flatMap((e) => {
        const [hired, did] = e.businessAId === e.serviceProvidedById ? [e.businessB, e.businessA] : [e.businessA, e.businessB];
        const done =
          e.hiddenFor.includes(hired.id) ||
          e.feedback.some((f) => f.fromBusinessId === hired.id) ||
          e.opportunity?.problemReports.some((r) => r.fromBusinessId === hired.id);
        return done ? [] : [{ e, hired, did, title: e.title ?? e.opportunity?.title ?? e.service }];
      });
      const of = await ownersById(open.map((j) => j.hired.id));
      return open.flatMap(({ e, hired, did, title }) =>
        of(hired.id).map((account) => ({
          account,
          key: e.id,
          since: e.confirmedAt,
          mail: () => ({
            subject: `How did ${did.name} do?`,
            heading: `How did ${did.name} do?`,
            message: `${title ? `They finished “${title}”` : "They finished a job for you"}. Pick a couple of words and say how it went. It helps them, and the next business that hires them.`,
            path: "/app/inbox",
            button: "Leave feedback",
          }),
        })),
      );
    },
  },
  {
    kind: "complete",
    group: "reminders",
    days: [30],
    async find(now) {
      const replies = await prisma.opportunityReply.findMany({
        where: { status: "picked", pickedAt: between(now, 30), opportunity: { status: "in_progress" } },
        include: { business: { select: { name: true } }, opportunity: true },
      });
      const of = await ownersById(replies.map((r) => r.opportunity.postedById));
      return replies.flatMap(({ pickedAt, business, opportunity: o }) =>
        of(o.postedById).map((account) => ({
          account,
          key: o.id,
          since: pickedAt,
          mail: () => ({
            subject: `Is the job with ${business.name} finished?`,
            heading: "Is this job finished?",
            message: `You chose ${business.name} for “${o.title}”. If it's done, mark it completed and it becomes past work on both your profiles. If not, there's nothing to do.`,
            path: `/app/opportunities/${o.id}`,
            button: "Mark it completed",
          }),
        })),
      );
    },
  },
  {
    kind: "profile",
    group: "reminders",
    days: [5],
    async find() {
      const what = { logo: "a logo", description: "a description", services: "services" };
      const accounts = await owners({ OR: [{ logoKey: null }, { description: null }, { description: "" }, { services: { isEmpty: true } }] });
      return accounts.flatMap((account) => {
        const missing = profileCompleteness(account.business).items.filter((i) => !i.done && what[i.key]);
        if (!missing.length) return [];
        const names = list(missing.map((i) => what[i.key]));
        return {
          account,
          key: account.businessId,
          since: account.claimApprovedAt ?? account.createdAt,
          mail: () => ({
            subject: `${account.business.name} is missing ${names}`,
            heading: "Finish your profile",
            message: `${account.business.name} is still missing ${names}. It's the first thing other businesses see, and fuller profiles come up higher in the directory.`,
            path: "/app/profile",
            button: "Finish my profile",
          }),
        };
      });
    },
  },
  {
    kind: "plan",
    group: "news",
    days: [2],
    async find(now) {
      const looked = await prisma.unfinishedAction.findMany({
        where: {
          kind: "plan",
          at: between(now, 2),
          account: {
            isAdmin: false,
            emailVerified: true,
            claimStatus: "approved",
            business: {
              is: {
                membershipTier: "free",
                isFoundingMember: false,
                pendingMembershipTier: null,
                upgradeRequests: { none: { status: "open" } },
              },
            },
          },
        },
        include: { account: { include: { business: true } } },
      });
      return looked.map(({ account, at }) => ({
        account,
        key: "plus",
        since: at,
        mail: () => ({
          subject: "Still thinking about Plus?",
          heading: "What Plus gives you",
          message: `${LIMITS.replies.plus} replies a month instead of ${LIMITS.replies.free}, and as many open posts and connection requests as you like. Questions? Just reply to this email.`,
          path: "/app/settings/plan",
          button: "Compare plans",
        }),
      }));
    },
  },
  {
    // Away a month, and something happened meanwhile.
    kind: "away",
    group: "news",
    days: [30],
    async find(now) {
      const accounts = (await owners({})).filter((a) => a.lastSeenAt && a.lastSeenAt <= ago(now, 30) && a.lastSeenAt >= ago(now, 30 + GRACE_DAYS));
      const due = [];
      for (const account of accounts) {
        const { business, lastSeenAt } = account;
        const [viewers, posts] = await Promise.all([viewersSince(business.id, lastSeenAt), openFor(business, lastSeenAt)]);
        const news = [
          viewers && `${plural(viewers, "business", "businesses")} viewed your profile`,
          posts.length && `${plural(posts.length, "new opportunity", "new opportunities")} came up in ${business.category}`,
        ].filter(Boolean);
        if (!news.length) continue;
        due.push({
          account,
          key: localDay(lastSeenAt),
          since: lastSeenAt,
          mail: () => ({
            subject: `${news[0]} while you were away`,
            heading: "While you were away",
            message: `${list(news)}.`,
            path: viewers ? "/app/profile/viewers" : `/app/opportunities?category=${encodeURIComponent(business.category)}`,
            button: "Take a look",
          }),
        });
      }
      return due;
    },
  },
  {
    // Weekly, and only posts they haven't been emailed about.
    kind: "opportunities",
    group: "news",
    days: [0],
    async find(now) {
      const accounts = (await owners({})).filter((a) => !isAway(a, now));
      const last = await lastSent(accounts.map((a) => a.id), "opportunities");
      const due = [];
      for (const account of accounts) {
        const before = last.get(account.id);
        if (before && now - before < 6.5 * DAY) continue;
        const { business } = account;
        const posts = await openFor(business, ago(now, 7));
        if (!posts.length) continue;
        due.push({
          account,
          key: localDay(now),
          since: now,
          mail: () => ({
            subject: `${plural(posts.length, "new opportunity", "new opportunities")} in ${business.category}`,
            heading: "New this week",
            message: `Businesses are looking for: ${list(posts.slice(0, 3).map((p) => `“${short(p.title)}”`))}${posts.length > 3 ? `, and ${posts.length - 3} more` : ""}.`,
            path: posts.length === 1 ? `/app/opportunities/${posts[0].id}` : `/app/opportunities?category=${encodeURIComponent(business.category)}`,
            button: posts.length === 1 ? "See it" : "See them all",
          }),
        });
      }
      return due;
    },
  },
  {
    // In the first week of the month.
    kind: "views",
    group: "news",
    days: [0],
    async find(now) {
      if (local(now).getUTCDate() > 7) return [];
      const accounts = (await owners({ profileViewsReceived: { some: { lastViewedAt: { gt: ago(now, 30) } } } })).filter((a) => !isAway(a, now));
      const due = [];
      for (const account of accounts) {
        const n = plural(await viewersSince(account.businessId, ago(now, 30)), "business", "businesses");
        due.push({
          account,
          key: localDay(now).slice(0, 7),
          since: now,
          mail: () => ({
            subject: `${n} viewed you this month`,
            heading: `${n} viewed you this month`,
            message: `That's how many opened ${account.business.name}'s profile in the last 30 days.`,
            path: "/app/profile/viewers",
            button: "See my profile views",
          }),
        });
      }
      return due;
    },
  },
];

// Gone for a month: one "while you were away", then no more news until they
// come back.
const isAway = (account, now) => Boolean(account.lastSeenAt && account.lastSeenAt <= ago(now, 30));

// A fresh week on their confirmation link, the same link if one is unused.
async function confirmLink(account, now) {
  const expiresAt = new Date(now.getTime() + 7 * DAY);
  const unused = await prisma.emailVerificationToken.findFirst({
    where: { accountId: account.id, email: account.email, consumed: false },
    orderBy: { createdAt: "desc" },
  });
  const { token } = unused
    ? await prisma.emailVerificationToken.update({ where: { token: unused.token }, data: { expiresAt } })
    : await prisma.emailVerificationToken.create({ data: { email: account.email, accountId: account.id, expiresAt } });
  return token;
}

// Which reminder is due now, 1 or 2; 0 for none.
function dueStep(days, since, sent, now) {
  const age = (now - since) / DAY;
  if (age > days.at(-1) + GRACE_DAYS) return 0;
  const step = days.filter((d) => age >= d).length;
  const last = sent.reduce((a, b) => (b.step > (a?.step ?? 0) ? b : a), null);
  if (!step || step <= (last?.step ?? 0)) return 0;
  // The first one went out late: keep the gap between them.
  if (last && (now - last.sentAt) / DAY < days[step - 1] - days[last.step - 1]) return 0;
  return step;
}

// Made-up addresses, which only ever bounce: the demo and test accounts.
const isReserved = (email) => /[@.](test|example|invalid|localhost)$|@example\.(com|org|net)$/i.test(email);

// Who mustn't be emailed: opted out, or the last tries bounced or were marked
// as spam. Sending to those again hurts delivery for everybody.
async function unreachable(emails, now) {
  const [out, bad] = await Promise.all([
    prisma.emailOptOut.findMany({ where: { email: { in: emails } }, select: { email: true } }),
    prisma.mailEvent.findMany({
      where: { email: { in: emails }, status: { in: ["bounced", "complained", "suppressed"] }, createdAt: { gte: ago(now, 180) } },
      select: { email: true },
    }),
  ]);
  return new Set([...out, ...bad].map((r) => r.email));
}

async function deliver(account, group, token, mail) {
  const site = process.env.FRONTEND_URL;
  await sendVerificationEmail({
    to: account.email,
    subject: mail.subject,
    heading: mail.heading,
    message: mail.message,
    link: `${site}${mail.path}`,
    buttonLabel: mail.button,
    footer: `You get these because you have an ABRI account. This one is ${group === "waiting" ? "sent " : "one of our "}${GROUPS[group].label}.`,
    stop: {
      label: "Stop these emails",
      link: `${site}/email/${token}`,
      // The mail app's own Unsubscribe button (RFC 8058). The site passes
      // /api/* on to this server (frontend/nginx.conf).
      headers: {
        "List-Unsubscribe": `<${site}/api/mail/stop/${token}/one-click>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    },
  });
}

let running = Promise.resolve();

// Finds who is due and sends. One run at a time, so two can't both think
// somebody has room for one more this week.
//   only: just these kinds, for the ones that go out as they happen
// `now`, `send` and `accountIds` are for the tests.
function runNudges(options) {
  const next = running.then(() => run(options));
  running = next.catch(() => {});
  return next;
}

async function run({ now = new Date(), only = null, send = null, accountIds = null } = {}) {
  if (!send && !mailReady()) return [];
  const sent = [];
  for (const rule of RULES) {
    if (only && !only.includes(rule.kind)) continue;
    if (!rule.anytime && !inSendingHours(now)) continue;
    let due;
    try {
      due = await rule.find(now);
    } catch (err) {
      // One broken rule mustn't stop the others.
      console.error(`[nudges] ${rule.kind} failed`, err);
      continue;
    }
    due = due.filter(
      ({ account }) =>
        account[GROUPS[rule.group].column] &&
        (rule.unconfirmed || account.emailVerified) &&
        (accountIds ? accountIds.includes(account.id) : !isReserved(account.email)),
    );
    if (!due.length) continue;
    const blocked = await unreachable(due.map((d) => d.account.email.toLowerCase()), now);

    for (const { account, key, since, mail } of due) {
      if (blocked.has(account.email.toLowerCase())) continue;
      const before = await prisma.nudge.findMany({ where: { accountId: account.id, OR: [{ sentAt: { gt: ago(now, 7) } }, { kind: rule.kind, key }] } });
      const step = dueStep(rule.days, since, before.filter((n) => n.kind === rule.kind && n.key === key), now);
      if (!step) continue;
      if (!rule.anytime && !rule.free) {
        const week = before.filter((n) => n.sentAt > ago(now, 7) && !FREE.has(n.kind));
        if (week.length >= PER_WEEK || week.some((n) => localDay(n.sentAt) === localDay(now))) continue;
      }
      try {
        const content = await mail(step);
        const token = randomToken();
        await prisma.nudge.create({ data: { accountId: account.id, kind: rule.kind, key, step, token, sentAt: now } });
        await (send ?? deliver)(account, rule.group, token, content);
        sent.push({ kind: rule.kind, step, accountId: account.id });
      } catch (err) {
        // P2002: another run sent it first.
        if (err.code !== "P2002") console.error(`[nudges] ${rule.kind} to account ${account.id} failed`, err);
      }
    }
  }
  if (!only) await prisma.unfinishedAction.deleteMany({ where: { at: { lt: ago(now, 30) } } });
  if (sent.length) console.log(`[nudges] sent ${sent.length}`);
  return sent;
}

const FREE = new Set(RULES.filter((r) => r.free).map((r) => r.kind));

// For the emails that go out as something happens. Never holds up or fails
// the request; the hourly run picks up anything missed.
function nudgeNow(kind) {
  runNudges({ only: [kind] }).catch((err) => console.error("[nudges]", err));
}

const groupOf = (kind) => RULES.find((r) => r.kind === kind)?.group ?? null;

export { GROUPS, RULES, dueStep, groupOf, inSendingHours, nudgeNow, runNudges };
