type Props<Tag extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[Tag], 'style' | 'children'>> & {
  readonly aria?: Readonly<Record<string, string>>;
};

export const label = (node: Element, aria: Readonly<Record<string, string>>): void => {
  for (const [name, value] of Object.entries(aria)) node.setAttribute(`aria-${name}`, value);
};

export const make = <Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  { aria = {}, ...props }: Props<Tag> = {},
  ...children: readonly (Node | string)[]
): HTMLElementTagNameMap[Tag] => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  label(node, aria);
  node.append(...children);
  return node;
};

export const pin = (node: HTMLElement, values: Readonly<Record<string, number | string>>): void => {
  for (const [name, value] of Object.entries(values)) node.style.setProperty(`--${name}`, String(value));
};

export const write = (node: Element, words: string): void => {
  if (node.textContent !== words) node.textContent = words;
};
