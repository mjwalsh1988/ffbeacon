import type { Json } from "@/lib/database.types";

/**
 * The value type the generated database types give a NOT NULL jsonb column
 * on insert and update. It is Json without null, because a JSON null cannot
 * be stored in a column that forbids NULL.
 *
 * Code that builds such a value from an app type (a settings object, a
 * payload, a raw upstream object) casts to this type at the write, as it
 * cast to Json before the generator tightened the column types.
 */
export type JsonColumn = NonNullable<Json>;
