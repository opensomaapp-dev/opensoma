import { PackSkillsPage } from "@/components/packs/PackSkillsPage";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <PackSkillsPage packId={id} />;
}
