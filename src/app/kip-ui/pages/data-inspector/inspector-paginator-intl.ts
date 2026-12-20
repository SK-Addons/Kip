import { MatPaginatorIntl } from '@angular/material/paginator';

/**
 * The Data Inspector's pager words: a short size label, and the page number out of the pages
 * ("Page 2 of 5") instead of the rows shown. Pages count groups of paths.
 */
export function inspectorPaginatorIntl(): MatPaginatorIntl {
  const intl = new MatPaginatorIntl();
  intl.itemsPerPageLabel = 'Per page';
  intl.getRangeLabel = (page: number, pageSize: number, length: number) =>
    `Page ${length ? page + 1 : 0} of ${pageSize > 0 ? Math.ceil(length / pageSize) : 0}`;
  return intl;
}
