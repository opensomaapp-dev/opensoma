import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { editBoardTask, getBoardTask } from "@/lib/fs/board-fs";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  try {
    return NextResponse.json(getBoardTask((await params).id));
  } catch (err) {
    return errorResponse(err);
  }
}

const editSchema = z.object({
  status: z.enum(["todo", "doing", "done"]).optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  check: z.array(z.number().int().positive()).optional(),
  uncheck: z.array(z.number().int().positive()).optional(),
  note: z.string().trim().min(1).optional(),
  addAcceptance: z.array(z.string().trim().min(1)).optional(),
});

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    return NextResponse.json(editBoardTask((await params).id, editSchema.parse(await req.json())));
  } catch (err) {
    return errorResponse(err);
  }
}
