import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import {
  getBannersVersionSignature,
  getContinueWatchingVersionSignature,
  getLibraryVersionSignature,
  getTvLibraryVersionSignature,
} from "./db";

export async function getLibEtag(userId: number): Promise<string> {
  const signature = await getLibraryVersionSignature(userId);
  const hash = createHash("md5").update(signature).digest("hex");
  return `W/"lib-v2-${userId}-${hash}"`;
}

export async function getTvLibEtag(): Promise<string> {
  const signature = await getTvLibraryVersionSignature();
  const hash = createHash("md5").update(signature).digest("hex");
  return `W/"tvlib-v2-${hash}"`;
}

export async function getBannersEtag(): Promise<string> {
  const signature = await getBannersVersionSignature();
  const hash = createHash("md5").update(signature).digest("hex");
  return `W/"banners-v1-${hash}"`;
}

export async function getContinueWatchingEtag(userId: number): Promise<string> {
  const signature = await getContinueWatchingVersionSignature(userId);
  const hash = createHash("md5").update(signature).digest("hex");
  return `W/"cw-v1-${userId}-${hash}"`;
}

export function validateETag(request: NextRequest, etag: string): NextResponse | null {
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) {
    const tags = ifNoneMatch.split(",").map((tag) => tag.trim());
    if (tags.includes(etag) || tags.includes("*")) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          Etag: etag,
          "Cache-Control": "private, no-cache",
        },
      });
    }
  }

  return null;
}
