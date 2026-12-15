import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth/require-user";
import { inviteForRequote, requoteOptions } from "@/server/request/requote";
import { assertRateLimit, userKey } from "@/lib/observability/rate-limit";
import { RequoteButton } from "./RequoteButton";

export async function RequoteInvitations({ userId, requestId }: { userId: string; requestId: string }) {
  const options = await requoteOptions(userId, requestId);
  if (!options?.firms.length) return null;
  return (
    <section className="my-4 rounded-2xl bg-teal-50 px-5 py-4 text-sm leading-6 text-teal-950">
      <h2 className="font-semibold">Önceki firmalardan yeni teklif isteyin</h2>
      <p>Seçtiğiniz firmaya bu talep için uygulama içi davet gider. Önceki fiyat ve koşullar aktarılmaz.</p>
      {options.firms.map(firm => (
        <RequoteButton key={firm.id} name={firm.name}
          invite={invite.bind(null, requestId, firm.id, options.version)} />
      ))}
    </section>
  );
}

async function invite(requestId: string, firmId: string, version: string) {
  "use server";
  const user = await requireUser();
  if (![requestId, firmId, version].every(value => typeof value === "string" && value.length <= 128)) return false;
  assertRateLimit({ key: userKey("request.requote", user.id), limit: 15, windowMs: 60_000 });
  const sent = await inviteForRequote(user.id, requestId, firmId, version);
  if (sent) revalidatePath("/panel/taleplerim/" + requestId);
  return sent;
}
