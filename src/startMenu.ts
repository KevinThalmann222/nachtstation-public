export function prepareStartMenu(menu: HTMLElement) {
  const watch = document.querySelector<HTMLButtonElement>('#watch-prologue')!;
  const restart = document.querySelector<HTMLButtonElement>('#restart')!;
  const confirmation = document.querySelector<HTMLDialogElement>('#restart-confirmation')!;

  restart.addEventListener('click', () => {
    confirmation.returnValue = '';
    confirmation.showModal();
  });
  confirmation.addEventListener('close', () => {
    if (confirmation.returnValue === 'restart') window.location.reload();
  });

  return {
    ready(openPrologue: () => void) {
      watch.disabled = false;
      watch.addEventListener('click', openPrologue);
      menu.dataset.ready = 'true';
    },
    paused() {
      menu.dataset.phase = 'pause';
      watch.hidden = true;
      restart.hidden = false;
    },
  };
}
