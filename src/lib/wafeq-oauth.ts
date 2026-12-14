export const WAFEQ_OAUTH_CALLBACK_PATH = '/api/public/wafeq/oauth/callback';

/** The settings screen, authorization request and token exchange share this exact URL. */
export function wafeqOAuthRedirectUri(origin: string): string {
  return `${new URL(origin).origin}${WAFEQ_OAUTH_CALLBACK_PATH}`;
}
