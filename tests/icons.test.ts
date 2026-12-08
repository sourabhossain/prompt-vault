import { describe, expect, it } from 'vitest';
import {
  checkIcon,
  clipboardIcon,
  duplicateIcon,
  dashedCircleIcon,
  infoIcon,
  layersIcon,
  panelIcon,
  pencilIcon,
  pinIcon,
  plusIcon,
  searchIcon,
  settingsIcon,
  syncIcon,
  tagIcon,
  slashMark,
  trashIcon,
  templateIcon,
  blockIcon,
  bracesIcon,
  workflowIcon,
  playIcon,
  healthIcon,
  chartIcon,
  globeIcon,
  shieldIcon,
  folderIcon,
  chevronUpIcon,
  chevronDownIcon,
  gripIcon,
  captureIcon,
  replayIcon,
  closeIcon,
} from '../src/shared/ui/icons';

// The icon set is the ONLY source of iconography. These assertions lock in that every icon
// is a stroke-based inline SVG carrying NO text glyph (no unicode symbol / emoji), so nothing
// falls back to a platform-rendered character.

const icons = {
  slash: () => slashMark(document),
  'pin-outline': () => pinIcon(document, false),
  'pin-filled': () => pinIcon(document, true),
  plus: () => plusIcon(document),
  pencil: () => pencilIcon(document),
  duplicate: () => duplicateIcon(document),
  clipboard: () => clipboardIcon(document),
  check: () => checkIcon(document),
  search: () => searchIcon(document),
  trash: () => trashIcon(document),
  panel: () => panelIcon(document),
  settings: () => settingsIcon(document),
  layers: () => layersIcon(document),
  dashed: () => dashedCircleIcon(document),
  tag: () => tagIcon(document),
  sync: () => syncIcon(document),
  info: () => infoIcon(document),
  template: () => templateIcon(document),
  block: () => blockIcon(document),
  braces: () => bracesIcon(document),
  workflow: () => workflowIcon(document),
  play: () => playIcon(document),
  health: () => healthIcon(document),
  chart: () => chartIcon(document),
  globe: () => globeIcon(document),
  shield: () => shieldIcon(document),
  folder: () => folderIcon(document),
  'chevron-up': () => chevronUpIcon(document),
  'chevron-down': () => chevronDownIcon(document),
  grip: () => gripIcon(document),
  capture: () => captureIcon(document),
  replay: () => replayIcon(document),
  close: () => closeIcon(document),
};

// The SVG markup for these icons is pure ASCII; any codepoint >= 128 is a unicode symbol /
// emoji glyph that leaked in. (A regex would trip the no-control-regex lint, so scan codes.)
function hasNonAscii(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return true;
  return false;
}

describe('icon set: inline SVG only, no text glyphs', () => {
  for (const [name, make] of Object.entries(icons)) {
    it(`${name} is an <svg> with vector children and no text content`, () => {
      const el = make();
      expect(el.tagName.toLowerCase()).toBe('svg');
      expect(el.getAttribute('stroke')).toBe('currentColor');
      expect(el.getAttribute('stroke-width')).toBe('1.5');
      // No text nodes / glyphs anywhere in the icon.
      expect((el.textContent ?? '').trim()).toBe('');
      expect(hasNonAscii(el.outerHTML)).toBe(false);
      // Only vector primitives.
      for (const child of el.children) {
        expect(['line', 'path', 'circle', 'rect']).toContain(child.tagName.toLowerCase());
      }
      expect(el.children.length).toBeGreaterThan(0);
    });
  }

  it('icons inherit color (currentColor) so they adapt to light/dark', () => {
    expect(slashMark(document).getAttribute('fill')).toBe('none');
    // The pushpin body fills with currentColor when pinned, outline (no fill) when not.
    expect(pinIcon(document, true).querySelector('path[fill="currentColor"]')).not.toBeNull();
    expect(pinIcon(document, false).querySelector('path[fill="currentColor"]')).toBeNull();
  });
});

// No UI code may draw an icon with a text character (×, check marks, stars, gears, emoji):
// those render in whatever font the platform has. Punctuation (… “ ”) is text, and arrows in
// key caps (↑ ↓ for the arrow keys) name keyboard keys; neither is an icon.
describe('no symbol glyphs in UI source', () => {
  it('finds none outside the icon module', () => {
    const sources = import.meta.glob('../src/**/*.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    const symbol = /[\u00D7\u2600-\u27BF\u2B00-\u2BFF]|[\u{1F300}-\u{1FAFF}]/u;
    const hits: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      text.split('\n').forEach((line, i) => {
        if (/^\s*(\*|\/\*)/.test(line)) return; // comments may name a glyph
        const code = line.replace(/\/\/.*$/, '');
        if (/['"`]/.test(code) && symbol.test(code)) hits.push(`${file}:${i + 1}: ${line.trim()}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
