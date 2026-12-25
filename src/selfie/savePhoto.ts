/**
 * **Saving a selfie to the device in her hands** (#1072) — Jim: *"it is saved
 * to the current device like a file download as an image file"*. Nothing is
 * uploaded anywhere.
 *
 * A download link does that in every browser, Safari on an iPhone or iPad
 * among them (it asks, then puts the file in Files, under Downloads). The one
 * place it does not is **the game added to an iPhone's or iPad's home screen**:
 * there a download does nothing at all, or opens the picture over the game with
 * no way back (WebKit bugs 275288 and 290847). The only way an installed web
 * app can save a file there is Apple's own sheet, whose "Save Image" puts it in
 * Photos and "Save to Files" in Files; so that is what Save opens there.
 */

export type SaveWay = 'download' | 'sheet';

/** What the choice of way is made from. */
export interface SaveDevice {
  readonly userAgent: string;
  readonly touchPoints: number;
  /** Running as an installed app, not in a browser's tab. */
  readonly installed: boolean;
  /** The sheet can take an image file. */
  readonly sheetTakesFiles: boolean;
}

export function saveWay(device: SaveDevice): SaveWay {
  // An iPad says it is a Mac; no Mac has a touch screen.
  const apple = /iPhone|iPad|iPod/.test(device.userAgent) || (/Macintosh/.test(device.userAgent) && device.touchPoints > 1);
  return apple && device.installed && device.sheetTakesFiles ? 'sheet' : 'download';
}

function thisDevice(file: File): SaveDevice {
  return {
    userAgent: navigator.userAgent,
    touchPoints: navigator.maxTouchPoints,
    installed: (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches,
    sheetTakesFiles: typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }),
  };
}

/** `Land of Good Places selfie 2026-12-25 16.04.09.jpg`: no name of hers in it, and none of the marks a file name may not have. */
export function selfieFileName(at: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `Land of Good Places selfie ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}.jpg`;
}

/**
 * Saves `file`. Must be called straight from the press: a browser opens the
 * sheet for nothing less. False if she put the sheet away without saving.
 */
export async function savePhoto(file: File): Promise<boolean> {
  if (saveWay(thisDevice(file)) === 'sheet') {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch {
      return false;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari reads it after the press has returned.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
