/** Makes an element with these classes, at the end of `parent` if there is one. */
export function element(kind, name, parent) {
  const made = document.createElement(kind);
  made.className = name;
  parent?.append(made);
  return made;
}
