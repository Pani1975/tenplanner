import { sql, type SQL } from "drizzle-orm";
import { classes } from "@/db/schema";
import {
  matchesAllWords,
  parseExerciseSearch,
  withoutAccents,
} from "@/lib/exercises/search";

/**
 * Buscador de clases. Mismo criterio que el de ejercicios: ignora tildes y
 * mayúsculas, busca palabra a palabra (todas deben aparecer, en cualquier
 * orden) y entiende singular/plural y sinónimos.
 *
 * Mira el nombre, los objetivos y los nombres de los ejercicios de la clase.
 * Lo usan la página /classes, su navegación anterior/siguiente y la API
 * GET /api/classes, para que las tres den los mismos resultados.
 */
const nameHaystack = withoutAccents(sql`${classes.name}`);

const contentHaystack = withoutAccents(sql`concat_ws(' ',
  ${classes.name},
  ${classes.objetivos},
  (select string_agg(concat_ws(' ', e.name, i.title), ' ')
     from class_blocks b
     join class_block_exercises i on i.block_id = b.id
     left join exercises e on e.id = i.exercise_id
    where b.class_id = ${classes.id})
)`);

/** Condición SQL, o `undefined` si no hay ninguna palabra útil. */
export function classSearchCondition(term: string): SQL | undefined {
  const groups = parseExerciseSearch(term);
  if (groups.length === 0) return undefined;
  return matchesAllWords(contentHaystack, groups);
}

/** 0 si todas las palabras están en el nombre, 1 si solo en el contenido. */
export function classSearchNameRank(term: string): SQL | undefined {
  const groups = parseExerciseSearch(term);
  if (groups.length === 0) return undefined;
  return sql`case when ${matchesAllWords(nameHaystack, groups)} then 0 else 1 end`;
}
