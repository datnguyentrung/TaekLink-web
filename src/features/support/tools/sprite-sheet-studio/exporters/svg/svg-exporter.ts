function toHexByte(n: number): string {
  return n.toString(16).padStart(2, '0');
}

/**
 * Converts an RGBA pixel buffer into a crisp vector SVG string by merging
 * horizontally contiguous pixels of identical color/opacity into single <rect> elements.
 */
export function rgbaToSvgString(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  const rects: string[] = [];

  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a === 0) {
        x++;
        continue;
      }

      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];

      let run = 1;
      while (x + run < width) {
        const nIdx = (y * width + (x + run)) * 4;
        if (
          rgba[nIdx] === r &&
          rgba[nIdx + 1] === g &&
          rgba[nIdx + 2] === b &&
          rgba[nIdx + 3] === a
        ) {
          run++;
        } else {
          break;
        }
      }

      const fill = `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
      const opacityAttr = a < 255 ? ` fill-opacity="${(a / 255).toFixed(3)}"` : '';
      rects.push(
        `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${fill}"${opacityAttr}/>`,
      );
      x += run;
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges">`,
    ...rects,
    '</svg>',
  ].join('\n');
}

export function rgbaToSvgBlob(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Blob {
  const svg = rgbaToSvgString(rgba, width, height);
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}
