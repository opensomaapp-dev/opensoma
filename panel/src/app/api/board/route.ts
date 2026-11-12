import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { createBoardTask, listBoard } from "@/lib/fs/board-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(listBoard());
  } catch (err) {
    return errorResponse(err);
  }
}

const createSchema = z.object({
  title: z.string().trim().min(1, tr("La tarea necesita un título")),
  description: z.string().optional(),
  labels: z.array(z.string()).optional(),
  acceptance: z.array(z.string().trim().min(1)).optional(),
});

export async function POST(req: Request) {
  try {
    return NextResponse.json(createBoardTask(createSchema.parse(await req.json())), { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
