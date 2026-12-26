# Who can do what on ABRI

The quick reference. Checked against the code on 26 Dec 2026. The server enforces these; the numbers live in `backend/src/lib/limits.js`, `endorsementCap.js`, `entitlements.js` and `verificationGate.js`. Change them there, then here and in `frontend/src/lib/membershipTiers.js`.

**The rule:** everyone sees the real screens and can fill in the forms. The message about verification or plan appears when they press the final button.

"Not verified" is a claimed business that isn't ABRI Verified yet. The other columns are for verified businesses.

| | Not verified | Free | Plus | Pro |
|---|---|---|---|---|
| **Opportunities** | | | | |
| Read them | Yes | Yes | Yes | Yes |
| Reply | Write it, can't send | 2 a month | 20 a month | Unlimited |
| Post | Write it, can't post | 1 open at a time | Unlimited | Unlimited |
| Choose, complete, close | Yes | Yes | Yes | Yes |
| **Past work** | | | | |
| Jobs completed on ABRI, added automatically | Yes | Yes | Yes | Yes |
| Add your own, for the other business to confirm | Yes | Yes | Yes | Yes |
| Invite a business that isn't on ABRI, by email | 10 a month | 10 a month | 10 a month | 10 a month |
| Photos, per job | 4 | 4 | 4 | 4 |
| Hide a job from your own profile | Yes | Yes | Yes | Yes |
| **Feedback on past work** | | | | |
| Give (once per job, only by the business that hired) | Yes | Yes | Yes | Yes |
| Receive; visitors can read it | Yes | Yes | Yes | Yes |
| Hide or dispute | Yes | Yes | Yes | Yes |
| Report a problem to ABRI, privately (jobs done on ABRI) | Yes | Yes | Yes | Yes |
| **Connections** | | | | |
| Send a request | No | 5 a month | Unlimited | Unlimited |
| Accept a request | Yes | Yes | Yes | Yes |
| Connect by tapping a card | Yes | Yes | Yes | Yes |
| **Endorsements** | | | | |
| Give | Write it, can't send | Write it, can't send | 20 per 30 days | 40 per 30 days |
| Receive and read | No, others can't endorse them yet | Yes | Yes | Yes |
| Accept onto their profile | No | 2 in total | Unlimited | Unlimited |
| Decline or report | Yes | Yes | Yes | Yes |
| Visitors can read the words | No | No, only the number | Yes | Yes |
| **NFC card** | | | | |
| See their card | Yes, preview | Yes, preview | Yes | Yes |
| Card link | No | No | Yes | Yes |
| **Insight** | | | | |
| How many viewed them | Yes | Yes | Yes | Yes |
| Who viewed them | Only if on Founding Pro | No | No | Yes |
| Record of who they checked | Only if on Founding Pro | No | No | Yes |
| Alerts on a business (the bell) | Only if on Founding Pro | No | No | Yes |
| See endorsers they already know | Only if on Founding Pro | No | Yes | Yes |
| **Always open** | | | | |
| Directory, profiles, contact details | Yes | Yes | Yes | Yes |
| Edit their own profile | Yes | Yes | Yes | Yes |

- **Founding members** are on Pro from the day their claim is approved, before they are verified. Paid plans start once verified. Replying, posting, requests, endorsing and the card still wait for ABRI Verified either way.
- **No approved business yet:** the claim page, the directory and profiles only.
- **Enterprise:** as Pro, with 100 endorsements per 30 days.
- **Past work is public only once the other business confirms it.** Until then only the business that added it sees it. Requests lapse after 14 days, or 30 when the other business has to join first.
- An invited business must join and claim before it can confirm, and the job then shows the name it claimed, not the one typed. It gets one reminder after a week and can stop the emails. Several jobs with the same email use one invitation.
- **Feedback isn't an endorsement.** Feedback is per job, shows straight away and doesn't count towards the endorsement total. An endorsement is once per business and is accepted first.
- Feedback that reads as a complaint, or that the automatic check couldn't read, waits for an admin before it shows. Disputed feedback is off the profile until an admin decides.
- Monthly limits restart on the 1st, Malaysia time. A withdrawn reply still counts.
- An endorsement nobody answers closes after 14 days, including a Free member's 3rd.
- Dropping to Free keeps existing connections, posts and accepted endorsements.
- Card printing and posting isn't built yet: "Yes" is the link and preview.

