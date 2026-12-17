// Runs before the body is parsed, so the first layout already matches the layout page.js sets up
// (folded menu, preview language switch). Without it the page lays out twice and the browser's
// scroll restoration lands on the first, taller layout.
document.documentElement.classList.add('js');
