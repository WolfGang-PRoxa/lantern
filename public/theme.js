// Chargé avant la feuille de style : la page a tout de suite le bon fond, sans éclair sombre ou clair.
// Le thème choisi dans Paramètres est appliqué ensuite (src/client/theme.ts).
document.documentElement.dataset.theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
