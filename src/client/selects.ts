// Menu déroulant ouvert (dessiné par la page, voir « Menus déroulants » dans styles.css) : Échap ferme seulement sa
// liste. Sans cela, la fenêtre de dialogue qui contient le menu se fermerait en même temps.
export function keepEscapeForOpenSelect() {
  if (!CSS.supports('selector(select:open)')) return;
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && document.querySelector('select:open')) event.stopPropagation();
    },
    true,
  );
}
