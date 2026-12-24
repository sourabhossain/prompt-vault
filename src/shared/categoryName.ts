import { DEFAULT_CATEGORY } from './constants';
import { t } from './i18n';
import type { Category } from './types';

/**
 * The name to show for a category. The built-in category is stored as "General"; until the
 * user renames it, it is shown in the interface language ("সাধারণ" in Bangla). Display only:
 * the stored name, search, import and export keep the stored name.
 */
export function categoryDisplayName(category: Pick<Category, 'id' | 'name'>): string {
  return category.id === DEFAULT_CATEGORY.id && category.name === DEFAULT_CATEGORY.name
    ? t('categoryGeneral')
    : category.name;
}
