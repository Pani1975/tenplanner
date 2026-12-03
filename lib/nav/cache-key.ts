// Clave de caché estable para los filtros de los listados (ejercicios,
// clases): solo las claves indicadas, ordenadas, con sus valores repetidos.
export type NavParams = Record<string, string | string[] | undefined>;

export function navCacheKey(params: NavParams, keys: readonly string[]) {
  const p = new URLSearchParams();
  for (const key of [...keys].sort()) {
    const value = params[key];
    if (value === undefined) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of [...values].sort()) if (item) p.append(key, item);
  }
  return p.toString();
}

/** Deshace `navCacheKey`: una clave con varios valores vuelve como lista. */
export function navParamsFromKey(key: string): NavParams {
  const p = new URLSearchParams(key);
  const out: NavParams = {};
  for (const name of new Set(p.keys())) {
    const all = p.getAll(name);
    out[name] = all.length > 1 ? all : all[0];
  }
  return out;
}
