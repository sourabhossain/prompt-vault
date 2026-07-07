import './onboarding.css';
import { injectTokens } from '../shared/ui/tokens';
import { slashMark } from '../shared/ui/icons';

// The onboarding page is static; this entry injects the shared design tokens so the page's
// var(--pv-*) references resolve (light/dark handled by the tokens), then stamps the product
// signature (the // mark) into every placeholder — one icon source, used consistently.
injectTokens();
for (const slot of document.querySelectorAll('[data-slash-mark]')) {
  slot.appendChild(slashMark(document));
}
