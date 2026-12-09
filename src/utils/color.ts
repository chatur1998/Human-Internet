import { Color3, Color4 } from '@/engine/babylon';
import type { HexColor } from '@/types/world';

export function color3(hex: HexColor): Color3 {
  return Color3.FromHexString(hex);
}

export function color4(hex: HexColor, alpha = 1): Color4 {
  const c = Color3.FromHexString(hex);
  return new Color4(c.r, c.g, c.b, alpha);
}
