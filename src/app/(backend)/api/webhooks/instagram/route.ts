import { webhookHandlers } from "../handler";

/** Meta webhook for instagram: GET verification, POST events (signed with META_APP_SECRET). */
export const { GET, POST } = webhookHandlers("instagram");
