/** Print fresh values for BETTER_AUTH_SECRET and SECRETS_ENCRYPTION_KEY. */
import { randomBytes } from "node:crypto";

console.log(`BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`);
console.log(`SECRETS_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`);
console.log("\nAdd these to .env.local (and your host's environment). Never commit them.");
