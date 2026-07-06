// Styles for the suggestion popup, injected into its closed Shadow DOM. Because the
// popup lives in a shadow root, these rules cannot leak out and host-page CSS cannot
// leak in. `color-scheme` + prefers-color-scheme make it theme-aware.

export const POPUP_STYLES = `
:host, * { box-sizing: border-box; }

.pv-popup {
  all: initial;
  position: fixed;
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

/* --- Focus icon --- */
.pv-icon {
  all: initial;
  position: fixed;
  width: 20px;
  height: 20px;
  display: grid;
  place-items: center;
  font: 700 11px/1 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  letter-spacing: -0.5px;
  color: #ffffff;
  background: #6366f1;
  border-radius: 5px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  opacity: 0.45;
  cursor: pointer;
  user-select: none;
}

.pv-icon:hover,
.pv-icon:focus-visible {
  opacity: 1;
  outline: none;
}

/* --- Browse mode --- */
.pv-browse-search {
  all: initial;
  display: block;
  box-sizing: border-box;
  width: 100%;
  font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: inherit;
  background: rgba(127, 127, 127, 0.12);
  border: 1px solid #d7d7de;
  border-radius: 6px;
  padding: 6px 8px;
  margin-bottom: 4px;
}

.pv-browse-search:focus {
  outline: 2px solid #6366f1;
  outline-offset: -1px;
}

.pv-results {
  display: block;
  max-height: 220px;
  overflow-y: auto;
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
  .pv-icon {
    background: #818cf8;
    color: #1a1a1e;
  }
  .pv-browse-search {
    border-color: #3a3a44;
  }
}
`;
