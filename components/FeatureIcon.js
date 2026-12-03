import { SvgAst, parse } from 'react-native-svg';
import { FEATURE_ICON_XML } from './featureIconsData';

// Each drawing (name + colour) is read from its SVG text once and reused (AS-15, Fold emulator 2026-12-03:
// SvgXml read the text character by character on every mount, about 4 ms a search row). The same SVG is drawn.
const DRAWINGS = new Map();
function drawing(name, color) {
  const key = `${name}|${color}`;
  if (DRAWINGS.has(key)) return DRAWINGS.get(key);
  const xml = FEATURE_ICON_XML[name];
  let ast = null;
  // Drawn at the approved prototype weight, stroke 72 of 1024 (fic(); founder Q14 = A,
  // 2026-10-02). The source SVGs keep 54; the weight is set here, in one place.
  try { ast = xml ? parse(xml.replace(/__C__/g, color).replace(/stroke-width="54"/g, 'stroke-width="72"')) : null; } catch { ast = null; }
  DRAWINGS.set(key, ast);
  return ast;
}

/**
 * Renders one of the DoseTrace feature glyphs (founder-supplied single-stroke
 * vector set) at the given size, recolored to `color` so it adapts to the
 * light/dark theme instead of shipping a baked color. `name` is a key of
 * FEATURE_ICON_XML: reconstitution | curve | bell | stack | scan.
 */
export default function FeatureIcon({ name, size = 24, color = '#000000' }) {
  if (!FEATURE_ICON_XML[name]) return null;
  const ast = drawing(name, color);
  if (!ast) return null;
  return <SvgAst ast={ast} override={{ width: size, height: size }} />;
}
