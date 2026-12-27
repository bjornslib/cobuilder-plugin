/**
 * A small fake of the browser document, enough to mount one pane of the web page in Node: elements with a class, a text, children, attributes,
 * `dataset`, the form fields that the panes set, events, `click()` (inert on a disabled element, as in a browser), `focus()`, and `querySelector`
 * for simple selectors: a tag, `#id`, `.class`, and `[attr]` or `[attr="value"]`, joined with no space. The vitest run has no DOM library.
 */
type Listener = (event: FakeEvent) => void;
type FakeEvent = { type: string; target: FakeElement; key?: string; shiftKey?: boolean; isComposing?: boolean; preventDefault(): void };

const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

export class FakeElement {
	readonly tagName: string;
	id = "";
	className = "";
	hidden = false;
	disabled = false;
	rows = 0;
	value = "";
	placeholder = "";
	type = "";
	title = "";
	readonly dataset: Record<string, string> = {};
	readonly style: Record<string, string> = {};
	children: FakeElement[] = [];
	parent: FakeElement | null = null;
	private ownText = "";
	private readonly attributes = new Map<string, string>();
	private readonly listeners = new Map<string, Listener[]>();

	constructor(
		tag: string,
		private readonly doc: FakeDocument,
	) {
		this.tagName = tag.toUpperCase();
	}

	get textContent(): string {
		return this.ownText + this.children.map((child) => child.textContent).join("");
	}

	set textContent(text: string) {
		this.ownText = text;
		this.replaceChildren();
	}

	get classList() {
		const names = () => this.className.split(/\s+/).filter((name) => name !== "");
		const set = (list: string[]) => {
			this.className = [...new Set(list)].join(" ");
		};
		return {
			add: (...add: string[]) => set([...names(), ...add]),
			remove: (...drop: string[]) => set(names().filter((name) => !drop.includes(name))),
			contains: (name: string) => names().includes(name),
			toggle: (name: string, force?: boolean) => {
				const on = force ?? !names().includes(name);
				set(on ? [...names(), name] : names().filter((other) => other !== name));
				return on;
			},
		};
	}

	append(...nodes: (FakeElement | string)[]): void {
		for (const node of nodes) {
			const child = typeof node === "string" ? this.doc.createTextNode(node) : node;
			child.parent?.removeChild(child);
			child.parent = this;
			this.children.push(child);
		}
	}

	appendChild(node: FakeElement): FakeElement {
		this.append(node);
		return node;
	}

	prepend(...nodes: (FakeElement | string)[]): void {
		const rest = this.children;
		this.children = [];
		this.append(...nodes);
		this.children.push(...rest);
	}

	before(...nodes: (FakeElement | string)[]): void {
		const parent = this.parent;
		if (parent === null) return;
		const at = parent.children.indexOf(this);
		const after = parent.children.slice(at);
		parent.children = parent.children.slice(0, at);
		parent.append(...nodes);
		parent.children.push(...after);
	}

	contains(node: FakeElement | null): boolean {
		for (let at = node; at !== null; at = at.parent) if (at === this) return true;
		return false;
	}

	replaceChildren(...nodes: (FakeElement | string)[]): void {
		for (const child of this.children) child.parent = null;
		this.children = [];
		this.append(...nodes);
	}

	replaceWith(...nodes: (FakeElement | string)[]): void {
		const parent = this.parent;
		if (parent === null) return;
		const at = parent.children.indexOf(this);
		const before = parent.children.slice(0, at);
		const after = parent.children.slice(at + 1);
		this.parent = null;
		parent.children = before;
		parent.append(...nodes);
		parent.children.push(...after);
	}

	removeChild(child: FakeElement): void {
		this.children = this.children.filter((other) => other !== child);
		child.parent = null;
	}

	remove(): void {
		this.parent?.removeChild(this);
	}

	setAttribute(name: string, value: string): void {
		if (name.startsWith("data-")) this.dataset[camel(name.slice(5))] = String(value);
		else if (name === "id") this.id = String(value);
		else if (name === "class") this.className = String(value);
		else this.attributes.set(name, String(value));
	}

	getAttribute(name: string): string | null {
		if (name.startsWith("data-")) return this.dataset[camel(name.slice(5))] ?? null;
		if (name === "id") return this.id === "" ? null : this.id;
		if (name === "class") return this.className === "" ? null : this.className;
		if (name === "disabled") return this.disabled ? "" : null;
		if (name === "hidden") return this.hidden ? "" : null;
		return this.attributes.get(name) ?? null;
	}

	hasAttribute(name: string): boolean {
		return this.getAttribute(name) !== null;
	}

	removeAttribute(name: string): void {
		if (name.startsWith("data-")) delete this.dataset[camel(name.slice(5))];
		else if (name === "disabled") this.disabled = false;
		else if (name === "hidden") this.hidden = false;
		else this.attributes.delete(name);
	}

	addEventListener(type: string, listener: Listener): void {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
	}

	removeEventListener(type: string, listener: Listener): void {
		this.listeners.set(type, (this.listeners.get(type) ?? []).filter((other) => other !== listener));
	}

	dispatchEvent(event: Omit<FakeEvent, "target" | "preventDefault">): void {
		const full: FakeEvent = { ...event, target: this, preventDefault() {} };
		for (const listener of this.listeners.get(event.type) ?? []) listener(full);
	}

	click(): void {
		if (!this.disabled) this.dispatchEvent({ type: "click" });
	}

	focus(): void {
		this.doc.activeElement = this;
	}

	closest(selector: string): FakeElement | null {
		for (let node: FakeElement | null = this; node !== null; node = node.parent) if (node.matches(selector)) return node;
		return null;
	}

	matches(selector: string): boolean {
		const parts = selector.trim().match(/^[\w-]+|#[\w-]+|\.[\w-]+|\[[^\]]+\]/g) ?? [];
		if (parts.join("") !== selector.trim()) throw new Error(`The fake document cannot read the selector ${selector}`);
		return parts.every((part) => {
			if (part.startsWith("#")) return this.id === part.slice(1);
			if (part.startsWith(".")) return this.classList.contains(part.slice(1));
			if (part.startsWith("[")) {
				const found = /^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(part);
				if (found === null) throw new Error(`The fake document cannot read the selector ${selector}`);
				const value = this.getAttribute(found[1] as string);
				return found[2] === undefined ? value !== null : value === found[2];
			}
			return this.tagName === part.toUpperCase();
		});
	}

	querySelectorAll(selector: string): FakeElement[] {
		return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
	}

	querySelector(selector: string): FakeElement | null {
		return this.querySelectorAll(selector)[0] ?? null;
	}
}

export class FakeDocument {
	activeElement: FakeElement | null = null;
	readonly body: FakeElement;
	hidden = false;

	constructor(ids: string[] = []) {
		this.body = new FakeElement("body", this);
		for (const id of ids) {
			const node = new FakeElement("div", this);
			node.id = id;
			this.body.append(node);
		}
	}

	createElement(tag: string): FakeElement {
		return new FakeElement(tag, this);
	}

	createTextNode(text: string): FakeElement {
		const node = new FakeElement("#text", this);
		node.textContent = text;
		return node;
	}

	getElementById(id: string): FakeElement | null {
		return this.body.querySelector(`#${id}`);
	}

	querySelector(selector: string): FakeElement | null {
		return this.body.querySelector(selector);
	}

	querySelectorAll(selector: string): FakeElement[] {
		return this.body.querySelectorAll(selector);
	}

	addEventListener(): void {}
}
