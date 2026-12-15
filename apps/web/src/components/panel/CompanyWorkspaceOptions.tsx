import { prisma } from "@/lib/prisma";
import { CompanyWorkspacePicker } from "./CompanyWorkspacePicker";

export async function CompanyWorkspaceOptions({
  userId,
  destination,
}: {
  userId: string;
  destination: "/panel/firma" | "/panel/ekip" | "/panel/envanter";
}) {
  const memberships = await prisma.companyMember.findMany({
    where: {
      userId,
      status: "ACTIVE",
      company: {
        deletedAt: null,
        status: { in: ["ACTIVE", "PENDING_VERIFICATION", "DRAFT"] },
      },
    },
    select: { company: { select: { id: true, name: true } } },
    orderBy: { joinedAt: "desc" },
  });
  return (
    <CompanyWorkspacePicker
      companies={memberships.map(({ company }) => company)}
      destination={destination}
    />
  );
}
