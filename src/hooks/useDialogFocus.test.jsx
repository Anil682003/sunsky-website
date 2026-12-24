import { useRef, useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { pressable, useDialogFocus } from './useDialogFocus';

// Levent, 24 Dec 2026: "Keyboard navigation, Escape behaviour and focus restoration."
function Box({ name, onClose, modal, children }) {
  const ref = useRef(null);
  useDialogFocus(ref, true, { onClose, modal });
  return <div ref={ref} role="dialog" aria-label={name}><button>{name} first</button>{children}<button>{name} last</button></div>;
}
function Page({ modal = true }) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button onClick={() => setOuter(true)}>open</button>
      <input aria-label="elsewhere" />
      {outer && <Box name="outer" modal={modal} onClose={() => setOuter(false)}><button onClick={() => setInner(true)}>more</button></Box>}
      {inner && <Box name="inner" onClose={() => setInner(false)} />}
    </>
  );
}

describe('useDialogFocus', () => {
  it('focus goes in, Tab stays in, Escape closes and focus returns', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByText('open'));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.tab();
    expect(screen.getByText('outer first')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByText('outer last')).toHaveFocus();
    await user.tab();
    expect(screen.getByText('outer first')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('open')).toHaveFocus();
  });

  it('one Escape closes only the popup on top', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByText('open'));
    await user.click(screen.getByText('more'));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'inner' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'outer' })).toBeInTheDocument();
    expect(screen.getByText('more')).toHaveFocus();
  });

  it('focus returns too when something inside took it by itself (autoFocus)', async () => {
    function Auto() {
      const [on, setOn] = useState(false);
      const ref = useRef(null);
      useDialogFocus(ref, on, { onClose: () => setOn(false) });
      return <><button onClick={() => setOn(true)}>photos</button>{on && <div ref={ref} role="dialog"><button autoFocus>close</button></div>}</>;
    }
    const user = userEvent.setup();
    render(<Auto />);
    await user.click(screen.getByText('photos'));
    expect(screen.getByText('close')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.getByText('photos')).toHaveFocus();
  });

  it('a dropdown lets Tab leave', async () => {
    const user = userEvent.setup();
    render(<Page modal={false} />);
    await user.click(screen.getByText('open'));
    screen.getByText('outer last').focus();
    await user.tab();
    expect(screen.getByText('outer first')).not.toHaveFocus();
  });

  it('pressable: Enter and Space press it, a key inside a child does not', async () => {
    const user = userEvent.setup();
    let n = 0;
    render(<div {...pressable(() => { n += 1; })} aria-label="field"><input aria-label="child" /></div>);
    screen.getByRole('button', { name: 'field' }).focus();
    await user.keyboard('{Enter} ');
    expect(n).toBe(2);
    await user.type(screen.getByLabelText('child'), 'a b');
    expect(n).toBe(2);
  });
});
