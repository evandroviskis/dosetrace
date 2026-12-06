'use strict';
// The required profile and its gate (moved unchanged from lib/supabase.js on 2026-12-06 so the website can run
// the app's own rule, spec CC-3). Pure CommonJS; lib/supabase.js re-exports it. Field keys are stable and shared
// with OnboardingFlowScreen.
const { validBirthYear, validBirthMonth } = require('./profileName');

const REQUIRED_PROFILE_FIELDS = ['name', 'age', 'sex', 'country', 'goal', 'activity', 'tracking', 'provider'];

function fieldPresent(m, key) {
  switch (key) {
    case 'name': return !!(m.display_name && String(m.display_name).trim());
    case 'age': return validBirthYear(m.birth_year) && validBirthMonth(m.birth_month); // DV-162: a real month + year
    case 'sex': return m.gender === 'male' || m.gender === 'female';
    case 'country': return !!(m.country && String(m.country).trim());
    case 'goal': return !!m.primary_goal;
    case 'activity': return !!m.activity_level;
    case 'tracking': return Array.isArray(m.tracking_types) && m.tracking_types.length > 0;
    case 'provider': return m.has_provider != null && String(m.has_provider).trim() !== '';
    default: return true;
  }
}

function missingProfileFields(user) {
  const m = (user && user.user_metadata) || {};
  return REQUIRED_PROFILE_FIELDS.filter((k) => !fieldPresent(m, k));
}

module.exports = { REQUIRED_PROFILE_FIELDS, fieldPresent, missingProfileFields, validBirthYear, validBirthMonth };
