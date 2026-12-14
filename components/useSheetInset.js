// The bottom gap of a sheet, from the system's bottom inset (A-136 (2)). Rules: lib/sheetInset.
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheetGap, sheetEdgePad, sheetGapAbove, sheetGapFooter, sheetEdgeBleed } from '../lib/sheetInset';

// A floating sheet: the scrim's paddingBottom.
export function useSheetGap(base) {
  const insets = useSafeAreaInsets();
  return sheetGap(base, insets.bottom, Platform.OS);
}

// An edge sheet: the sheet's own paddingBottom.
export function useSheetEdgePad(base) {
  const insets = useSafeAreaInsets();
  return sheetEdgePad(base, insets.bottom, Platform.OS);
}

// A floating sheet's margin that includes the inset on every platform (lib/sheetInset sheetGapAbove).
export function useSheetGapAbove(extra) {
  const insets = useSafeAreaInsets();
  return sheetGapAbove(extra, insets.bottom);
}

// An action sheet: the scrim's paddingBottom with the shared footer gap (lib/sheetInset sheetGapFooter).
export function useSheetGapFooter(base) {
  const insets = useSafeAreaInsets();
  return sheetGapFooter(base, insets.bottom, Platform.OS);
}

// Spread into every edge sheet style (lib/sheetInset sheetEdgeBleed): the surface covers the screen's last pixel row.
export const EDGE_BLEED = sheetEdgeBleed(Platform.OS);
