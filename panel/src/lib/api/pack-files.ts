import type { PackFileListItem } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

export type { PackFileListItem };
export type PackFileDoc = {
  id: string;
  content: string;
  path: string;
};

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.message === "string"
        ? data.message
        : tr("No se pudo completar la operación. Reintentar"),
    );
  }
  return data as T;
}

export type PackFileListResult = {
  items: PackFileListItem[];
  total: number;
  pagina: number;
  por_pagina: number;
};

export async function listPackSkills(
  packName: string,
  query?: { q?: string; pagina?: number; por_pagina?: number },
): Promise<PackFileListResult> {
  const params = new URLSearchParams();
  if (query?.q) params.set("q", query.q);
  if (query?.pagina) params.set("pagina", String(query.pagina));
  if (query?.por_pagina) params.set("por_pagina", String(query.por_pagina));
  const qs = params.toString();
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/skills${qs ? `?${qs}` : ""}`,
  );
  return parseJson(res);
}

export async function getPackSkill(
  packName: string,
  skillId: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/skills/${encodeURIComponent(skillId)}`,
  );
  return parseJson(res);
}

export async function savePackSkill(
  packName: string,
  skillId: string,
  content: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/skills/${encodeURIComponent(skillId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
  return parseJson(res);
}

export async function createPackSkill(
  packName: string,
  input: { id: string; description?: string; content?: string },
): Promise<{ id: string }> {
  const res = await fetch(`/api/packs/${encodeURIComponent(packName)}/skills`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function deletePackSkill(
  packName: string,
  skillId: string,
): Promise<void> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/skills/${encodeURIComponent(skillId)}`,
    { method: "DELETE" },
  );
  await parseJson(res);
}

export async function listPackAgents(
  packName: string,
  query?: { q?: string; pagina?: number; por_pagina?: number },
): Promise<PackFileListResult> {
  const params = new URLSearchParams();
  if (query?.q) params.set("q", query.q);
  if (query?.pagina) params.set("pagina", String(query.pagina));
  if (query?.por_pagina) params.set("por_pagina", String(query.por_pagina));
  const qs = params.toString();
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/agents${qs ? `?${qs}` : ""}`,
  );
  return parseJson(res);
}

export async function getPackAgent(
  packName: string,
  agentId: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/agents/${encodeURIComponent(agentId)}`,
  );
  return parseJson(res);
}

export async function savePackAgent(
  packName: string,
  agentId: string,
  content: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/agents/${encodeURIComponent(agentId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
  return parseJson(res);
}

export async function createPackAgent(
  packName: string,
  input: { id: string; description?: string; label?: string; content?: string },
): Promise<{ id: string }> {
  const res = await fetch(`/api/packs/${encodeURIComponent(packName)}/agents`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function deletePackAgent(
  packName: string,
  agentId: string,
): Promise<void> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/agents/${encodeURIComponent(agentId)}`,
    { method: "DELETE" },
  );
  await parseJson(res);
}

export async function listPackRules(
  packName: string,
  query?: { q?: string; pagina?: number; por_pagina?: number },
): Promise<PackFileListResult> {
  const params = new URLSearchParams();
  if (query?.q) params.set("q", query.q);
  if (query?.pagina) params.set("pagina", String(query.pagina));
  if (query?.por_pagina) params.set("por_pagina", String(query.por_pagina));
  const qs = params.toString();
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/rules${qs ? `?${qs}` : ""}`,
  );
  return parseJson(res);
}

export async function getPackRule(
  packName: string,
  ruleId: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/rules/${encodeURIComponent(ruleId)}`,
  );
  return parseJson(res);
}

export async function savePackRule(
  packName: string,
  ruleId: string,
  content: string,
): Promise<PackFileDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/rules/${encodeURIComponent(ruleId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
  return parseJson(res);
}

export async function createPackRule(
  packName: string,
  input: { id: string; description?: string; content?: string },
): Promise<{ id: string }> {
  const res = await fetch(`/api/packs/${encodeURIComponent(packName)}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function deletePackRule(
  packName: string,
  ruleId: string,
): Promise<void> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/rules/${encodeURIComponent(ruleId)}`,
    { method: "DELETE" },
  );
  await parseJson(res);
}

export type PackReadmeDoc = {
  content: string;
  path: string;
};

export async function getPackReadme(packName: string): Promise<PackReadmeDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/readme`,
  );
  return parseJson(res);
}

export async function savePackReadme(
  packName: string,
  content: string,
): Promise<PackReadmeDoc> {
  const res = await fetch(
    `/api/packs/${encodeURIComponent(packName)}/readme`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
  return parseJson(res);
}

export type PackTeam = { id: string; description: string; roles: string[] };

export async function listPackTeams(packName: string): Promise<PackTeam[]> {
  const res = await fetch(`/api/packs/${encodeURIComponent(packName)}/teams`);
  return (await parseJson<{ items: PackTeam[] }>(res)).items;
}
