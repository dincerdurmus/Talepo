import { cache } from "react";
import { getCompanyWorkspace } from "@/lib/panel/company-workspace";
import { requireUser } from "@/server/auth/require-user";

// Liste ve seçilen yazışma aynı istekte aynı kullanıcı ve firma bağlamını kullanır.
export const getMessagingContext = cache(async () => {
  const user = await requireUser();
  return { user, now: Date.now(), workspace: await getCompanyWorkspace(user.id) };
});
