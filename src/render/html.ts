import type { Layout } from '../types.ts';
import { escapeText, FONT, renderSvg } from './svg.ts';
import type { RenderOptions } from './svg.ts';
import { THEMES } from './theme.ts';

/** Draws a layout as a complete web page, with no scripts and nothing to load. */
export function renderHtml(layout: Layout, options: RenderOptions = {}): string {
  const theme = THEMES[options.theme ?? 'light'];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeText(layout.title || 'Diagram')}</title>
<style>
body { margin: 0; background: ${theme.background}; font-family: ${FONT}; }
svg { display: block; margin: 0 auto; max-width: 100%; height: auto; }
</style>
</head>
<body>
${renderSvg(layout, options)}
</body>
</html>
`;
}
