import { MtnClient } from "../providers/mtn/mtn.client";
import { env } from "../config/env";

async function main(): Promise<void> {
  if (!env.MTN_COLLECTION_SUBSCRIPTION_KEY) {
    throw new Error("Set MTN_COLLECTION_SUBSCRIPTION_KEY before provisioning.");
  }
  const host = process.env.MTN_PROVIDER_CALLBACK_HOST;
  const client = new MtnClient();
  const credentials = await client.provisionApiUser(host);
  console.log("\nMTN SANDBOX CREDENTIALS — SAVE THESE SECURELY\n");
  console.log(`MTN_API_USER=${credentials.apiUserId}`);
  console.log(`MTN_API_KEY=${credentials.apiKey}`);
  console.log("\nThe API key is shown once. Store it in your private environment configuration, never in Git.\n");
}

main().catch((error: unknown) => {
  console.error("MTN sandbox provisioning failed:", error);
  process.exit(1);
});
