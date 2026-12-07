import type { SortMode } from '../shared/search';
import type { StorageWarning } from '../shared/storage';
import type { ActiveContext } from '../shared/extras';
import type {
  Category,
  Extras,
  ManagedPolicy,
  Prompt,
  Settings,
  SyncStatus,
} from '../shared/types';
import type { EditorInitial } from '../shared/ui/editor';

export type View =
  | 'library'
  | 'pinned'
  | 'unused'
  | 'trash'
  | 'templates'
  | 'blocks'
  | 'variables'
  | 'workflows'
  | 'playground'
  | 'health'
  | 'insights'
  | 'categories'
  | 'sites'
  | 'settings'
  | 'data'
  | 'privacy'
  | 'about';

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
  /** 'all', 'none' (no workspace) or a workspace id. */
  workspaceFilter: string;
  /** 'all', a smart collection id, or 'saved:<id>' for a saved search. */
  collection: string;
  /** Bulk selection mode and the selected prompt ids. */
  selecting: boolean;
  selection: Set<string>;
  /** Workspace extras (blocks, profiles, workflows, ...) with this device's layer merged. */
  extras: Extras;
  /** This device's active workspace and variable profile. */
  active: ActiveContext;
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
