/**
 * Set PUBLISHED to true and fill the effective date only after every blocker in
 * the C2 checklist is cleared. Until then production builds expose neither the
 * page nor its login link (Vercel auto-deploys the main branch).
 * Keep these as plain literals: the bundler has to fold them to drop the page.
 */
export const PRIVACY_POLICY_PUBLISHED: boolean = false;
export const PRIVACY_POLICY_EFFECTIVE_DATE = '';
