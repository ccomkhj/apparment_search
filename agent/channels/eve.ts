import { httpBasic, localDev } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

// The dashboard and the agent share one login (scripts/start.mjs creates it on first start).
const password = process.env.APARTMENT_PASSWORD;

export default eveChannel({
  auth: [...(password ? [httpBasic({ username: process.env.APARTMENT_USER ?? "me", password }, { realm: "apartment-search" })] : []), localDev()],
});
