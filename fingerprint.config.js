// The iPhone widget extension (targets/**) is native code outside ios/ (CNG); EAS Update's runtime fingerprint
// must change when it does, or an update could reach a binary built without the matching extension.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  extraSources: [{ type: 'dir', filePath: 'targets', reasons: ['dtWidgetIosExtension'] }],
};
