import { describe, expect, it, vi } from 'vitest';
import { createSearchableSelect } from '../src/ui/searchableSelect';

describe('Searchable Select Dropdown', () => {
  it('opens, filters options, selects an item, syncs label, and closes on outside click or Escape', () => {
    const select = document.createElement('select');
    for (const [val, label] of [
      ['753', 'Silkcity Express (753)'],
      ['771', 'Rangpur Express (771)'],
      ['726', 'Sundarban Express (726)'],
    ]) {
      const opt = document.createElement('option');
      opt.value = val!;
      opt.textContent = label!;
      select.appendChild(opt);
    }

    const onSearch = vi.fn();
    const onSelect = vi.fn();
    const ctrl = createSearchableSelect({
      doc: document,
      select,
      placeholder: 'Select train',
      searchPlaceholder: 'Search train...',
      onSearch,
      onSelect,
    });
    document.body.appendChild(ctrl.root);

    const trigger = ctrl.root.querySelector('button')!;
    const search = ctrl.root.querySelector('input[type="search"]') as HTMLInputElement;
    const list = ctrl.root.querySelector('ul')!;

    expect(trigger.textContent).toContain('Silkcity Express (753)');

    // Open dropdown
    trigger.click();
    expect(list.querySelectorAll('li').length).toBe(3);

    // Filter to Rangpur
    search.value = 'rangpur';
    search.dispatchEvent(new Event('input'));
    expect(onSearch).toHaveBeenCalledWith('rangpur');
    expect(list.querySelectorAll('li').length).toBe(1);

    // Empty search result
    search.value = 'zzzzzz';
    search.dispatchEvent(new Event('input'));
    expect(list.textContent).toContain('No matches found');

    // Clear search and select Sundarban
    ctrl.clearSearch();
    expect(list.querySelectorAll('li').length).toBe(3);
    (list.querySelectorAll('li')[2] as HTMLLIElement).click();
    expect(select.value).toBe('726');
    expect(onSelect).toHaveBeenCalledWith('726');
    expect(trigger.textContent).toContain('Sundarban Express (726)');

    // Open and close via Escape
    trigger.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(list.parentElement!.hidden).toBe(true);

    // Open and close via outside click
    trigger.click();
    ctrl.syncFromSelect();
    document.body.click();
    expect(list.parentElement!.hidden).toBe(true);
  });
});
