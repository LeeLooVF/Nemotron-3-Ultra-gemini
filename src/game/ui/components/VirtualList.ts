// ============================================================================
// VIRTUAL LIST — Défilement 60 FPS sur 1 200 articles sans fuite mémoire
// ============================================================================

export interface VirtualListOptions<T> {
  itemHeight: number;
  renderItem: (item: T, index: number) => HTMLElement;
  getKey: (item: T) => string;
  overscan?: number;
  emptyHtml?: string;
}

export class VirtualList<T> {
  private container: HTMLElement;
  private options: Required<Pick<VirtualListOptions<T>, 'itemHeight' | 'renderItem' | 'getKey' | 'overscan'>> & {
    emptyHtml: string;
  };
  private items: T[] = [];
  private scrollEl: HTMLDivElement;
  private contentEl: HTMLDivElement;
  private renderedNodes = new Map<string, HTMLDivElement>();
  private pool: HTMLDivElement[] = [];
  private rafId: number | null = null;
  private boundOnScroll: () => void;

  constructor(container: HTMLElement, options: VirtualListOptions<T>) {
    this.container = container;
    this.options = {
      overscan: options.overscan ?? 6,
      emptyHtml: options.emptyHtml ?? '<div class="item-card"><div class="item-desc">Aucun élément trouvé.</div></div>',
      itemHeight: options.itemHeight,
      renderItem: options.renderItem,
      getKey: options.getKey
    };

    this.container.innerHTML = '';
    this.scrollEl = document.createElement('div');
    this.scrollEl.className = 'virtual-list-scroll';

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'virtual-list-content';

    this.scrollEl.appendChild(this.contentEl);
    this.container.appendChild(this.scrollEl);

    this.boundOnScroll = () => this.scheduleRender();
    this.scrollEl.addEventListener('scroll', this.boundOnScroll, { passive: true });
  }

  setItems(items: T[], resetScroll = true): void {
    this.items = items;
    this.clearMounted();
    if (resetScroll) {
      this.scrollEl.scrollTop = 0;
    }
    this.render();
  }

  refresh(): void {
    this.clearMounted();
    this.render();
  }

  private clearMounted(): void {
    this.renderedNodes.forEach(node => {
      node.remove();
      this.pool.push(node);
    });
    this.renderedNodes.clear();
  }

  private scheduleRender(): void {
    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  private render(): void {
    const total = this.items.length;
    if (total === 0) {
      this.clearMounted();
      this.contentEl.style.height = 'auto';
      this.contentEl.innerHTML = this.options.emptyHtml;
      return;
    }

    if (this.renderedNodes.size === 0 && this.contentEl.children.length > 0) {
      this.contentEl.innerHTML = '';
    }

    const itemH = this.options.itemHeight;
    const scrollTop = this.scrollEl.scrollTop;
    const viewH = this.scrollEl.clientHeight || 560;
    const overscan = this.options.overscan;

    const startIdx = Math.max(0, Math.floor(scrollTop / itemH) - overscan);
    const endIdx = Math.min(total, Math.ceil((scrollTop + viewH) / itemH) + overscan);

    this.contentEl.style.height = `${total * itemH}px`;

    const visibleKeys = new Set<string>();
    for (let i = startIdx; i < endIdx; i++) {
      visibleKeys.add(this.options.getKey(this.items[i]));
    }

    // Recycler les lignes sorties de la fenêtre visible
    this.renderedNodes.forEach((node, key) => {
      if (!visibleKeys.has(key)) {
        node.remove();
        this.pool.push(node);
        this.renderedNodes.delete(key);
      }
    });

    const frag = document.createDocumentFragment();
    for (let i = startIdx; i < endIdx; i++) {
      const item = this.items[i];
      const key = this.options.getKey(item);
      let row = this.renderedNodes.get(key);
      if (!row) {
        row = this.pool.pop() || document.createElement('div');
        row.className = 'virtual-list-row';
        row.innerHTML = '';
        row.appendChild(this.options.renderItem(item, i));
        row.style.top = `${i * itemH}px`;
        row.style.height = `${itemH}px`;
        this.renderedNodes.set(key, row);
        frag.appendChild(row);
      } else {
        row.style.top = `${i * itemH}px`;
      }
    }

    if (frag.childNodes.length > 0) {
      this.contentEl.appendChild(frag);
    }
  }

  destroy(): void {
    this.scrollEl.removeEventListener('scroll', this.boundOnScroll);
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.renderedNodes.clear();
    this.pool.length = 0;
  }
}
