import { describe, expect, it, vi } from 'vitest';
import { cancelPendingWidgetMove } from './gridstack.util';

describe('cancelPendingWidgetMove', () => {
  function createItem(): { item: HTMLElement; content: HTMLElement; prepareDragDrop: ReturnType<typeof vi.fn> } {
    const item = document.createElement('div');
    item.className = 'grid-stack-item';
    const content = item.appendChild(document.createElement('div'));
    const prepareDragDrop = vi.fn();
    Object.assign(item, { gridstackNode: { grid: { prepareDragDrop } } });
    return { item, content, prepareDragDrop };
  }

  it('resets the drag and drop of the closest widget only', () => {
    const group = createItem();
    const child = createItem();
    group.content.appendChild(child.item);

    cancelPendingWidgetMove(child.content);

    expect(child.prepareDragDrop).toHaveBeenCalledExactlyOnceWith(child.item, true);
    expect(group.prepareDragDrop).not.toHaveBeenCalled();
  });

  it('does nothing outside a grid', () => {
    expect(() => cancelPendingWidgetMove(document.createElement('div'))).not.toThrow();
  });
});