## Activity log (admins only)

Who did what, when, and why. Admins open it at Activity, or History on one business.

| Who | What is recorded | Reason needed? |
|---|---|---|
| Admins | Every change to a plan, claim, verification, business, account, card or feedback, and each time one reads a private problem report | Yes, except approving, publishing feedback, adding a business, reading a report or switching an email on or off |
| Members | Claims, SSM number and documents, profile, sign-in and plan requests; opportunities, past work, connections, endorsements, feedback and reports | No |
| Automatic | Plans starting or ending, claims approved by email | No |

- Not recorded: page views, searches, follows, alerts, photos, Ask ABRI, or the words of replies, reports and disputes.
- Kept for 7 years, or 2 years for dealings between members. Nobody can edit an entry.

## Welcome questions

Asked once, the first time a member opens Home after their claim is approved. Five taps-only questions, all skippable, changeable later in Settings.

| Question | What ABRI does with it |
|---|---|
| What kind of business are you? | Puts matching opportunities first on Home. Doesn't change where they're listed: the Members page shows admins where the answer and the listing differ |
| What do you offer? | Fills in the services on their public profile |
| Team size, and who they sell to | For ABRI to understand its members |
| What do you want from ABRI? | Decides the first steps they're offered |
| Who would you like to meet? (up to 5 kinds) | Suggests those members first on Home, and suggests them to members looking for their kind |

- Answers are private to the member and ABRI. Only the services show on the profile.
- Admins see the totals and the latest answers at Members in the admin menu. A new owner of a business starts fresh.

## Follow-up emails

Short emails when something is waiting for a member, or was started and left. Each has one button and stops once the thing is done.

| Email | When | Times |
|---|---|---|
| **Someone is waiting for you** | | |
| A business replied to their opportunity | Same day (next working day if late), grouped | Once a day at most |
| They were chosen for a job | Straight away | Once |
| Replies, but nobody chosen | After 7 days | Once |
| Connection, endorsement or past work to answer | After 3 days, all in one email | Once each |
| **Finish what you started** | | |
| Email not confirmed | After 1 day and 3 days | Twice |
| No business claimed | After 1 day and 5 days | Twice |
| No SSM documents sent | After 2 days and 7 days | Twice |
| Post or reply started, not sent (verified members) | After 1 day | Once |
| Completed job, no feedback from the business that hired | After 3 days | Once |
| Chosen a business, job not marked completed | After 30 days | Once |
| Profile has no logo, description or services | After 5 days | Once |
| **News and summaries** | | |
| They are now ABRI Verified | Straight away | Once |
| Looked at the plans, still on Free (never Founding members) | After 2 days | Once |
| Away for a month, and something happened | After 30 days | Once |
| New opportunities in their category | Weekly, only if there are any | Weekly |
| How many businesses viewed them | Start of the month, only if any did | Monthly |

- **Limit:** one a day and two in 7 days per person. A new reply and being chosen don't count towards it, and being verified is never held back.
- **Hours:** Monday to Friday, 9am to 6pm Malaysia time. Being chosen and being verified go out at any hour.
- Members turn each of the three groups off in Settings, Emails, or from the link in the email. Emails about sign-in, claims and plans are always sent.
- Admins see every one of these, and turn any or all of them off for everybody, at Emails in the admin menu. Each change is in the activity log.
- Never sent to admins, or to an address that bounced or marked us as spam in the last 6 months.
