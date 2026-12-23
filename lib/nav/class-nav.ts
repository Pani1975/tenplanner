import { unstable_cache } from "next/cache";
import { db } from "@/db";
import { navCacheKey, navParamsFromKey } from "@/lib/nav/cache-key";
import { classes } from "@/db/schema";
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getActiveWorkClubId, sharedWithClubCondition } from "@/lib/clubs";
import {
  classSearchCondition,
  classSearchNameRank,
} from "@/lib/classes/search";
import { NIVEL_ORDER } from "@/lib/exercise-taxonomy";

export type ClassNavParams = Record<string, string | string[] | undefined>;

const TABS = ["all", "library", "mine", "favorites", "drafts"] as const;

function paramList(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.map((v) => v.trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

export const CLASS_SORTS = [
  "nivel",
  "alpha",
  "popular",
  "recent",
  "oldest",
] as const;
export type ClassSort = (typeof CLASS_SORTS)[number];

/** Orden por defecto: de menor a mayor nivel. */
export const CLASS_SORT_DEFAULT: ClassSort = "nivel";

export function parseClassSort(params: ClassNavParams): ClassSort {
  const v = typeof params.sort === "string" ? params.sort : "";
  return (CLASS_SORTS as readonly string[]).includes(v)
    ? (v as ClassSort)
    : CLASS_SORT_DEFAULT;
}

/** Times a session has been created from this class — used to rank "más populares". */
const CLASS_POPULARITY_SQL = sql`(select count(*)::int from sessions s where s.source_class_id = ${classes.id})`;

// Posición de cada nivel en NIVEL_ORDER (1 = el más bajo). Un valor fuera de
// la lista (o sin nivel) va al final.
const NIVEL_NO_RANK = NIVEL_ORDER.length + 1;
const NIVEL_ORDER_ARRAY = sql`ARRAY[${sql.join(
  NIVEL_ORDER.map((id) => sql`${id}`),
  sql`, `
)}]::text[]`;

// Una clase puede tener varios niveles: se ordena por el más bajo de ellos.
// Si no hay ninguno reconocido, se usa el campo `nivel` heredado.
const CLASS_NIVEL_RANK_SQL = sql`coalesce(
  (select min(array_position(${NIVEL_ORDER_ARRAY}, lvl.v))
     from jsonb_array_elements_text(coalesce(${classes.niveles}, '[]'::jsonb)) as lvl(v)),
  array_position(${NIVEL_ORDER_ARRAY}, ${classes.nivel}),
  ${NIVEL_NO_RANK}
)`;

/**
 * Returns the ORDER BY clauses for a given sort mode. Shared by the list
 * page's display query and the nav-ids query so pagination and Next/Previous
 * always reflect the same order the coach sees on screen.
 */
export function classOrderBy(sort: ClassSort, search = ""): SQL[] {
  // Al buscar, primero las clases que tienen las palabras en el nombre.
  const rank =
    sort === "nivel" || sort === "alpha"
      ? classSearchNameRank(search)
      : undefined;
  const order = baseClassOrder(sort);
  return rank ? [rank, ...order] : order;
}

function baseClassOrder(sort: ClassSort): SQL[] {
  switch (sort) {
    case "nivel":
      return [sql`${CLASS_NIVEL_RANK_SQL} asc`, asc(classes.name)];
    case "popular":
      return [sql`${CLASS_POPULARITY_SQL} desc`, desc(classes.createdAt)];
    case "recent":
      return [desc(classes.createdAt)];
    case "oldest":
      return [asc(classes.createdAt)];
    case "alpha":
    default:
      return [asc(classes.name)];
  }
}

/**
 * Returns the ordered list of class ids matching the same filters as the
 * /classes list page (app/(public)/classes/page.tsx), used to compute
 * Next/Previous navigation on the class detail page.
 *
 * IMPORTANT: keep this in sync with the filter logic in that page.
 */
export async function getFilteredClassIds(
  params: ClassNavParams,
  opts: { userId: string | null }
): Promise<string[]> {
  const { userId } = opts;

  const requestedTab = (params.tab as string) ?? "all";
  const tab = TABS.includes(requestedTab as (typeof TABS)[number])
    ? (requestedTab as (typeof TABS)[number])
    : "all";
  const activeTab =
    !userId && (tab === "mine" || tab === "favorites") ? "all" : tab;

  if (activeTab === "drafts") return [];

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const nivel = typeof params.nivel === "string" ? params.nivel : "";
  const duracion = typeof params.duracion === "string" ? params.duracion : "";
  const aspectoList = paramList(params.aspecto);
  const golpeList = paramList(params.golpe);
  const autoriaList = paramList(params.autoria);

  const activeClubId = userId ? await getActiveWorkClubId(userId) : null;
  const mineOrClub = userId
    ? sharedWithClubCondition(
        classes.createdBy,
        classes.clubId,
        userId,
        activeClubId
      )
    : null;

  const conds: SQL[] = [eq(classes.status, "published")];
  if (activeTab === "mine" && userId) {
    conds.push(mineOrClub!);
  } else if (activeTab === "library") {
    conds.push(eq(classes.isLibrary, true));
  } else if (activeTab === "favorites" && userId) {
    conds.push(
      sql`${classes.id} IN (SELECT class_id FROM class_favorites WHERE user_id = ${userId})`
    );
  } else {
    conds.push(
      userId
        ? or(eq(classes.isLibrary, true), mineOrClub!)!
        : eq(classes.isLibrary, true)
    );
  }
  const search = q ? classSearchCondition(q) : undefined;
  if (search) conds.push(search);
  if (nivel) {
    conds.push(
      or(
        sql`${classes.niveles} @> ${JSON.stringify([nivel])}::jsonb`,
        eq(classes.nivel, nivel)
      )!
    );
  }
  if (aspectoList.length > 0) {
    conds.push(
      or(
        ...aspectoList.map(
          (a) =>
            or(
              sql`${classes.aspectosJuego} @> ${JSON.stringify([a])}::jsonb`,
              eq(classes.aspectoJuego, a)
            )!
        )
      )!
    );
  }
  if (duracion === "120") {
    conds.push(sql`${classes.duracionMinutes} > 90`);
  } else if (duracion) {
    const d = Number(duracion);
    if (Number.isFinite(d)) conds.push(eq(classes.duracionMinutes, d));
  }
  if (golpeList.length > 0) {
    conds.push(
      or(
        ...golpeList.map(
          (g) => sql`${classes.golpes}::jsonb @> ${`["${g}"]`}::jsonb`
        )
      )!
    );
  }

  if (autoriaList.length > 0) {
    conds.push(
      or(
        inArray(classes.autoria, autoriaList),
        ...(autoriaList.includes("libre") ? [isNull(classes.autoria)] : [])
      )!
    );
  }

  const rows = await db
    .select({ id: classes.id })
    .from(classes)
    .where(and(...conds))
    .orderBy(...classOrderBy(parseClassSort(params), q))
    .limit(2000);

  return rows.map((r) => r.id);
}

/**
 * Igual que `getFilteredClassIds`, pero sin sesión (visitantes y robots del
 * sitemap) guarda la lista una hora para no consultar Supabase en cada ficha.
 */
export async function getClassNavIds(
  params: ClassNavParams,
  opts: { userId: string | null }
): Promise<string[]> {
  if (opts.userId) return getFilteredClassIds(params, opts);
  return getAnonymousClassIds(
    navCacheKey(params, [
      "tab",
      "q",
      "nivel",
      "duracion",
      "aspecto",
      "golpe",
      "autoria",
      "sort",
    ])
  );
}

const getAnonymousClassIds = unstable_cache(
  async (key: string) =>
    getFilteredClassIds(navParamsFromKey(key), { userId: null }),
  ["class-nav-anon-v2"],
  { revalidate: 3600 }
);

/** Query-string keys the /classes list uses for filtering. */
export function classNavQueryString(params: ClassNavParams): string {
  const p = new URLSearchParams();
  if (params.tab && params.tab !== "all") p.set("tab", params.tab as string);
  if (params.q) p.set("q", params.q as string);
  if (params.nivel) p.set("nivel", params.nivel as string);
  if (params.duracion) p.set("duracion", params.duracion as string);
  for (const v of paramList(params.aspecto)) p.append("aspecto", v);
  for (const v of paramList(params.golpe)) p.append("golpe", v);
  for (const v of paramList(params.autoria)) p.append("autoria", v);
  const sort = parseClassSort(params);
  if (sort !== CLASS_SORT_DEFAULT) p.set("sort", sort);
  return p.toString();
}
