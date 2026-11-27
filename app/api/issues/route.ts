import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveUser } from "@/lib/api-auth";
import { ISSUE_CATEGORIES } from "@/lib/db/index";
import { createIssueReport, getIssueReportsForUser } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const createIssueSchema = z.object({
  category: z.enum(ISSUE_CATEGORIES),
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(160),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the issue in at least 10 characters")
    .max(2000),
  media_id: z.number().int().positive().nullable().optional(),
  file_id: z.number().int().positive().nullable().optional(),
});

export async function GET(request?: Request) {
  const log = createRouteLogger("/api/issues", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    const reports = await getIssueReportsForUser(user.id);
    log.debug({ userId: user.id, count: reports.length, status: 200 }, "Listed user issue reports");
    return NextResponse.json({ reports });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Issues fetch failed");
    return NextResponse.json({ error: "Failed to load issue reports" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const log = createRouteLogger("/api/issues", request);

  try {
    const { user, errorResponse } = await requireActiveUser();
    if (errorResponse) return errorResponse;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      log.warn({ userId: user.id, status: 400, reason: "invalid_json" }, "Rejected issue report");
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsed = createIssueSchema.safeParse(body);
    if (!parsed.success) {
      log.warn({ userId: user.id, status: 400, reason: "validation_failed" }, "Rejected issue payload");
      return NextResponse.json(
        { error: parsed.error.issues[0].message },
        { status: 400 }
      );
    }

    const result = await createIssueReport({
      userId: user.id,
      category: parsed.data.category,
      title: parsed.data.title,
      description: parsed.data.description,
      mediaId: parsed.data.media_id ?? null,
      fileId: parsed.data.file_id ?? null,
    });

    if (!result.ok) {
      log.warn(
        {
          userId: user.id,
          mediaId: parsed.data.media_id ?? null,
          fileId: parsed.data.file_id ?? null,
          status: 404,
        },
        "Issue report target not found"
      );
      return NextResponse.json({ error: result.error }, { status: 404 });
    }

    log.info(
      {
        userId: user.id,
        reportId: result.report.id,
        category: result.report.category,
        mediaId: result.report.mediaId,
        fileId: result.report.fileId,
        status: 201,
      },
      "Created issue report"
    );

    return NextResponse.json({ success: true, report: result.report }, { status: 201 });
  } catch (error) {
    log.error({ err: error, status: 500 }, "Issue creation failed");
    return NextResponse.json({ error: "Failed to submit issue report" }, { status: 500 });
  }
}
