'use strict';
// iOS walk 10: Settings > Appearance "System" did not follow the simulator's dark mode until "Dark" was forced.
// Besides useColorScheme, the provider listens to Appearance changes, re-reads the system scheme when the app
// comes back to the front and right after the mode goes back to "System" (after a forced mode, the hook value
// can stay stale on the native side), so the theme always follows the phone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'lib', 'theme.js'), 'utf8');

test('the provider keeps one live system scheme fed by the hook, the Appearance listener, app focus and the switch back to System', () => {
  assert.match(src, /const \[liveScheme, setLiveScheme\] = useState\(\(\) => \{ try \{ return Appearance\.getColorScheme\(\); \} catch \{ return null; \} \}\);/);
  assert.match(src, /useEffect\(\(\) => \{ if \(systemScheme\) setLiveScheme\(systemScheme\); \}, \[systemScheme\]\);/);
  assert.match(src, /Appearance\.addChangeListener\(\(\{ colorScheme \}\) => setLiveScheme\(colorScheme\)\)/);
  assert.match(src, /AppState\.addEventListener\('change', \(st\) => \{ if \(st === 'active'\) reread\(\); \}\)/);
  assert.match(src, /function setMode\(m\) \{[\s\S]*if \(m === 'system'\) setTimeout\(reread, 0\);/);
  assert.match(src, /const sys = liveScheme \|\| systemScheme;\n  const effective = mode === 'system' \? \(sys === 'dark' \? 'dark' : 'light'\) : mode;/);
});
