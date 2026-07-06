// Styles for the suggestion popup, injected into its closed Shadow DOM. Because the
// popup lives in a shadow root, these rules cannot leak out and host-page CSS cannot
// leak in. `color-scheme` + prefers-color-scheme make it theme-aware.

export const POPUP_STYLES = `
:host, * { box-sizing: border-box; }

.pv-popup {
  all: initial;
  display: block;
  font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: #1a1a1e;
  background: #ffffff;
  border: 1px solid #d7d7de;
  border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.18);
  width: 300px;
  max-height: 260px;
  overflow-y: auto;
  padding: 4px;
}

.pv-item {
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
}

.pv-item.selected {
  background: #6366f1;
  color: #ffffff;
}

.pv-title {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-preview {
  margin-top: 1px;
  font-size: 12px;
  opacity: 0.7;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pv-item.selected .pv-preview {
  opacity: 0.85;
}

/* --- Variable fill-in form --- */
.pv-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 6px;
}

.pv-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pv-field-label {
  font-size: 11px;
  font-weight: 600;
  opacity: 0.75;
}

.pv-field-input {
  font: inherit;
  padding: 6px 8px;
  color: inherit;
  background: rgba(127, 127, 127, 0.12);
  border: 1px solid #d7d7de;
  border-radius: 6px;
}

.pv-field-input:focus {
  outline: 2px solid #6366f1;
  outline-offset: -1px;
}

.pv-form-note {
  font-size: 12px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fef3c7;
  color: #713f12;
}

.pv-form-actions {
  display: flex;
  gap: 6px;
  justify-content: flex-end;
}

.pv-btn {
  font: inherit;
  font-size: 12px;
  padding: 5px 10px;
  cursor: pointer;
  color: inherit;
  background: rgba(127, 127, 127, 0.12);
  border: 1px solid #d7d7de;
  border-radius: 6px;
}

.pv-btn.pv-primary {
  background: #6366f1;
  color: #ffffff;
  border-color: transparent;
  font-weight: 600;
}

.pv-btn:focus-visible {
  outline: 2px solid #6366f1;
  outline-offset: 1px;
}

@media (prefers-color-scheme: dark) {
  .pv-popup {
    color: #ececf1;
    background: #26262c;
    border-color: #3a3a44;
    box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5);
  }
  .pv-item.selected {
    background: #818cf8;
    color: #1a1a1e;
  }
  .pv-field-input,
  .pv-btn {
    border-color: #3a3a44;
  }
  .pv-btn.pv-primary {
    background: #818cf8;
    color: #1a1a1e;
  }
  .pv-form-note {
    background: #422006;
    color: #fde68a;
  }
}
`;
