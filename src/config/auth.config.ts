const flag = import.meta.env.VITE_SKIP_AUTH;

/**
 * Lets the UI open without a backend session. On by default for local development only:
 * a production build requires sign-in unless VITE_SKIP_AUTH=true is set on purpose.
 */
export const SKIP_AUTH = flag === 'true' || (import.meta.env.DEV && flag !== 'false');
