import { enqueueCdnJob, type QueueProgressEvent } from "./cdn-queue";
import { expireAccountToken } from "./db";
import { getValidAccessToken, isRejectedTokenError, requestCdnLink } from "./torbox";

interface MintCdnLinkOptions {
  userId: number;
  torboxAccountId: number;
  torboxTorrentId: number;
  torboxFileId: number;
  userIp?: string;
  signal?: AbortSignal;
  onProgress?: (event: QueueProgressEvent) => void;
}

export async function mintCdnLink(options: MintCdnLinkOptions): Promise<string> {
  const { userId, torboxAccountId, torboxTorrentId, torboxFileId, userIp, signal, onProgress } =
    options;
  let rejectedToken: string | null = null;

  const attempt = () =>
    enqueueCdnJob({
      userId,
      queueKey: torboxAccountId,
      signal,
      onProgress,
      run: async (jobSignal, releaseSlot) => {
        const accessToken = await getValidAccessToken(torboxAccountId, jobSignal);
        releaseSlot();
        try {
          return await requestCdnLink(
            torboxTorrentId,
            torboxFileId,
            accessToken,
            jobSignal,
            userIp
          );
        } catch (e) {
          if (isRejectedTokenError(e)) rejectedToken = accessToken;
          throw e;
        }
      },
    });

  try {
    return await attempt();
  } catch (e) {
    if (!rejectedToken) throw e;
    await expireAccountToken(torboxAccountId, rejectedToken);
    return attempt();
  }
}
