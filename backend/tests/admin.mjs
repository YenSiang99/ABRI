// Every admin needs a code from an authenticator app before a session works.
// security.mjs goes through that for real; the other suites only want an
// admin to act with, and a real code can't be used twice in 30 seconds, so
// they mark the session they just opened as having passed.
async function passMfa(db, email) {
  await db.session.updateMany({ where: { account: { email } }, data: { mfaAt: new Date() } });
}

export { passMfa };
