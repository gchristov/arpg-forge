import type { Document } from '@gltf-transform/core';

export interface SplitRule {
  material: string;
  into: string;
  bones: string[];
  front?: number;
  back?: number;
  above?: number;
  below?: number;
  inner?: number;
  outer?: number;
  belowHeight?: number;
  aboveHeight?: number;
  inFrontOf?: number;
  withinWidth?: number;
  beyondWidth?: number;
}

export function splitPart(doc: Document, rule: SplitRule): void;
