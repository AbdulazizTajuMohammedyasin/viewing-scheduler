// Writes .env.local for running Next.js and tests on the host machine, using the
// secrets that the running Docker stack generated for this clone.
//
//   docker compose up -d
//   npm run env:local
//
// Never prints secret values: the generator's output goes straight into the file.
// Arguments are passed to docker directly (no shell), so container paths are not
// rewritten by Git Bash on Windows.

import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";

let output;
try {
  output = execFileSync(
    "docker",
    ["compose", "run", "--rm", "--no-deps", "-T", "secrets", "node", "/opt/stack-secrets/generate.mjs", "--dotenv"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
} catch (error) {
  // stderr holds Docker's or the generator's error message, never secret values.
  const details = error.stderr?.toString().trim();
  console.error("Could not read the stack's secrets. Is the stack running? Try: docker compose up -d");
  if (details) console.error(details);
  process.exit(1);
}

if (!output.includes("SUPABASE_SERVICE_ROLE_KEY=")) {
  console.error("Unexpected output from the secrets service; .env.local was not changed.");
  process.exit(1);
}

const replacing = existsSync(".env.local");
writeFileSync(".env.local", output, { mode: 0o600 });
console.log(`${replacing ? "Updated" : "Created"} .env.local from the local stack's secrets.`);
