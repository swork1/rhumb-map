// What a page gets when it asks for a source with GeoJSON.

/** `written` is the source as the style has it. `change` changes the style, `ask` answers a question about the source, and `readData` returns its current GeoJSON. */
export function geojsonSource(id, { data, ...rest }, change, ask, readData) {
  // What is in a cluster, as a promise, or for `tell(error, answer)`.
  const inside = (question, tell) => {
    const answer = ask({ source: id, ...question });
    const error = typeof answer === "string" && new Error(answer);
    if (tell) return void setTimeout(() => (error ? tell(error) : tell(null, answer)));
    return error ? Promise.reject(error) : Promise.resolve(answer);
  };
  // Pages read `_data` too, from before there was `serialize`.
  let dirty = false;
  let current = data;
  const own = {
    id, ...rest,
    get _data() { if (dirty) { current = readData(); dirty = false; } return current; },
    set _data(next) { current = next; dirty = false; },
    serialize: () => ({ ...rest, data: own._data }),
    getData: async () => own._data,
    setData(data) { change("setData", id, data); own._data = data; return own; },
    /** Applies `{ removeAll, remove, add, update }` by feature id or `promoteId`; refused with `generateId` or a source `filter`. */
    updateData(diff) { change("updateData", id, diff); dirty = true; return own; },
    getClusterOptions: () => ({ cluster: rest.cluster ?? false, clusterMaxZoom: rest.clusterMaxZoom ?? (rest.maxzoom ?? 18) - 1, clusterRadius: rest.clusterRadius ?? 50 }),
    setClusterOptions(options) { change("setClusterOptions", id, options); Object.assign(rest, options); return own; },
    getClusterExpansionZoom: (cluster, tell) => inside({ cluster, what: "zoom" }, tell),
    getClusterChildren: (cluster, tell) => inside({ cluster, what: "children" }, tell),
    getClusterLeaves: (cluster, most, skip, tell) => inside({ cluster, what: "leaves", most: most || 10, skip: skip || 0 }, tell),
  };
  return own;
}
