/**
 * Filling in the checkout, for tests that are about something else.
 *
 * Every checkout test needs a complete step-1 form before it can reach the behaviour it
 * actually asserts. Doing that by field POSITION made every one of them break the moment a
 * field moved — which is exactly what happened when the Private/Professional tabs became a
 * single form. These helpers find fields by their LABEL, so a reordered or renamed section
 * costs one line here instead of six test files.
 *
 * Values are set through the native setter React reads, not typed character by character:
 * typing is not what any of these tests is checking, and across a dozen fields it was most of
 * their wall clock. Clicks stay as real user events in the tests themselves.
 */

import { fireEvent } from '@testing-library/react';

const setValue = (el, value) => {
  if (!el) return;
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

// Two field shapes on step 1: the contact card's boxed fields (label inside the frame) and
// the traveller cards' label-above fields. Both are found the same way — by their label.
const labelOf = (field) => (field.querySelector('.ck-label, .ck-tvf-label')?.textContent || '')
  .replace(/\*/g, '').trim().toLowerCase();

/**
 * The field whose label starts with `label`. `root` may be an element to search inside OR an
 * already-filtered list of fields — the customer details span more than one card, so the
 * contact helpers pass a list ("every field that is not a traveller's") instead.
 */
export const fieldByLabel = (label, root = document) => {
  const want = label.toLowerCase();
  const fields = Array.isArray(root) ? root : [...root.querySelectorAll('.ck-field, .ck-tvf')];
  return fields.find((f) => labelOf(f).startsWith(want));
};

/**
 * Choose in a SUNSKY dropdown (components/SelectMenu, the checkout's lists since batch 5): open
 * it with a real click, then click the option whose value is `value` (`true`: the first one).
 */
const choose = (trigger, value) => {
  fireEvent.click(trigger);
  const opts = [...(trigger.parentElement?.querySelectorAll('[role="option"]') || [])];
  const opt = value === true ? opts.find((o) => o.dataset.value) : opts.find((o) => o.dataset.value === String(value));
  if (!opt) throw new Error(`no option "${value}" in the list`);
  fireEvent.click(opt);
  return trigger;
};

/** The control of a field: its input, native select, textarea or SUNSKY dropdown trigger. */
export const controlOf = (field) => field?.querySelector('input, select, textarea, button[aria-haspopup="listbox"]');

/** Set one field by label. Lists take the first real option when given `true`. */
export const fill = (label, value, root = document) => {
  const el = controlOf(fieldByLabel(label, root));
  if (!el) throw new Error(`no checkout field labelled "${label}"`);
  if (el.tagName === 'BUTTON') return choose(el, value);
  if (el.tagName === 'SELECT' && value === true) {
    setValue(el, el.options[1]?.value ?? '');
    return el;
  }
  setValue(el, value);
  return el;
};

/**
 * The customer card — the person we contact about the booking.
 *
 * Scoped by what these fields are NOT — a traveller's — rather than by a layout class. The
 * customer details have been split across cards more than once, and every time they were, a
 * helper anchored on the first `.ck-boxed` silently started filling the wrong half.
 */
export const contactFields = () =>
  [...document.querySelectorAll('.ck-field, .ck-tvf')].filter((f) => !f.closest('.ck-trav'));

export const fillContact = ({
  firstName = 'Ali', lastName = 'Benli', email = 'ali@example.com',
  phone = '+32475123456', emergencyPhone = '+32476987654',
  street = 'Rue de la Loi', houseNumber = '42', postalCode = '1000', city = 'Brussels',
  country = true, nationality = true,
  // The main booker must be 18 or older (Levent, 24 Nov 2026), so the date is now required.
  dateOfBirth = '1985-06-15',
} = {}) => {
  // Names and nationality are SCOPED to the contact card — the traveller cards carry labels
  // with the same words. The address and the ways to reach the booker live in their own card
  // and are unique on the step, so they are found document-wide.
  const card = contactFields();
  fill('voornaam', firstName, card);
  fill('achternaam', lastName, card);
  fill('nationaliteit', nationality, card);
  if (dateOfBirth) setDob(card, dateOfBirth);

  fill('straatnaam', street);
  fill('huisnr', houseNumber);
  fill('postcode', postalCode);
  fill('stad', city);
  fill('land', country);
  fill('telefoonnummer', phone);
  fill('e-mailadres', email);
  fill('telefoonnummer contactpersoon', emergencyPhone);
};

/** Company details, once "I am a business customer" is ticked. */
export const fillCompany = ({ name = 'SunSky Travel BV', vat = 'BE0123456789' } = {}) => {
  const card = contactFields();
  fill('bedrijfsnaam', name, card);
  fill('btw-nummer', vat, card);
};

/** One traveller card, by index. `dob` is skipped when the row arrived locked from the search. */
export const fillTraveller = (index, { firstName = 'Ali', lastName = 'Benli', dob = '1990-01-01', gender = 'MALE' } = {}) => {
  const card = [...document.querySelectorAll('.ck-trav')][index];
  if (!card) throw new Error(`no traveller card at index ${index}`);
  fill('voornaam', firstName, card);
  fill('achternaam', lastName, card);
  fill('nationaliteit', true, card);
  // Gender is a pair of radios — a real click, because that is what drives the change.
  const radios = [...card.querySelectorAll('.ck-radio input[type="radio"]')];
  (gender === 'FEMALE' ? radios[1] : radios[0])?.click();
  // A child whose date of birth came from the search has no editable field until it is
  // unlocked — leave that one alone.
  if (dob) setDob(card, dob);
};

/**
 * The date-of-birth field inside a traveller card. False when the row arrived locked.
 *
 * It is the site's own date field now (typed dd/mm/jjjj, components/DateInput), not a browser
 * date input, so the ISO date is written the way a person types it.
 */
export const setDob = (root, iso) => {
  const el = fieldByLabel('geboortedatum', root)?.querySelector('input[data-date-input]');
  if (!el) return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  setValue(el, m ? `${m[3]}/${m[2]}/${m[1]}` : '');
  return true;
};

/** The ISO date a date field currently holds ('' while empty or half-typed). */
export const dobOf = (root) => root?.querySelector('input[data-date-input]')?.dataset.iso || '';

/** Contact + every traveller card on screen. */
export const fillStepOne = (opts = {}) => {
  fillContact(opts.contact);
  [...document.querySelectorAll('.ck-trav')].forEach((_, i) => {
    fillTraveller(i, (opts.travellers && opts.travellers[i]) || {});
  });
};

/**
 * Tick every booking condition on the payment step.
 *
 * The conditions are accepted ONE BY ONE — there is no single "I agree to the above" box any
 * more — and the list itself varies with the booking (the insurance line only appears when
 * cover was bought). Tests that just want to reach the pay button ask for all of them here,
 * so adding a condition later does not mean editing four test files.
 *
 * Returns how many were ticked, so a test can assert the list is the length it expects.
 */
export const acceptConditions = () => {
  const boxes = [...document.querySelectorAll('.ck-cond-item input[type="checkbox"]')];
  boxes.forEach((b) => { if (!b.checked) b.click(); });
  return boxes.length;
};

export default { fill, controlOf, fieldByLabel, fillContact, fillCompany, fillTraveller, fillStepOne, setDob, dobOf, acceptConditions };
