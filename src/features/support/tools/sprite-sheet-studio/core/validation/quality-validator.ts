import type {
  CutLineCollision,
  GeneratedFrame,
  QualityFinding,
} from '../../types/studio.types';

export interface QualityValidationInput {
  frames: GeneratedFrame[];
  collisions: CutLineCollision[];
  imageWidth: number;
  imageHeight: number;
  transparentPadding: number;
  gridValid: boolean;
  clippedFrameIds?: Set<string>;
}

/**
 * Generates QualityFindings distinguishing algorithmic pixel checks from heuristic
 * drift warnings and visual-review advisories (never claiming pose/anatomy errors
 * solely from bounding box differences such as crouch vs idle).
 */
export function runQualityValidation(input: QualityValidationInput): QualityFinding[] {
  const findings: QualityFinding[] = [];
  let seq = 1;
  const nextId = () => `qf_${seq++}`;

  if (!input.gridValid) {
    findings.push({
      id: nextId(),
      code: 'INVALID_GRID',
      severity: 'ERROR',
      verificationType: 'ALGORITHMIC',
      frameId: null,
      measuredValue: `${input.imageWidth}×${input.imageHeight}`,
      description: 'Slice configuration produces invalid or zero-area regions.',
      suggestion: 'Adjust columns, rows, margin, or spacing so every cell has positive dimensions.',
    });
  }

  for (const col of input.collisions) {
    if (col.severity === 'SAFE') continue;
    findings.push({
      id: nextId(),
      code: 'BOUNDARY_VIOLATION',
      severity: col.severity === 'ERROR' ? 'ERROR' : 'WARNING',
      verificationType: 'ALGORITHMIC',
      frameId:
        col.affectedFrameIndices.length > 0
          ? input.frames[col.affectedFrameIndices[0]]?.id ?? null
          : null,
      measuredValue: `${col.impactedPixels}px (max alpha ${col.maxAlphaFound})`,
      description: `${col.axis === 'VERTICAL' ? 'Vertical' : 'Horizontal'} cut line #${col.lineIndex} at ${col.position}px intersects foreground pixels.`,
      suggestion: 'Run Suggest Cut Lines or drag the cut line into a transparent gutter.',
    });
  }

  const sizeSet = new Set<string>();
  const nonEmptyFrames = input.frames.filter((f) => f.hasForeground && f.visibleBounds);

  // Group-level median height for heuristic drift comparison (only within same group)
  const groupHeights = new Map<string, number[]>();
  for (const f of nonEmptyFrames) {
    const h = f.visibleBounds!.height;
    const list = groupHeights.get(f.groupId) ?? [];
    list.push(h);
    groupHeights.set(f.groupId, list);
  }

  for (const frame of input.frames) {
    sizeSet.add(`${frame.sourceRect.width}×${frame.sourceRect.height}`);

    if (!frame.hasForeground) {
      findings.push({
        id: nextId(),
        code: 'EMPTY_CELL',
        severity: 'WARNING',
        verificationType: 'ALGORITHMIC',
        frameId: frame.id,
        measuredValue: '0 foreground px',
        description: `Frame ${frame.displayName} contains no significant foreground pixels.`,
        suggestion: 'Remove from animation timelines or verify slice grid alignment.',
      });
      continue;
    }

    if (frame.alphaNoisePixels > 0) {
      findings.push({
        id: nextId(),
        code: 'ALPHA_NOISE',
        severity: 'INFO',
        verificationType: 'ALGORITHMIC',
        frameId: frame.id,
        measuredValue: `${frame.alphaNoisePixels} stray px`,
        description: `Frame ${frame.displayName} contains low-alpha or isolated stray pixels.`,
        suggestion: 'Enable Alpha Cleanup in Frame Editor to remove stray noise components.',
      });
    }

    if (input.clippedFrameIds?.has(frame.id)) {
      findings.push({
        id: nextId(),
        code: 'CHARACTER_CLIPPING',
        severity: 'ERROR',
        verificationType: 'ALGORITHMIC',
        frameId: frame.id,
        measuredValue: 'Out of output canvas',
        description: `Processed frame ${frame.displayName} extends outside output canvas bounds.`,
        suggestion: 'Increase Output Canvas size, enable Fit/Contain, or reduce Uniform Scale.',
      });
    }

    const vb = frame.visibleBounds;
    if (vb) {
      const pad = input.transparentPadding;
      if (
        pad > 0 &&
        (vb.x < pad ||
          vb.y < pad ||
          vb.x + vb.width > frame.sourceRect.width - pad ||
          vb.y + vb.height > frame.sourceRect.height - pad)
      ) {
        findings.push({
          id: nextId(),
          code: 'PADDING_VIOLATION',
          severity: 'WARNING',
          verificationType: 'ALGORITHMIC',
          frameId: frame.id,
          measuredValue: `margin < ${pad}px`,
          description: `Foreground in ${frame.displayName} enters the ${pad}px transparent safety padding.`,
          suggestion: 'Inspect cell edges for neighbor contamination or adjust cut lines.',
        });
      }

      // Heuristic scale/aspect checks within the same animation group
      const heights = groupHeights.get(frame.groupId) ?? [];
      if (heights.length >= 3) {
        const sorted = [...heights].sort((a, b) => a - b);
        const medianH = sorted[Math.floor(sorted.length / 2)];
        const ratio = vb.height / Math.max(1, medianH);
        if (ratio < 0.7 || ratio > 1.35) {
          findings.push({
            id: nextId(),
            code: 'SCALE_DRIFT',
            severity: 'INFO',
            verificationType: 'VISUAL_REVIEW',
            frameId: frame.id,
            measuredValue: `${Math.round(ratio * 100)}% of group median height`,
            description: `${frame.displayName} bounding-box height differs from its group median. This may be intentional (e.g., crouch/jump) or scale drift.`,
            suggestion: 'Review visually in Onion Skin mode before applying Uniform Scale.',
          });
        }
      }
    }
  }

  if (sizeSet.size > 1) {
    findings.push({
      id: nextId(),
      code: 'FRAME_SIZE_MISMATCH',
      severity: 'INFO',
      verificationType: 'ALGORITHMIC',
      frameId: null,
      measuredValue: `${sizeSet.size} distinct cell sizes`,
      description: 'Source regions have varying dimensions.',
      suggestion: 'Configure a uniform Output Frame Size (e.g. 256×256) before exporting animations or atlas.',
    });
  }

  return findings;
}
