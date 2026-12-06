/**
 * Choosing in a SUNSKY dropdown (components/SelectMenu), the site's replacement for the browser's
 * <select> since 7 Dec 2026: open it with a click, then click the option, as a person does.
 */
import { screen } from '@testing-library/react';

export const chooseIn = async (user, trigger, value) => {
  await user.click(trigger);
  const opts = [...(trigger.parentElement?.querySelectorAll('[role="option"]') || [])];
  const opt = opts.find((o) => o.dataset.value === String(value));
  if (!opt) throw new Error(`no option "${value}" in the list`);
  await user.click(opt);
};

/** The results page's sort menu (the first one, where a page renders two). */
export const sortMenu = (name = 'Resultaten sorteren') => screen.getAllByRole('button', { name })[0];

export default { chooseIn, sortMenu };
