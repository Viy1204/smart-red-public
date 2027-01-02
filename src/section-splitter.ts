import type { SemanticBlock } from './types';

export function buildRenderSegments(
  blocks: SemanticBlock[],
): SemanticBlock[][] {
  return blocks.length > 0 ? [blocks] : [];
}
