import { writeFileSync } from "node:fs";
import type { BrowserWindow } from "electron";

/**
 * Smoke screenshots are documentation, not assertions. capturePage on a hidden window can wait for a
 * frame that never comes, so a slow capture is skipped instead of hanging the whole run.
 */
export async function saveShot(target: BrowserWindow, file: string, timeoutMs = 8000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const image = await Promise.race([target.capturePage(), new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), timeoutMs); })])
    .finally(() => clearTimeout(timer));
  if (image) writeFileSync(file, image.toPNG());
  else console.warn(`Smoke ekran görüntüsü atlandı (${timeoutMs} ms): ${file}`);
}
