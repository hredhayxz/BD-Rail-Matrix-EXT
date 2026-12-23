import { createEl } from './dom';

export interface SearchableOption {
  value: string;
  label: string;
}

export interface SearchableSelectOptions {
  doc: Document;
  select: HTMLSelectElement;
  placeholder: string;
  searchPlaceholder: string;
  onSearch?: (query: string) => void;
  onSelect: (value: string) => void;
}

export interface SearchableSelectController {
  root: HTMLElement;
  syncFromSelect(): void;
  clearSearch(): void;
}

export function createSearchableSelect(
  options: SearchableSelectOptions,
): SearchableSelectController {
  const { doc, select, placeholder, searchPlaceholder, onSearch, onSelect } = options;

  // Hide native select visually while keeping DOM ID & options synced for tests/accessibility
  select.classList.add('sr-only');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');

  const root = createEl(doc, 'div', 'relative w-full');

  const triggerBtn = createEl(
    doc,
    'button',
    'rm-input w-full flex items-center justify-between gap-2 text-left cursor-pointer hover:border-emerald-500/60',
  );
  triggerBtn.type = 'button';
  triggerBtn.setAttribute('aria-haspopup', 'listbox');
  triggerBtn.setAttribute('aria-expanded', 'false');

  const triggerLabel = createEl(doc, 'span', 'truncate', placeholder);
  const triggerChevron = createEl(doc, 'span', 'text-slate-400 text-[10px] shrink-0', '▾');
  triggerBtn.append(triggerLabel, triggerChevron);

  const popover = createEl(
    doc,
    'div',
    'rm-card absolute left-0 top-full z-50 mt-1.5 w-full min-w-[240px] p-2 shadow-2xl',
  );
  popover.hidden = true;
  popover.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  const searchInput = createEl(
    doc,
    'input',
    'rm-input w-full mb-1.5 text-xs py-1.5',
  ) as HTMLInputElement;
  searchInput.type = 'search';
  searchInput.placeholder = searchPlaceholder;
  searchInput.autocomplete = 'off';

  const list = createEl(doc, 'ul', 'max-h-60 overflow-y-auto space-y-0.5 text-xs');
  list.setAttribute('role', 'listbox');

  const closePopover = () => {
    popover.hidden = true;
    triggerBtn.setAttribute('aria-expanded', 'false');
  };

  const getOptionsFromSelect = (): SearchableOption[] =>
    Array.from(select.options).map((opt) => ({
      value: opt.value,
      label: opt.textContent ?? opt.value,
    }));

  const syncLabel = () => {
    const selectedOpt = select.options[select.selectedIndex];
    triggerLabel.textContent = selectedOpt?.textContent?.trim() || placeholder;
  };

  const renderList = (query = '') => {
    list.textContent = '';
    const q = query.trim().toLowerCase();
    const allOpts = getOptionsFromSelect();
    const filtered = q ? allOpts.filter((o) => o.label.toLowerCase().includes(q)) : allOpts;

    if (filtered.length === 0) {
      const empty = createEl(
        doc,
        'li',
        'px-2.5 py-2 text-slate-400 dark:text-slate-500 text-center',
        'No matches found',
      );
      list.appendChild(empty);
      return;
    }

    for (const opt of filtered) {
      const isSelected = opt.value === select.value;
      const item = createEl(
        doc,
        'li',
        `px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
          isSelected
            ? 'bg-emerald-500 text-white font-semibold'
            : 'text-slate-700 dark:text-slate-200 hover:bg-emerald-500/12 hover:text-emerald-700 dark:hover:text-emerald-300'
        }`,
        opt.label,
      );
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isSelected));
      item.addEventListener('click', () => {
        select.value = opt.value;
        syncLabel();
        closePopover();
        onSelect(opt.value);
      });
      list.appendChild(item);
    }
  };

  searchInput.addEventListener('input', () => {
    onSearch?.(searchInput.value);
    renderList(searchInput.value);
  });

  triggerBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const willOpen = popover.hidden;
    if (willOpen) {
      renderList(searchInput.value);
      popover.hidden = false;
      triggerBtn.setAttribute('aria-expanded', 'true');
      searchInput.focus();
    } else {
      closePopover();
    }
  });

  doc.addEventListener('click', (event) => {
    if (!popover.hidden && !root.contains(event.target as Node)) {
      closePopover();
    }
  });

  doc.addEventListener('keydown', (event) => {
    if (!popover.hidden && event.key === 'Escape') {
      closePopover();
    }
  });

  popover.append(searchInput, list);
  root.append(select, triggerBtn, popover);
  syncLabel();

  return {
    root,
    syncFromSelect() {
      syncLabel();
      if (!popover.hidden) {
        renderList(searchInput.value);
      }
    },
    clearSearch() {
      searchInput.value = '';
      if (!popover.hidden) {
        renderList('');
      }
    },
  };
}
