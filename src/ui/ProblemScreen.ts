import { iconSvg } from '../core/icons';
import { report, stopRecording, type takeCrash } from '../core/blackBox';
import { screens } from '../core/input/Screens';
import { startScreenLoop } from '../core/input/screenLoop';
import { activeSlot, localStore, reloadIntoSlot, saveKeyFor } from '../state/slots';

/**
 * **"There was a problem"** (Jim, 25 Dec 2026: *"There should be a 'there was a
 * problem' screen to make it clear what's happening"*). Up when the page before
 * this one died without leaving (`core/blackBox.ts`), when the graphics are
 * taken away, and when the game's own frame keeps failing.
 *
 * Carry on goes straight back into the game she was in, where she was, by a
 * reload: whatever went wrong is gone with the page.
 */
export function showProblem(why: string, detail: { crash?: ReturnType<typeof takeCrash>; error?: unknown } = {}): void {
  const splash = document.getElementById('boot-splash');
  if (!splash || splash.classList.contains('problem')) return;
  // Written before anything here changes what it says.
  const text = report(why, detail.error, detail.crash ?? undefined);
  console.error(text);
  stopRecording();
  splash.className = 'problem';
  splash.innerHTML =
    '<div class="boot-card park-unavailable" role="alert"><h1>Oh no!</h1>' +
    '<p class="park-unavailable-line">There was a problem and the park stopped.</p>' +
    '<button type="button" class="shop-buy park-unavailable-go">' +
    `<span class="emoji">${iconSvg('retry')}</span><span>Carry on</span></button></div>`;
  const card = splash.firstElementChild as HTMLElement;
  card.querySelector('button')?.addEventListener('click', carryOn);
  card.append(copyReportButton(() => text));
  screens.add({ name: 'problem', root: splash, isOpen: () => true, urgent: true });
  startScreenLoop();
}

function carryOn(): void {
  const slot = activeSlot();
  if (!localStore()?.getItem(saveKeyFor(slot))) {
    location.reload();
    return;
  }
  // Back to where she was, not to wherever a link first put her.
  history.replaceState(null, '', `/${location.search}`);
  reloadIntoSlot({ slot, action: 'resume' });
}

/** One press puts the technical report on the clipboard; where that is refused, shows it to copy by hand. */
export function copyReportButton(text: () => string): HTMLElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'shop-buy park-unavailable-go problem-copy';
  button.textContent = 'Copy report';
  button.addEventListener('click', () => {
    const done = (): void => {
      button.textContent = 'Copied!';
    };
    const byHand = (): void => {
      const area = document.createElement('textarea');
      area.className = 'problem-report';
      area.readOnly = true;
      area.value = text();
      button.replaceWith(area);
      area.select();
    };
    // Absent on a page that is not https, whatever the types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (clipboard) clipboard.writeText(text()).then(done, byHand);
    else byHand();
  });
  return button;
}
