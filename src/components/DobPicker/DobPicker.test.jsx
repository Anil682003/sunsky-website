import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DobPicker from './DobPicker';

// A controlled wrapper, because the bug this component once had only appears when a parent owns
// the value: the parent stores one ISO string, a half-entered date does not make one, and so a
// partial entry came straight back as an empty control. Testing with a fixed value would never
// have caught it.
function Harness({ initial = '', travelDate = '2026-10-10', onValue }) {
  const [value, setValue] = useState(initial);
  return (
    <DobPicker
      id="dob"
      label="Date of birth, child 1"
      value={value}
      onChange={(iso) => { setValue(iso); onValue?.(iso); }}
      travelDate={travelDate}
    />
  );
}

const field = () => screen.getByLabelText('Date of birth, child 1');

describe('typing a date (Levent 6 Dec 2026: the site\'s own date field, not three dropdowns)', () => {
  it('keeps what is typed while the date is still incomplete', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), '1408');
    expect(field()).toHaveValue('14/08');
    await user.type(field(), '2018');
    expect(field()).toHaveValue('14/08/2018');
  });

  it('tells the parent nothing real until the date is real', async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await user.type(field(), '140820');
    expect(onValue.mock.calls.every(([iso]) => iso === '')).toBe(true);
    await user.type(field(), '18');
    expect(onValue).toHaveBeenLastCalledWith('2018-08-14');
  });

  it('shows the age once it can be worked out, against the travel date', async () => {
    const user = userEvent.setup();
    render(<Harness travelDate="2026-10-10" />);
    await user.type(field(), '14082018');
    expect(screen.getByText(/\b8\b/)).toBeInTheDocument();
  });

  it('shows a date set from outside', () => {
    render(<Harness initial="2019-03-05" />);
    expect(field()).toHaveValue('05/03/2019');
  });
});

describe('picking on the calendar', () => {
  it('jumps to a year and a month, then takes the day', async () => {
    const user = userEvent.setup();
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await user.click(screen.getByRole('button', { name: /calendar|kalender/i }));
    const cal = screen.getByRole('dialog');
    await user.click(within(cal).getByRole('button', { name: /choose month and year|kies maand en jaar/i }));
    // Year blocks of twelve; the calendar opened eight years back, so 2018 is on screen or one
    // page back.
    const yearBtn = within(cal).queryByRole('button', { name: '2018' })
      || (await user.click(within(cal).getByRole('button', { name: /previous years|vorige jaren/i })),
      within(cal).getByRole('button', { name: '2018' }));
    await user.click(yearBtn);
    await user.click(within(cal).getByRole('button', { name: /^(august|augustus)$/i }));
    await user.click(within(cal).getByRole('button', { name: /^14 (august|augustus) 2018$/i }));
    expect(onValue).toHaveBeenLastCalledWith('2018-08-14');
    expect(field()).toHaveValue('14/08/2018');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('errors', () => {
  it('stays quiet while the date is merely unfinished', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), '14');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('speaks up as soon as a complete date is impossible', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    // 2021 is not a leap year, so 29 February does not exist. Nothing further the customer
    // types will fix it, so it is wrong straight away rather than on submit.
    await user.type(field(), '29022021');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(field()).toHaveAttribute('aria-invalid', 'true');
  });

  it('says a future date is in the future', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(field(), `0101${new Date().getFullYear() + 1}`);
    expect(screen.getByRole('alert')).toHaveTextContent(/future|toekomst/i);
  });

  it('marks the field, not just the message, once Save asks for it', () => {
    render(<DobPicker id="d2" label="x" value="" onChange={() => {}} travelDate="2026-10-10" showError />);
    expect(document.querySelector('[aria-invalid="true"]')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('a child is 0 to 17 on the travel date (Levent, 23 Dec 2026, point 22)', () => {
  it('refuses 01/01/2000 as a child and says to add an adult', async () => {
    const user = userEvent.setup();
    render(<Harness travelDate="2027-04-10" />);
    await user.type(field(), '01012000');
    expect(field()).toHaveValue('01/01/2000');
    expect(screen.getByRole('alert')).toHaveTextContent(/18 (jaar of ouder|or older)/i);
  });
});
