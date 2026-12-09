import { ok, withApi } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth";

export const POST = withApi(async () => clearSessionCookie(ok({ loggedOut: true })));
