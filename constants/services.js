// The three sections Services is grouped into on the page, and the value
// stored in services.service_type.
export const SERVICE_TYPES = [
  { key: 'live', label: 'Live Service' },
  { key: 'available', label: 'Available Service' },
  { key: 'unavailable', label: 'Unavailable Service' },
];

export function serviceTypeLabel(key) {
  return SERVICE_TYPES.find((t) => t.key === key)?.label ?? key;
}

// What a service's action button does, and the value stored in
// services.button_type. 'register' and 'join_group' both just open an
// external link (services.action_url) the mod supplies at upload time;
// only 'request' is tracked in-app (service_registrations).
export const SERVICE_BUTTON_TYPES = [
  { key: 'request', label: 'Request Service', urlLabel: null },
  { key: 'register', label: 'Register', urlLabel: 'Google Form link' },
  { key: 'join_group', label: 'Join Group', urlLabel: 'WhatsApp group invite link' },
];

export function serviceButtonTypeInfo(key) {
  return SERVICE_BUTTON_TYPES.find((t) => t.key === key) ?? SERVICE_BUTTON_TYPES[0];
}
