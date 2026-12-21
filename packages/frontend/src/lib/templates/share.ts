/** Every share path shows this; the community site keeps what it is sent. */
export const SHARE_TEMPLATE_CONFIRMATION = {
  title: 'Share this template?',
  description:
    'The community site opens with it filled in, and you send it from there for review. Service credentials, API keys and addon passwords are replaced with placeholders when a template is built from your configuration, but variant scripts, addon URLs, regex patterns and other free text are included as written. Check them for keys, tokens or personal details before sending it.',
  actionText: 'I checked, open the site',
  actionIntent: 'primary' as const,
};

export const POPUP_BLOCKED =
  'The browser blocked the community site from opening. Allow pop-ups for this page and try again.';
