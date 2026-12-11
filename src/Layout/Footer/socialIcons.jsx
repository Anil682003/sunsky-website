/**
 * Social media icons in the footer. The links come from CMS → Footer → Social Media; an icon
 * shows when its link is an http(s) address (Levent, 11 Dec 2026: the url alone decides, no
 * on/off switch). Order is the CMS order.
 */

const PLATFORMS = {
  facebook: {
    label: 'Facebook',
    icon: <path d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.5V10H7v4h2.5v8h4v-8H17l.6-4h-4.1V8.7c0-.4.3-.7.7-.7z" />,
  },
  instagram: {
    label: 'Instagram',
    icon: (
      <g fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
      </g>
    ),
  },
  tiktok: {
    label: 'TikTok',
    icon: <path d="M16.5 3c.4 2.3 1.9 3.9 4.2 4.1v3.4c-1.6 0-3-.5-4.2-1.3v6.3a6.2 6.2 0 1 1-6.2-6.2c.3 0 .6 0 .9.1v3.5a2.7 2.7 0 1 0 1.8 2.6V3h3.5z" />,
  },
  youtube: {
    label: 'YouTube',
    icon: <path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.6 2.6 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8a2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3L10 15z" />,
  },
  linkedin: {
    label: 'LinkedIn',
    icon: <path d="M4 3.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM2.3 9h3.5v11.5H2.3V9zm5.7 0h3.3v1.6c.5-.9 1.7-1.9 3.5-1.9 3.7 0 4.4 2.4 4.4 5.6v6.2h-3.5v-5.5c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.6H8V9z" />,
  },
  x: {
    label: 'X',
    icon: <path d="M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.9L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z" />,
  },
  whatsapp: {
    label: 'WhatsApp',
    icon: (
      <g>
        <path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M9.2 7.6c.3 0 .5 0 .7.5l.8 1.9c.1.2 0 .5-.1.7l-.6.7c-.1.2-.1.4 0 .6.6 1.1 1.5 2 2.7 2.6.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.8.9c.3.1.4.3.4.5 0 .5-.2 1.2-.7 1.5-.6.4-1.4.6-2.4.3-1.4-.4-2.9-1.4-4-2.7-1-1.2-1.6-2.4-1.7-3.4-.1-.9.3-1.7.8-2.2.3-.3.5-.4.8-.4z" />
      </g>
    ),
  },
  pinterest: {
    label: 'Pinterest',
    icon: <path d="M12 2a10 10 0 0 0-3.6 19.3c-.1-.8-.2-2 0-2.9l1.3-5.4s-.3-.7-.3-1.6c0-1.5.9-2.6 2-2.6.9 0 1.4.7 1.4 1.5 0 .9-.6 2.3-.9 3.6-.3 1.1.6 2 1.7 2 2 0 3.5-2.1 3.5-5.2 0-2.7-2-4.6-4.8-4.6-3.3 0-5.2 2.5-5.2 5 0 1 .4 2.1.9 2.7.1.1.1.2.1.3l-.3 1.4c0 .2-.2.3-.4.2-1.4-.7-2.3-2.7-2.3-4.4 0-3.6 2.6-6.9 7.5-6.9 3.9 0 7 2.8 7 6.6 0 3.9-2.5 7.1-5.9 7.1-1.2 0-2.3-.6-2.6-1.3l-.7 2.7c-.3 1-1 2.2-1.4 2.9A10 10 0 1 0 12 2z" />,
  },
};

const isWebUrl = (url) => /^https?:\/\/\S+$/i.test(String(url || '').trim());

/** PURE. The links worth an icon: known platform and an http(s) url. */
export function visibleSocialLinks(list) {
  return (Array.isArray(list) ? list : [])
    .map((l) => ({ platform: String(l?.platform || '').trim().toLowerCase(), url: String(l?.url || '').trim(), active: l?.active }))
    .filter((l) => PLATFORMS[l.platform] && isWebUrl(l.url));
}

export default function SocialLinks({ links, className, linkClassName }) {
  const items = visibleSocialLinks(links);
  if (!items.length) return null;
  return (
    <div className={className}>
      {items.map(({ platform, url }) => (
        <a
          key={platform}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={PLATFORMS[platform].label}
          title={PLATFORMS[platform].label}
          className={linkClassName}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">
            {PLATFORMS[platform].icon}
          </svg>
        </a>
      ))}
    </div>
  );
}
