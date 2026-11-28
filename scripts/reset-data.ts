/**
 * Reset campaigns, tasks and targets to the starting data from the terminal
 * (same code as the in-app "Reset to original data" button).
 * Usage: npm run reset-data
 */
import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local" });
loadEnv();
import { supabaseAdmin } from "../src/lib/supabase";
import { resetWorkingData } from "../src/lib/reset";

resetWorkingData(supabaseAdmin())
  .then((c) => console.log(`✓ Reset: ${c.campaigns} campaigns, ${c.tasks} tasks, ${c.targets} targets.`))
  .catch((e) => {
    console.error(`Failed: ${(e as Error).message}`);
    process.exit(1);
  });
