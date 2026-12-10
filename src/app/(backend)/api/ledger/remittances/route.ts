import { ok, withApi, badRequest } from "@/lib/api";
import { requireSeller } from "@/lib/auth";
import { listRemittances, recordRemittance } from "@/services/ledger";

/** GET /api/ledger/remittances?open=1&page= → recorded courier payments with their mismatches. */
export const GET = withApi(async (req) => {
  const { sellerId } = await requireSeller(req);
  const sp = req.nextUrl.searchParams;
  return ok(await listRemittances(sellerId, { page: Number(sp.get("page")) || 1, limit: Number(sp.get("limit")) || 10, open: sp.get("open") === "1" }));
});

/** POST /api/ledger/remittances { courier, remittedAt, reference?, amount?, lines? | csv? } */
export const POST = withApi(async (req) => {
  const { sellerId, actor } = await requireSeller(req);
  const body = await req.json().catch(() => {
    throw badRequest("Request body must be valid JSON", undefined, "INVALID_JSON");
  });
  return ok(await recordRemittance(sellerId, body, actor), { status: 201, message: "Remittance recorded" });
});
