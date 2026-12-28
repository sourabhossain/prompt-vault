import { tokensCss } from '../../shared/ui/tokens';

// Content-UI styles, injected into the CLOSED Shadow DOM. Tokens are mirrored in from the
// single source (tokensCss) onto :host, then every rule consumes --pv-*, with no hardcoded
// values. Encapsulation means host-page CSS can neither leak in nor be affected.
//
// The in-page UI floats over someone else's page, so it is crisp and quiet: a white (or
// green-black) sheet with one floating shadow, the selected row on a soft green wash, keys
// shown as keycaps, and the `//` of a shortcut in green.

export const POPUP_STYLES = `
${tokensCss(':host')}

:host, * { box-sizing: border-box; }

@keyframes pv-in {
  from { opacity: 0; transform: translateY(-4px) scale(0.985); }
  to { opacity: 1; transform: none; }
}

.pv-popup {
  all: initial;
  position: fixed;
  display: flex;
  flex-direction: column;
  max-width: calc(100vw - 16px);
  font-family: var(--pv-font);
  font-size: var(--pv-fs-body);
  line-height: var(--pv-lh);
  color: var(--pv-fg);
  background: var(--pv-elevated);
  border-radius: var(--pv-radius-popup);
  box-shadow: var(--pv-shadow-floating);
  width: 340px;
  overflow: hidden;
  -webkit-font-smoothing: antialiased;
  transform-origin: top left;
}
.pv-popup.pv-anim { animation: pv-in 170ms var(--pv-ease) both; }
.pv-popup.pv-wide { flex-direction: row; max-height: 440px; }
.pv-browse-main { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }

/* Preview pane (browse, wide viewports): the full prompt text of the highlighted row. */
.pv-preview-pane {
  flex: 0 0 300px;
  align-self: stretch;
  min-height: 0;
  overflow-y: auto;
  border-left: 1px solid var(--pv-divider);
  padding: var(--pv-space-4);
  background: var(--pv-bg);
  scrollbar-width: thin;
  scrollbar-color: var(--pv-scrollbar-thumb) transparent;
}
.pv-preview-title {
  font-weight: 650;
  font-size: var(--pv-fs-emphasis);
  letter-spacing: -0.01em;
  margin-bottom: var(--pv-space-2);
}
.pv-preview-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--pv-fs-secondary);
  line-height: 1.6;
  color: var(--pv-fg-muted);
}
.pv-preview-empty { color: var(--pv-fg-subtle); font-size: var(--pv-fs-secondary); }

/* Frosted surface where supported; the near-opaque (96%) fill keeps text contrast intact,
   and the plain surface above is the fallback when backdrop-filter is unavailable. */
@supports ((backdrop-filter: blur(16px)) or (-webkit-backdrop-filter: blur(16px))) {
  .pv-popup {
    background: var(--pv-surface-blur);
    -webkit-backdrop-filter: blur(16px) saturate(1.2);
    backdrop-filter: blur(16px) saturate(1.2);
  }
}

.pv-list, .pv-results {
  display: block;
  max-height: 300px;
  overflow-y: auto;
  padding: var(--pv-space-1) 0;
  scrollbar-width: thin;
  scrollbar-color: var(--pv-scrollbar-thumb) transparent;
}

/* Overlay-style thin scrollbar, scoped to the shadow root; it never touches the host page. */
.pv-list::-webkit-scrollbar, .pv-results::-webkit-scrollbar { width: 6px; }
.pv-list::-webkit-scrollbar-track, .pv-results::-webkit-scrollbar-track { background: transparent; }
.pv-list::-webkit-scrollbar-thumb, .pv-results::-webkit-scrollbar-thumb {
  background: var(--pv-scrollbar-thumb);
  border-radius: 3px;
}

/* Rows are inset from the popup edge; the selected row sits on a soft green wash. */
.pv-item {
  display: flex;
  align-items: center;
  gap: var(--pv-space-2);
  margin: 0 var(--pv-space-1);
  padding: 7px 10px;
  border-radius: 9px;
  cursor: pointer;
  transition: background-color var(--pv-dur-fast) var(--pv-ease);
}

.pv-item:hover { background: var(--pv-fill-hover); }

.pv-item.selected { background: var(--pv-accent-tint); }

.pv-item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Action rows (save selection / create prompt): leading icon + label. */
.pv-action-icon {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  color: var(--pv-fg-muted);
  background: var(--pv-surface);
}
.pv-action-icon svg { width: 14px; height: 14px; stroke-width: 1.9; }
.pv-action.selected .pv-action-icon { color: var(--pv-accent-fg); background: var(--pv-accent); }
.pv-save-item { margin-bottom: var(--pv-space-1); }
.pv-create-item { margin-top: var(--pv-space-1); }
.pv-create-item .pv-title { color: var(--pv-fg-muted); font-weight: 500; }
.pv-create-item.selected .pv-title { color: var(--pv-fg); }

/* Expander shortcut keycap: the trigger in green, then the shortcut. */
.pv-badge {
  flex: none;
  display: inline-flex;
  align-items: center;
  height: 20px;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-meta);
  font-weight: 560;
  color: var(--pv-fg);
  background: var(--pv-key-bg);
  border: 1px solid var(--pv-key-edge);
  border-bottom-width: 2px;
  border-radius: 5px;
  padding: 0 6px;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pv-trig { color: var(--pv-accent); font-weight: 700; margin-right: 1px; }

/* Matched characters in titles: a soft green wash, never a loud fill. */
.pv-title mark {
  color: inherit;
  font-weight: 700;
  background: var(--pv-accent-tint);
  border-radius: 3px;
  box-shadow: 0 0 0 1px var(--pv-accent-tint);
}
.pv-item.selected .pv-title mark {
  background: transparent;
  box-shadow: none;
  text-decoration: underline;
  text-decoration-color: var(--pv-accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 3px;
}

.pv-pin {
  display: inline-flex;
  flex: none;
  color: var(--pv-accent);
}
.pv-pin svg { width: 14px; height: 14px; }

.pv-title {
  min-width: 0;
  font-size: var(--pv-fs-body);
  font-weight: 600;
  color: var(--pv-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-preview {
  margin-top: 1px;
  font-size: var(--pv-fs-secondary);
  line-height: 1.4;
  color: var(--pv-fg-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* Fill-ins in the preview read by name, on a light tint (as in the toolbar popup's rows). The
   highlighted row is tinted too, so there the name keeps a thin outline. Inline-block: where the
   line is cut, the ellipsis hides a name whole instead of leaving a sliver of its tint. */
.pv-preview-var {
  display: inline-block;
  padding: 0 3px;
  border-radius: 4px;
  background: var(--pv-accent-tint);
}
.pv-item.selected .pv-preview-var { box-shadow: inset 0 0 0 1px var(--pv-accent-line); }

.pv-footer {
  display: flex;
  gap: var(--pv-space-2);
  justify-content: space-between;
  align-items: center;
  min-height: 34px;
  padding: 6px var(--pv-space-3);
  border-top: 1px solid var(--pv-divider);
  font-size: var(--pv-fs-meta);
  color: var(--pv-fg-subtle);
  background: color-mix(in srgb, var(--pv-bg) 60%, transparent);
}

.pv-num { font-variant-numeric: tabular-nums; }
.pv-hints {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px var(--pv-space-3);
  min-width: 0;
  white-space: nowrap;
}
.pv-hint { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.pv-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  font-family: var(--pv-font);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  color: var(--pv-fg-muted);
  background: var(--pv-key-bg);
  border: 1px solid var(--pv-key-edge);
  border-bottom-width: 2px;
  border-radius: 4px;
}
.pv-count { flex: none; font-variant-numeric: tabular-nums; }

/* Screen-reader-only live region. */
.pv-sr {
  position: fixed;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Toast: transient confirmation / fallback notice. */
.pv-toast {
  all: initial;
  position: fixed;
  box-sizing: border-box;
  display: block;
  max-width: min(380px, calc(100vw - 16px));
  font-family: var(--pv-font);
  font-size: var(--pv-fs-secondary);
  font-weight: 500;
  line-height: var(--pv-lh);
  color: var(--pv-bg);
  background: var(--pv-fg);
  border-radius: var(--pv-radius-control);
  box-shadow: var(--pv-shadow-floating);
  padding: 8px 14px;
  -webkit-font-smoothing: antialiased;
  animation: pv-in 200ms var(--pv-ease) both;
}
.pv-toast[data-tone="ok"]::before {
  content: '';
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 8px;
  border-radius: 50%;
  vertical-align: 1px;
  background: var(--pv-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--pv-accent) 30%, transparent);
}
.pv-toast[data-tone="error"] { color: var(--pv-danger-fg); background: var(--pv-danger); }

/* Success pulse around the field that just received text. */
@keyframes pv-pulse {
  0% { opacity: 1; box-shadow: 0 0 0 0 var(--pv-accent-line); }
  100% { opacity: 0; box-shadow: 0 0 0 8px transparent; }
}
.pv-pulse {
  position: fixed;
  pointer-events: none;
  border: 2px solid var(--pv-accent);
  border-radius: 10px;
  opacity: 0;
}
.pv-pulse.pv-pulse-run { animation: pv-pulse 650ms var(--pv-ease) both; }
@media (prefers-reduced-motion: reduce) {
  .pv-pulse.pv-pulse-run { animation: none; opacity: 0; }
}

.pv-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--pv-space-2);
  padding: var(--pv-space-6) var(--pv-space-4);
  text-align: center;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
}
.pv-empty .pv-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  color: var(--pv-accent);
  background: var(--pv-accent-tint);
}
.pv-empty .pv-mark svg { width: 20px; height: 20px; stroke-width: 2; }

/* Command-palette style: the input is the popup's top edge: flush, no box, transparent,
   separated from the list only by a hairline divider. */
.pv-browse-search {
  all: initial;
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 44px;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-emphasis);
  color: var(--pv-fg);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--pv-divider);
  padding: 0 var(--pv-space-4);
}

.pv-browse-search::placeholder { color: var(--pv-fg-subtle); }
/* No focus ring: the popup is the focus context. Keep a forced-colors fallback only. */
.pv-browse-search:focus { outline: none; }
@media (forced-colors: active) {
  .pv-browse-search:focus { outline: 1px solid Highlight; outline-offset: -1px; }
}

/* --- Variable fill-in form --- */
.pv-form {
  display: flex;
  flex-direction: column;
  gap: var(--pv-space-3);
  padding: var(--pv-space-4);
}

.pv-form-title {
  font-size: var(--pv-fs-emphasis);
  font-weight: 650;
  letter-spacing: -0.01em;
}

.pv-field { display: flex; flex-direction: column; gap: 5px; }

.pv-field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--pv-space-2);
  font-size: var(--pv-fs-secondary);
  font-weight: 600;
  color: var(--pv-fg);
}

/* The raw variable, shown like its highlight in the editor. */
.pv-field-hint {
  align-self: flex-start;
  font-size: var(--pv-fs-meta);
  font-weight: 560;
  color: var(--pv-accent);
  background: var(--pv-accent-tint);
  border-radius: 5px;
  padding: 0 6px;
  line-height: 18px;
}

.pv-field-input {
  font: inherit;
  height: var(--pv-control-h);
  padding: 0 10px;
  color: var(--pv-fg);
  background: var(--pv-elevated);
  border: 1px solid var(--pv-field-edge);
  border-radius: var(--pv-radius-control);
  transition: border-color var(--pv-dur-fast) var(--pv-ease), box-shadow var(--pv-dur-fast) var(--pv-ease);
}

.pv-field-input:hover { border-color: var(--pv-field-edge-hover); }
.pv-field-input:focus {
  outline: none;
  border-color: var(--pv-accent);
  box-shadow: 0 0 0 3px var(--pv-accent-line);
}
.pv-field-area { height: auto; min-height: 72px; padding: 6px 10px; resize: vertical; line-height: 1.5; }
.pv-field-select { padding-right: var(--pv-space-1); }

/* Choice dropdown (customizable select, Chrome 135+): the open list matches the list above,
   a floating card with roomy rows, the keyboard row tinted and an accent check on the current
   value. Still a native <select>; the form leaves keys from an open list to the list. Older
   Chrome keeps the native list. */
@supports (appearance: base-select) {
  .pv-field-select,
  .pv-field-select::picker(select) { appearance: base-select; }
  .pv-field-select {
    display: flex;
    align-items: center;
    gap: var(--pv-space-2);
    padding-right: 10px;
    cursor: pointer;
  }
  .pv-field-select:hover { background-color: var(--pv-surface-hover); }
  .pv-field-select:open { border-color: var(--pv-accent); }
  .pv-field-select::picker-icon {
    content: '';
    flex: none;
    width: 12px;
    height: 12px;
    margin-inline-start: auto;
    background-color: currentColor;
    color: var(--pv-fg-subtle);
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") center / 12px no-repeat;
    transition: rotate var(--pv-dur) var(--pv-ease);
  }
  .pv-field-select:open::picker-icon { rotate: 180deg; color: var(--pv-accent); }
  .pv-field-select::picker(select) {
    margin-block: 6px;
    padding: 5px;
    max-block-size: min(300px, 50vh);
    overflow-y: auto;
    font-family: var(--pv-font);
    color: var(--pv-fg);
    background: var(--pv-elevated);
    border: 1px solid var(--pv-border);
    border-radius: var(--pv-radius-card);
    box-shadow: var(--pv-shadow-floating);
    scrollbar-width: thin;
  }
  .pv-field-select:open::picker(select) { animation: pv-picker-in var(--pv-dur) var(--pv-ease); }
  .pv-field-select option {
    display: flex;
    align-items: center;
    gap: var(--pv-space-3);
    min-height: 34px;
    padding: 6px 10px;
    border-radius: var(--pv-radius-control);
    color: var(--pv-fg);
    font-size: var(--pv-fs-secondary);
    cursor: pointer;
    transition: background-color var(--pv-dur-fast) var(--pv-ease);
  }
  .pv-field-select option:hover { background: var(--pv-surface-hover); }
  .pv-field-select option:focus-visible {
    outline: none;
    background: var(--pv-accent-tint);
    box-shadow: inset 0 0 0 1px var(--pv-accent-line);
  }
  .pv-field-select option:checked { font-weight: 600; }
  .pv-field-select option::checkmark {
    order: 1;
    margin-inline-start: auto;
    color: var(--pv-accent);
    font-weight: 700;
  }
}
@keyframes pv-picker-in { from { opacity: 0; translate: 0 -4px; } }
@media (prefers-reduced-motion: reduce) {
  .pv-field-select:open::picker(select) { animation: none; }
  .pv-field-select::picker-icon { transition: none; }
}
@media (forced-colors: active) {
  .pv-field-select::picker(select) { border: 1px solid CanvasText; }
  .pv-field-select option:focus-visible { outline: 2px solid Highlight; outline-offset: -2px; }
}

.pv-field-required {
  align-self: flex-start;
  font-size: var(--pv-fs-meta);
  font-weight: 560;
  color: var(--pv-fg-muted);
}
.pv-field-inline { flex-direction: row; flex-wrap: wrap; align-items: center; gap: var(--pv-space-2); }
.pv-field-check { width: 18px; height: 18px; margin: 0; accent-color: var(--pv-accent); order: -1; }
.pv-field-check:focus-visible { outline: 2px solid var(--pv-accent); outline-offset: 2px; }
.pv-field-error {
  font-size: var(--pv-fs-meta);
  font-weight: 560;
  color: var(--pv-danger);
}
.pv-field-input[aria-invalid='true'] { border-color: var(--pv-danger); }

.pv-link {
  all: initial;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-secondary);
  font-weight: 560;
  color: var(--pv-accent);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.pv-link:focus-visible { outline: 2px solid var(--pv-focus-ring); outline-offset: 2px; border-radius: 2px; }

.pv-clip-preview {
  display: flex;
  gap: var(--pv-space-2);
  align-items: baseline;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
  background: var(--pv-bg);
  border-radius: var(--pv-radius-control);
  padding: var(--pv-space-2) var(--pv-space-3);
}
.pv-clip-label { flex: none; font-weight: 600; color: var(--pv-fg); }
.pv-clip-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pv-form-note {
  font-size: var(--pv-fs-secondary);
  padding: var(--pv-space-2) var(--pv-space-3);
  border-radius: var(--pv-radius-control);
  background: var(--pv-warn-bg);
  color: var(--pv-warn-fg);
}

.pv-form-actions {
  display: flex;
  gap: var(--pv-space-2);
  justify-content: flex-end;
  margin-top: var(--pv-space-1);
}

.pv-btn {
  font: inherit;
  font-size: var(--pv-fs-secondary);
  font-weight: 560;
  height: var(--pv-control-h);
  padding: 0 var(--pv-space-4);
  cursor: pointer;
  color: var(--pv-fg);
  background: var(--pv-elevated);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-control);
  transition: background-color var(--pv-dur-fast) var(--pv-ease), border-color var(--pv-dur-fast) var(--pv-ease);
}

.pv-btn:hover { border-color: var(--pv-border-strong); background: var(--pv-bg); }
.pv-btn:active { transform: translateY(1px); }

.pv-btn.pv-primary {
  background: var(--pv-accent);
  color: var(--pv-accent-fg);
  border-color: transparent;
  font-weight: 620;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 2px rgba(0, 60, 40, 0.24);
}
.pv-btn.pv-primary:hover { background: var(--pv-accent-hover); }

.pv-btn:focus-visible { outline: 2px solid var(--pv-focus-ring); outline-offset: 2px; }

/* --- Focus icon: the signature // mark on a green tile --- */
.pv-icon {
  all: initial;
  position: fixed;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  color: var(--pv-accent-fg);
  background: var(--pv-accent);
  border-radius: 7px;
  box-shadow: inset 0 -1px 0 rgba(0, 0, 0, 0.2), 0 2px 6px -2px rgba(0, 40, 26, 0.45);
  opacity: 0.86;
  cursor: pointer;
  user-select: none;
  transition: opacity var(--pv-dur) var(--pv-ease), transform var(--pv-dur) var(--pv-ease-spring);
}
.pv-icon svg { width: 14px; height: 14px; stroke-width: 2.1; }

.pv-icon:hover { opacity: 1; transform: scale(1.08); }
.pv-icon:focus-visible { opacity: 1; outline: 2px solid var(--pv-focus-ring); outline-offset: 2px; }

/* High-contrast / forced-colors: never rely on background color alone for selection. */
@media (forced-colors: active) {
  .pv-item.selected { outline: 2px solid Highlight; }
  /* Field focus is a border color and a halo, which forced colors discard. */
  .pv-field-input:focus { outline: 2px solid Highlight; outline-offset: 1px; }
  .pv-popup { border: 1px solid CanvasText; }
}
`;
