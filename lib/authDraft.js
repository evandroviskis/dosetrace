// The email address typed on the sign-in / create-account screen, kept in memory for this
// run only so a trip back to onboarding and forward again keeps it (PA-62). Never written to
// storage, never the password. Cleared on a real sign-out and when someone signs in (Gate B).
let draftEmail = '';
// Panel 219: the address each emailed link was last asked for in this run ('reset' = Forgot
// password?, 'confirm' = Create account / Resend link), so an expired link offers "Enviar novo
// link" to it. Memory only, like the draft; forgotten with it.
let linkEmails = {};
export function getAuthDraft() { return draftEmail; }
export function setAuthDraft(v) { draftEmail = String(v || ''); }
export function clearAuthDraft() { draftEmail = ''; linkEmails = {}; }
export function rememberLinkEmail(kind, email) { linkEmails = { ...linkEmails, [kind]: String(email || '').trim() }; }
export function linkEmail(kind) { return linkEmails[kind] || ''; }
