const el = <K extends keyof HTMLElementTagNameMap>(
	tag: K,
	cls = "",
	text = "",
) => {
	const node = document.createElement(tag);
	node.className = cls;
	if (text) node.textContent = text;
	return node;
};
function row(...children: HTMLElement[]) {
	const r = el("div", "row");
	r.append(...children);
	return r;
}
function button(s: string, fn: () => unknown, cls = "") {
	const b = el("button", cls, s);
	b.type = "button";
	b.onclick = () => fn();
	return b;
}
function select(
	label: string,
	items: string[],
	format: (x: string) => string,
	value: string,
	change: (v: string) => void,
) {
	const s = el("select");
	s.setAttribute("aria-label", label);
	for (const x of items) s.add(new Option(format(x), x));
	s.value = value;
	s.onchange = () => change(s.value);
	return s;
}

export { button, el, row, select };
