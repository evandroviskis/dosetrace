// Time-of-day formatting with a user preference.
//
// Default ('auto') is locale-aware: English shows "2:30 PM", German/French/
// Italian "14:30", Spanish "2:30 p. m.", etc. The user can override this in
// Settings to force 12-hour (AM/PM) or 24-hour regardless of language.
// Uses toLocaleTimeString (relied on elsewhere, so supported in the app's
// Hermes build) with a plain 24h fallback if Intl formatting throws.

const LOCALES = { en: 'en-US', es: 'es-ES', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' };

// Resolve the user's preference to a hour12 flag; undefined = locale default.
function hour12Pref(timeFormat) {
  if (timeFormat === '12h') return true;
  if (timeFormat === '24h') return false;
  return undefined;
}

// The saved preference as read from storage: only an explicit choice counts, anything else follows the language.
function storedTimeFormat(v) {
  return v === '12h' || v === '24h' ? v : 'auto';
}

// time24: "HH:MM" (24-hour). timeFormat: 'auto' | '12h' | '24h'.
// Returns "—" for empty/invalid input.
function formatTime(time24, language, timeFormat) {
  if (!time24) return '—';
  const parts = String(time24).split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '—';
  try {
    const d = new Date(2000, 0, 1, h, m);
    const opts = { hour: 'numeric', minute: '2-digit' };
    const h12 = hour12Pref(timeFormat);
    if (h12 !== undefined) opts.hour12 = h12;
    // iOS 17+ puts a narrow no-break space (U+202F) before AM/PM, which reads as
    // "7:20PM"; every time shows a normal space ("7:20 PM", sim finding 2026-10-02).
    return d.toLocaleTimeString(LOCALES[language] || 'en-US', opts).replace(/[\u2000-\u200A\u202F]/g, ' ');
  } catch {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}

// Android's system date / time dialogs: the app's own Cancel / OK (S25 2026-11-07: the time dialog said
// "CANCEL" in a Portuguese app), and the 24-hour clock by the app's time format (the protocol's time
// picker forced AM/PM for everyone).
function pickerButtons(t) {
  return { positiveButton: { label: t('ok') }, negativeButton: { label: t('cancel') } };
}
function pickerIs24Hour(timeFormat, language) {
  const h12 = hour12Pref(timeFormat);
  return h12 === undefined ? language !== 'en' : !h12;
}

// The diary list's time column: a fixed width, so the titles of every row start at the same x. Mono font
// (Geist Mono advance 0.6 em, tabular), so the width is the longest time the locale and the 12 / 24 h
// choice can print (12:59 AM, 22:59, 1:59 p. m.) times the advance. Same for every row of every day.
const SAMPLE_TIMES = ['00:00', '00:59', '09:09', '10:10', '12:59', '13:13', '21:21', '23:59'];
function timeColumnWidth(language, timeFormat, fontSize = 14) {
  let longest = 0;
  for (const t of SAMPLE_TIMES) longest = Math.max(longest, formatTime(t, language, timeFormat).length);
  return Math.ceil(longest * fontSize * 0.6) + 2;
}

module.exports = { storedTimeFormat, timeColumnWidth, formatTime, hour12Pref, LOCALES, pickerButtons, pickerIs24Hour };
