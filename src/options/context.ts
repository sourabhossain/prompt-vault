import type { SortMode } from '../shared/search';
import type { StorageWarning } from '../shared/storage';
import type { Category, ManagedPolicy, Prompt, Settings, SyncStatus } from '../shared/types';
import type { EditorInitial } from '../shared/ui/editor';

export type View =
  'library' | 'pinned' | 'unused' | 'trash' | 'categories' | 'settings' | 'data' | 'about';

export interface OptionsState {
  /** Every prompt, including trashed ones. */
  all: Prompt[];
  categories: Category[];
  settings: Settings;
  policy: ManagedPolicy;
  sync: SyncStatus | null;
  view: View;
  query: string;
  sort: SortMode;
  categoryFilter: string;
  tagFilter: string | null;
  /** The prompt open in the editor pane. */
  selectedId: string | null;
  /** The editor pane is creating a new prompt. */
  creating: boolean;
  /** Whether the open editor has unsaved changes. */
  editorDirty: () => boolean;
  warning: StorageWarning | null;
  /** A captured selection waiting for a dirty editor to be closed. */
  draftNotice: { title: string; body: string; truncated: boolean } | null;
  /** Initial values for a new prompt (captured selection / "Create '<query>'"). */
  initial: (EditorInitial & { truncated?: boolean }) | null;
}

export interface OptionsContext {
  state: OptionsState;
  reload(): Promise<void>;
  render(): void;
  note(warning?: StorageWarning): void;
  navigate(view: View): void;
}
