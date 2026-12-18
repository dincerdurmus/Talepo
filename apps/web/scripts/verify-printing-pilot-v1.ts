/** Exercise the opt-in flow without a database, a real session or outgoing notifications. */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

for (const suite of ["matching", "company-preferences", "conversation", "followups", "handoff"]) {
  execFileSync(process.execPath, ["--import", "tsx", join(__dirname, "verify-print-" + suite + ".ts")], { stdio: "inherit" });
}
execFileSync(process.execPath, [join(__dirname, "verify-printing-routing.cjs")], { stdio: "inherit" });
