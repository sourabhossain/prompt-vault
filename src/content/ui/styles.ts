import { tokensCss } from '../../shared/ui/tokens';

// Content-UI styles, injected into the CLOSED Shadow DOM. Tokens are mirrored in from the
// single source (tokensCss) onto :host, then every rule consumes --pv-* — no hardcoded
// values. Encapsulation means host-page CSS can neither leak in nor be affected.

export const POPUP_STYLES = `
${tokensCss(':host')}

:host, * { box-sizing: border-box; }

@keyframes pv-in {
  from { opacity: 0; transform: translateY(-2px); }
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
  background: var(--pv-surface);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-popup);
  box-shadow: var(--pv-shadow-floating);
  width: 320px;
  overflow: hidden;
}
.pv-popup.pv-anim { animation: pv-in var(--pv-dur) var(--pv-ease) both; }
.pv-popup.pv-wide { flex-direction: row; }
.pv-browse-main { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }

/* Preview pane (browse, wide viewports): the full prompt text of the highlighted row. */
.pv-preview-pane {
  flex: 0 0 300px;
  max-height: 340px;
  overflow-y: auto;
  border-left: 1px solid var(--pv-divider);
  padding: var(--pv-space-3);
  background: var(--pv-bg);
}
.pv-preview-title { font-weight: 600; font-size: var(--pv-fs-emphasis); margin-bottom: var(--pv-space-2); }
.pv-preview-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
}
.pv-preview-empty { color: var(--pv-fg-subtle); font-size: var(--pv-fs-secondary); }

/* Frosted surface where supported; the near-opaque (98%) fill keeps text contrast intact,
   and the plain surface above is the fallback when backdrop-filter is unavailable. */
@supports ((backdrop-filter: blur(12px)) or (-webkit-backdrop-filter: blur(12px))) {
  .pv-popup {
    background: var(--pv-surface-blur);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
  }
}

.pv-list, .pv-results {
  display: block;
  max-height: 280px;
  overflow-y: auto;
  padding: var(--pv-space-1) 0;
  scrollbar-width: thin;
  scrollbar-color: var(--pv-scrollbar-thumb) transparent;
}

/* Overlay-style thin scrollbar, scoped to the shadow root — never touches the host page. */
.pv-list::-webkit-scrollbar, .pv-results::-webkit-scrollbar { width: 6px; }
.pv-list::-webkit-scrollbar-track, .pv-results::-webkit-scrollbar-track { background: transparent; }
.pv-list::-webkit-scrollbar-thumb, .pv-results::-webkit-scrollbar-thumb {
  background: var(--pv-scrollbar-thumb);
  border-radius: 3px;
}

/* Rows are inset from the popup edge; structure comes from spacing + a quiet neutral fill.
   The 2px accent bar on the selected row is the ONLY amber in the row. */
.pv-item {
  display: flex;
  align-items: center;
  gap: var(--pv-space-2);
  margin: 0 var(--pv-space-1);
  padding: var(--pv-space-2) 10px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color var(--pv-dur) var(--pv-ease);
}

.pv-item:hover { background: var(--pv-fill-hover); }

.pv-item.selected {
  background: var(--pv-fill-selected);
  box-shadow: inset 2px 0 0 var(--pv-accent);
}

.pv-item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

/* Action rows (save selection / create prompt): leading icon + label. */
.pv-action-icon { display: inline-flex; flex: none; color: var(--pv-fg-subtle); }
.pv-action-icon svg { width: 15px; height: 15px; }
.pv-action.selected .pv-action-icon { color: var(--pv-accent); }
.pv-save-item { border-bottom: 1px solid var(--pv-divider); border-radius: 6px 6px 0 0; }
.pv-create-item { margin-top: var(--pv-space-1); }
.pv-create-item .pv-title { color: var(--pv-fg-muted); }

/* Expander shortcut badge. */
.pv-badge {
  flex: none;
  font-family: var(--pv-font-mono);
  font-size: var(--pv-fs-meta);
  color: var(--pv-fg-muted);
  border: 1px solid var(--pv-border);
  border-radius: 4px;
  padding: 0 5px;
  line-height: 16px;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Matched characters in titles: weight + accent underline, never a loud fill. */
.pv-title mark {
  background: transparent;
  color: inherit;
  font-weight: 700;
  text-decoration: underline;
  text-decoration-color: var(--pv-accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}

.pv-pin {
  display: inline-flex;
  flex: none;
  color: var(--pv-fg-subtle);
}
.pv-pin svg { width: 14px; height: 14px; }
.pv-item.selected .pv-pin { color: var(--pv-fg-muted); }

.pv-title {
  min-width: 0;
  font-size: var(--pv-fs-body);
  font-weight: 500;
  color: var(--pv-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-preview {
  margin-top: 2px;
  font-size: var(--pv-fs-secondary);
  line-height: 1.35;
  color: var(--pv-fg-subtle);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-footer {
  display: flex;
  gap: var(--pv-space-2);
  justify-content: space-between;
  align-items: center;
  padding: var(--pv-space-2) var(--pv-space-3);
  border-top: 1px solid var(--pv-divider);
  font-family: var(--pv-font-mono);
  font-size: var(--pv-fs-meta);
  color: var(--pv-fg-subtle);
}

.pv-num { font-family: var(--pv-font-mono); font-variant-numeric: tabular-nums; }
.pv-hints { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pv-count { flex: none; }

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
  font-family: var(--pv-font);
  font-size: var(--pv-fs-secondary);
  line-height: var(--pv-lh);
  color: var(--pv-fg);
  background: var(--pv-elevated);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-card);
  box-shadow: var(--pv-shadow-floating);
  padding: var(--pv-space-2) var(--pv-space-3);
  animation: pv-in var(--pv-dur) var(--pv-ease) both;
}
.pv-toast[data-tone="ok"] { border-color: color-mix(in srgb, var(--pv-ok-fg) 35%, var(--pv-border)); }
.pv-toast[data-tone="error"] { color: var(--pv-danger); }

/* Success pulse around the field that just received text. */
@keyframes pv-pulse {
  0% { opacity: 0.9; box-shadow: 0 0 0 0 var(--pv-accent); }
  100% { opacity: 0; box-shadow: 0 0 0 6px transparent; }
}
.pv-pulse {
  position: fixed;
  pointer-events: none;
  border: 2px solid var(--pv-accent);
  border-radius: 8px;
  opacity: 0;
}
.pv-pulse.pv-pulse-run { animation: pv-pulse 600ms var(--pv-ease) both; }
@media (prefers-reduced-motion: reduce) {
  .pv-pulse.pv-pulse-run { animation: none; opacity: 0; }
}

.pv-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--pv-space-2);
  padding: var(--pv-space-6) var(--pv-space-3);
  text-align: center;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
}
.pv-empty .pv-mark { color: var(--pv-fg-subtle); opacity: 0.7; }
.pv-empty .pv-mark svg { width: 26px; height: 26px; stroke-width: 1.25; }

/* Command-palette style: the input is the popup's top edge — flush, no box, transparent,
   separated from the list only by a hairline divider. */
.pv-browse-search {
  all: initial;
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 38px;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-body);
  color: var(--pv-fg);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--pv-divider);
  padding: 0 var(--pv-space-3);
}

.pv-browse-search::placeholder { color: var(--pv-fg-subtle); }
/* No focus ring — the popup is the focus context. Keep a forced-colors fallback only. */
.pv-browse-search:focus { outline: none; }
@media (forced-colors: active) {
  .pv-browse-search:focus { outline: 1px solid Highlight; outline-offset: -1px; }
}

/* --- Variable fill-in form --- */
.pv-form {
  display: flex;
  flex-direction: column;
  gap: var(--pv-space-2);
  padding: var(--pv-space-3);
}

.pv-form-title {
  font-size: var(--pv-fs-emphasis);
  font-weight: 600;
  margin-bottom: var(--pv-space-1);
}

.pv-field { display: flex; flex-direction: column; gap: 3px; }

.pv-field-label { font-size: var(--pv-fs-secondary); font-weight: 500; color: var(--pv-fg); }

.pv-field-hint { font-size: var(--pv-fs-meta); color: var(--pv-fg-subtle); font-family: var(--pv-font-mono); }

.pv-field-input {
  font: inherit;
  height: var(--pv-control-h);
  padding: 0 var(--pv-space-2);
  color: var(--pv-fg);
  background: var(--pv-surface);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-control);
}

.pv-field-input:focus { outline: 2px solid var(--pv-focus-ring); outline-offset: -1px; }
.pv-field-area { height: auto; min-height: 64px; padding: var(--pv-space-1) var(--pv-space-2); resize: vertical; }
.pv-field-select { padding-right: var(--pv-space-1); }

.pv-link {
  all: initial;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-secondary);
  color: var(--pv-accent);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.pv-link:focus-visible { outline: 2px solid var(--pv-focus-ring); outline-offset: 2px; border-radius: 2px; }

.pv-clip-preview {
  display: flex;
  gap: var(--pv-space-2);
  align-items: baseline;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
  background: var(--pv-bg);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-control);
  padding: var(--pv-space-2);
}
.pv-clip-label { flex: none; font-weight: 500; color: var(--pv-fg); }
.pv-clip-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pv-form-note {
  font-size: var(--pv-fs-secondary);
  padding: var(--pv-space-2);
  border-radius: var(--pv-radius-control);
  background: var(--pv-warn-bg);
  color: var(--pv-warn-fg);
}

.pv-form-actions { display: flex; gap: var(--pv-space-2); justify-content: flex-end; margin-top: var(--pv-space-1); }

.pv-btn {
  font: inherit;
  font-size: var(--pv-fs-secondary);
  height: var(--pv-control-h);
  padding: 0 var(--pv-space-3);
  cursor: pointer;
  color: var(--pv-fg);
  background: transparent;
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-control);
}

.pv-btn:hover { background: var(--pv-surface); }

.pv-btn.pv-primary {
  background: var(--pv-accent);
  color: var(--pv-accent-fg);
  border-color: transparent;
  font-weight: 600;
}
.pv-btn.pv-primary:hover { background: var(--pv-accent); filter: brightness(0.94); }

.pv-btn:focus-visible { outline: 2px solid var(--pv-focus-ring); outline-offset: 1px; }

/* --- Focus icon: the signature // mark on an accent chip --- */
.pv-icon {
  all: initial;
  position: fixed;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  color: var(--pv-accent-fg);
  background: var(--pv-accent);
  border-radius: var(--pv-radius-control);
  box-shadow: var(--pv-shadow-resting);
  opacity: 0.8;
  cursor: pointer;
  user-select: none;
  transition: opacity var(--pv-dur) var(--pv-ease), transform var(--pv-dur) var(--pv-ease);
}
.pv-icon svg { width: 13px; height: 13px; stroke-width: 1.75; }

.pv-icon:hover { opacity: 1; transform: scale(1.04); }
.pv-icon:focus-visible { opacity: 1; outline: 2px solid var(--pv-focus-ring); outline-offset: 2px; }

/* High-contrast / forced-colors: never rely on background color alone for selection. */
@media (forced-colors: active) {
  .pv-item.selected { outline: 2px solid Highlight; box-shadow: inset 2px 0 0 Highlight; }
}
`;
