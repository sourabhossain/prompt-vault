import './onboarding.css';
import { injectTokens } from '../shared/ui/tokens';

// The onboarding page is static; this entry only injects the shared design tokens so the
// page's var(--pv-*) references resolve (light/dark handled by the tokens).
injectTokens();
