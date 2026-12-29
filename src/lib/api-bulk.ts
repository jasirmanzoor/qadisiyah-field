import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { BulkSearchHit } from "@/lib/types";
import { uid } from "@/lib/utils";
import {
  lastDigits,
  matchQueryToDealer,
  parseLookupLines,
  type MatchableDealer,
} from "@/lib/bulk-match";
import { type DealerRow, scoped } from "@/lib/api-shared";

function asMatchable(d: DealerRow): MatchableDealer {
  return {
    id: d.id,
    nameEn: d.name_en,
    nameAr: d.name_ar ?? "",
    phone: d.listed_phone ?? "",
  };
}

/**
 * Server-side roster lookup for bulk search. A line that matches a showroom
 * returns that showroom's names and phone; a line that does not keeps what the
 * user typed (as the name, or as the phone when it is a number) so "Add new"
 * never creates a nameless pin.
 */
export const bulkSearch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { queries: string }) => input)
  .handler(async ({ context, data }) => {
    const { sql, scope } = await scoped(context.userId);
    const lines = parseLookupLines(data.queries || "");
    if (!lines.length) return { ok: true as const, hits: [] as BulkSearchHit[], runsToday: 0, cap: 0, charged: 0 };
    const rows = await sql`select id, name_en, name_ar, listed_phone from dealerships where user_id = ${scope}` as DealerRow[];
    const roster = rows.map(asMatchable);
    const hits: BulkSearchHit[] = lines.map((query) => {
      const m = matchQueryToDealer(query, roster);
      const isPhone = lastDigits(query).length >= 8 && !/\p{L}/u.test(query);
      return {
        id: uid(),
        query,
        nameEn: m?.nameEn ?? (isPhone ? "" : query),
        nameAr: m?.nameAr ?? "",
        phone: m?.phone ?? (isPhone ? query : ""),
        matchDealershipId: m?.id ?? null,
        lat: null,
        lng: null,
        sourceUrl: null,
        note: "",
      };
    });
    return { ok: true as const, hits, runsToday: 0, cap: 0, charged: 0 };
  });
