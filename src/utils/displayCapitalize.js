/**
 * Display-only capitalisation of names and free text ("john" -> "John"), applied to what the
 * admin API returns, in this site's API client (services/axiosInstance.js).
 *
 * The API used to do this itself for every consumer. Since sunsky-admin MWP-GN-015 it returns
 * text exactly as stored, so the Service API and integrations get the real data, and each
 * display client formats on arrival. Same allowlist the API used, so the site looks unchanged.
 * Keep it in step with sunsky-admin frontend/src/utils/displayCapitalize.js.
 *
 * Allowlist only: never enums, references, codes or URLs. Email and password fields are never touched.
 * Capitalising twice changes nothing, so this is safe whether or not the API still does it.
 */
export const CAPITALIZE_FIELDS = new Set([
  // Person names
  'firstName', 'first_name',
  'lastName', 'last_name',
  'middleName', 'middle_name',
  'contactFirstName', 'contact_first_name',
  'contactLastName', 'contact_last_name',
  // Company / organisation
  'companyName', 'company_name',
  'legalName', 'legal_name',
  'tradingName', 'trading_name',
  // Address (free-text parts only, never zip/houseNumber/boxNumber/country codes)
  'city',
  'street',
  'invoiceAddress', 'invoice_address',
  // Display names
  'customerName', 'customer_name',
  'supplierName', 'supplier_name',
  'hotelName', 'hotel_name',
  'ssrName', 'ssr_name',
  'documentName', 'document_name',
  'receipt_recipient_name',
  // Titles / headings
  'title',
  'modificationTitle', 'modification_title',
  // Notes / descriptions / other free text
  'notes',
  'internalNotes', 'internal_notes',
  'customerNotes', 'customer_notes',
  'customerRemarks', 'customer_remarks',
  'additionalNotes', 'additional_notes',
  'description',
  'ssrDescription', 'ssr_description',
  'specialAssistance', 'special_assistance',
  'mealPreference', 'meal_preference',
  'cancellationReason', 'cancellation_reason',
  'refundReason', 'refund_reason',
]);

const capitalizeFirst = (str) => (str.length === 0 ? str : str.charAt(0).toUpperCase() + str.slice(1));

const isPlainContainer = (node) => {
  if (Array.isArray(node)) return true;
  if (!node || typeof node !== 'object') return false;
  const proto = Object.getPrototypeOf(node);
  return proto === Object.prototype || proto === null;
};

/** Formats a parsed JSON body in place and returns it. Anything that is not plain JSON is left alone. */
export function capitalizeForDisplay(body) {
  const walk = (node) => {
    if (Array.isArray(node)) {
      node.forEach((v) => (isPlainContainer(v) ? walk(v) : undefined));
      return;
    }
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (isPlainContainer(value)) walk(value);
      else if (typeof value === 'string' && CAPITALIZE_FIELDS.has(key) && !/email|mail|password/i.test(key)) {
        node[key] = capitalizeFirst(value);
      }
    }
  };
  try {
    if (isPlainContainer(body)) walk(body);
  } catch {
    // Formatting must never break a response.
  }
  return body;
}
