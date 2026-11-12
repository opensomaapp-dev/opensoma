import { PackSkillPage } from "@/components/packs/PackSkillPage";

type Props = { params: Promise<{ id: string; skillId: string }> };

export default async function Page({ params }: Props) {
  const { id, skillId } = await params;
  return <PackSkillPage packId={id} skillId={skillId} />;
}
