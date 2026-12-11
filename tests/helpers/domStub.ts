/**
 * Minimal DOM stub for vitest's node environment.
 *
 * The knowledge panel and source viewer only use a small, well-defined DOM
 * surface (create/append/replaceChildren/textContent/classList/attributes/
 * addEventListener/focus/scrollIntoView/isConnected). This stub implements
 * exactly that surface so their behavior can be exercised without jsdom.
 */

type Listener = (event: Record<string, unknown>) => void;

export class FakeElement {
  readonly tagName: string;
  children: FakeElement[] = [];
  parentNode: FakeElement | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Listener[]>();
  dataset: Record<string, string> = {};
  scrollIntoViewCalls: Array<Record<string, unknown>> = [];
  focused = false;
  __connectedRoot = false;

  private _classes: string[] = [];
  private _text = '';

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  /** Reflect common HTML properties onto the attributes map. */
  get href(): string {
    return this.getAttribute('href') ?? '';
  }

  set href(value: string) {
    this.setAttribute('href', value);
  }

  get target(): string {
    return this.getAttribute('target') ?? '';
  }

  set target(value: string) {
    this.setAttribute('target', value);
  }

  get rel(): string {
    return this.getAttribute('rel') ?? '';
  }

  set rel(value: string) {
    this.setAttribute('rel', value);
  }

  get value(): string {
    return this.getAttribute('value') ?? '';
  }

  set value(value: string) {
    this.setAttribute('value', value);
  }

  get classList(): {
    add: (...names: string[]) => void;
    remove: (...names: string[]) => void;
    contains: (name: string) => boolean;
  } {
    const self = this;
    return {
      add(...names: string[]) {
        for (const name of names) {
          if (!self._classes.includes(name)) self._classes.push(name);
        }
      },
      remove(...names: string[]) {
        self._classes = self._classes.filter((c) => !names.includes(c));
      },
      contains(name: string) {
        return self._classes.includes(name);
      },
    };
  }

  get className(): string {
    return this._classes.join(' ');
  }

  set className(value: string) {
    this._classes = value.length === 0 ? [] : value.split(/\s+/);
  }

  get isConnected(): boolean {
    let node: FakeElement | null = this;
    while (node !== null) {
      if (node.__connectedRoot) return true;
      node = node.parentNode;
    }
    return false;
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text;
    return this.children.map((child) => child.textContent).join('');
  }

  set textContent(value: string) {
    this.children = [];
    this._text = value;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.push(node);
    }
  }

  replaceChildren(...nodes: FakeElement[]): void {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...nodes);
  }

  remove(): void {
    if (this.parentNode) {
      const siblings = this.parentNode.children;
      const idx = siblings.indexOf(this);
      if (idx >= 0) siblings.splice(idx, 1);
      this.parentNode = null;
    }
  }

  addEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: Listener): void {
    const list = this.listeners.get(type) ?? [];
    const idx = list.indexOf(listener);
    if (idx >= 0) list.splice(idx, 1);
  }

  dispatch(type: string, event: Record<string, unknown> = {}): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener({ target: this, ...event });
    }
  }

  focus(): void {
    this.focused = true;
    stubState.lastFocused = this;
  }

  scrollIntoView(options?: Record<string, unknown>): void {
    this.scrollIntoViewCalls.push(options ?? {});
  }

  /** Depth-first search for elements matching a predicate. */
  queryAll(predicate: (node: FakeElement) => boolean): FakeElement[] {
    const found: FakeElement[] = [];
    for (const child of this.children) {
      if (predicate(child)) found.push(child);
      found.push(...child.queryAll(predicate));
    }
    return found;
  }
}

export const stubState: { lastFocused: FakeElement | null } = {
  lastFocused: null,
};

export interface DomStub {
  document: FakeElement & {
    head: FakeElement;
    createElement: (tag: string) => FakeElement;
    addEventListener: FakeElement['addEventListener'];
    removeEventListener: FakeElement['removeEventListener'];
    dispatch: FakeElement['dispatch'];
  };
  root: FakeElement;
}

/**
 * Cast a FakeElement to the HTMLElement type the panel/viewer APIs expect.
 * Safe: at runtime the stub is what those APIs actually receive.
 */
export function asDom(node: FakeElement): HTMLElement {
  return node as unknown as HTMLElement;
}

/**
 * Install `document` on globalThis and return the fake document plus a
 * pre-marked connected root (panel/viewer containers append to it).
 */
export function installDomStub(): DomStub {
  const head = new FakeElement('head');
  const doc = new FakeElement('document') as DomStub['document'];
  Object.assign(doc, {
    head,
    createElement: (tag: string) => new FakeElement(tag),
    addEventListener: head.addEventListener.bind(head),
    removeEventListener: head.removeEventListener.bind(head),
    dispatch: head.dispatch.bind(head),
  });
  (globalThis as unknown as { document?: unknown }).document = doc;
  const root = new FakeElement('div');
  root.__connectedRoot = true;
  stubState.lastFocused = null;
  return { document: doc, root };
}

/** The <style> element(s) the panel injects into document.head. */
export function injectedStyleText(): string {
  const docTarget = globalThis as unknown as { document?: DomStub['document'] };
  const styles = docTarget
    .document!.head.queryAll((node) => node.tagName === 'STYLE');
  return styles.map((style) => style.textContent).join('\n');
}
