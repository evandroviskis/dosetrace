// Config plugin: MainActivity keeps the newest intent (Activity.setIntent in onNewIntent).
//
// With the app's process dead but its task still in the recents, a tap on a widget shortcut makes Android re-create
// MainActivity with the task's FIRST intent and hand the tapped one to onNewIntent, before the JavaScript runs (React
// Native drops it: nobody listens yet). Linking.getInitialURL then answered the old link, so "Registrar refeicao" opened
// the screen of the shortcut tapped before it (or Today). setIntent makes getIntent, and so the initial URL, the tapped
// link. CNG-correct: no checked-in android/ folder; this runs at prebuild and needs a native build (not an EAS Update).

const { withMainActivity } = require('@expo/config-plugins');

const METHOD = `  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }

`;

function addNewIntent(src) {
  let out = src;
  if (!/import android\.content\.Intent\b/.test(out)) out = out.replace(/(import android\.os\.Bundle\n)/, 'import android.content.Intent\n$1');
  if (/override fun onNewIntent\(/.test(out)) return out;
  // before the main component's doc comment, the first member after onCreate
  const i = out.indexOf('  /**\n   * Returns the name of the main component');
  if (i < 0) throw new Error('withMainActivityNewIntent: MainActivity layout changed, place onNewIntent by hand');
  return out.slice(0, i) + METHOD + out.slice(i);
}

module.exports = function withMainActivityNewIntent(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('withMainActivityNewIntent: MainActivity is not Kotlin');
    cfg.modResults.contents = addNewIntent(cfg.modResults.contents);
    return cfg;
  });
};
module.exports.addNewIntent = addNewIntent;
