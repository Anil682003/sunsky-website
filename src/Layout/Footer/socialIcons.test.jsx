import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SocialLinks, { visibleSocialLinks } from './socialIcons';

describe('footer social links', () => {
  // The url alone decides (Levent, 11 Dec 2026): an old stored active:false no longer hides it.
  it('keeps only known platforms with an http(s) link', () => {
    const out = visibleSocialLinks([
      { platform: 'facebook', url: 'https://www.facebook.com/sunsky', active: true },
      { platform: 'instagram', url: '', active: true },
      { platform: 'tiktok', url: 'https://www.tiktok.com/@sunsky', active: false },
      { platform: 'youtube', url: 'javascript:alert(1)', active: true },
      { platform: 'myspace', url: 'https://myspace.com/sunsky', active: true },
      { platform: 'X', url: ' https://x.com/sunsky ' },
    ]);
    expect(out.map((l) => l.platform)).toEqual(['facebook', 'tiktok', 'x']);
    expect(out[2].url).toBe('https://x.com/sunsky');
  });

  it('shows WhatsApp like the others', () => {
    render(<SocialLinks links={[{ platform: 'whatsapp', url: 'https://wa.me/3212345678' }]} />);
    const a = screen.getByRole('link', { name: 'WhatsApp' });
    expect(a.getAttribute('href')).toBe('https://wa.me/3212345678');
    expect(a.getAttribute('target')).toBe('_blank');
  });

  it('renders nothing when no link is set (footer before the migration)', () => {
    const { container } = render(<SocialLinks links={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('opens each link in a new tab, safely, with an accessible name', () => {
    render(<SocialLinks links={[{ platform: 'instagram', url: 'https://www.instagram.com/sunsky', active: true }]} />);
    const a = screen.getByRole('link', { name: 'Instagram' });
    expect(a.getAttribute('href')).toBe('https://www.instagram.com/sunsky');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
