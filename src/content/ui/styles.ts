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
  font-family: var(--pv-font);
  font-size: var(--pv-fs-body);
  line-height: var(--pv-lh);
  color: var(--pv-fg);
  background: var(--pv-elevated);
  border: 1px solid var(--pv-border);
  border-radius: var(--pv-radius-popup);
  box-shadow: var(--pv-shadow-floating);
  width: 300px;
  overflow: hidden;
  animation: pv-in var(--pv-dur) var(--pv-ease) both;
}

.pv-list, .pv-results {
  display: block;
  max-height: 260px;
  overflow-y: auto;
  padding: var(--pv-space-1);
}

/* Rows carry no border — structure comes from spacing + a subtle hover/selection fill. */
.pv-item {
  display: block;
  padding: 6px var(--pv-space-2);
  border-radius: var(--pv-radius-control);
  cursor: pointer;
  transition: background-color var(--pv-dur) var(--pv-ease);
}

.pv-item:hover { background: var(--pv-surface); }

.pv-item.selected {
  background: var(--pv-accent-tint);
  box-shadow: inset 2px 0 0 var(--pv-accent);
}

.pv-item-top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pv-pin {
  display: inline-flex;
  flex: none;
  color: var(--pv-accent);
}
.pv-pin svg { width: 13px; height: 13px; }

.pv-title {
  flex: 1;
  min-width: 0;
  font-size: var(--pv-fs-body);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-preview {
  margin-top: 1px;
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-footer {
  display: flex;
  gap: var(--pv-space-2);
  justify-content: space-between;
  align-items: center;
  padding: 6px var(--pv-space-3);
  border-top: 1px solid var(--pv-divider);
  font-size: var(--pv-fs-meta);
  color: var(--pv-fg-subtle);
}

.pv-num { font-family: var(--pv-font-mono); font-variant-numeric: tabular-nums; }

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

.pv-browse-search {
  all: initial;
  display: block;
  box-sizing: border-box;
  width: 100%;
  font-family: var(--pv-font);
  font-size: var(--pv-fs-body);
  color: var(--pv-fg);
  background: var(--pv-surface);
  border: 0;
  border-bottom: 1px solid var(--pv-divider);
  padding: var(--pv-space-2) var(--pv-space-3);
}

.pv-browse-search:focus { outline: none; }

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

.pv-clip-preview {
  font-size: var(--pv-fs-secondary);
  color: var(--pv-fg-muted);
  background: var(--pv-surface);
  border-radius: var(--pv-radius-control);
  padding: var(--pv-space-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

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
  opacity: 0.55;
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
