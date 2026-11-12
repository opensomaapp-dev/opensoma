import { NuevaSkillPage } from "@/components/packs/NewSkillPage";

type Props = { params: Promise<{ id: string }> };

export default async function Page({ params }: Props) {
  const { id } = await params;
  return <NuevaSkillPage packId={id} />;
}
