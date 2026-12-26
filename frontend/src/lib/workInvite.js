import { attachWorkInvite } from "@/lib/api/portfolio";

// The invitation somebody opened before they had an account. Kept on this
// device so the job still finds them if they join with a different email from
// the one it was sent to (the same email is matched by the server).
const KEY = "abri.work-invite";

function rememberWorkInvite(token) {
  try {
    localStorage.setItem(KEY, token);
  } catch {
    // Storage is off: opening the link again after joining still works.
  }
}

// Called once a member with a business is in the app.
async function claimRememberedInvite() {
  let token;
  try {
    token = localStorage.getItem(KEY);
  } catch {
    return;
  }
  if (!token) return;
  try {
    await attachWorkInvite(token);
  } catch (err) {
    if (!err.status || err.status >= 500) return; // try again next time
  }
  localStorage.removeItem(KEY);
}

export { rememberWorkInvite, claimRememberedInvite };
