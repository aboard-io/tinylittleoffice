/**
 * Translated names for a new board. The model takes them as arguments because it has no language. They are functions
 * so that they follow a change of language.
 */
import { t } from '../../kit/core/i18n.ts';
import type { ColumnNames } from './model.ts';

export const columnNames = (): ColumnNames => ({ title: t('common-title'), status: t('board-status') });

export const blankLanes = (): string[] => [t('board-to-do'), t('board-doing'), t('board-done')];
