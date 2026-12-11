const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomCode(length = 6) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export function cleanCode(text) {
  return String(text).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export async function hashPassword(groupId, password) {
  const data = new TextEncoder().encode(`${groupId}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Center-crop and shrink a picked image to a small JPEG data URL for the profile.
export function resizeImage(file, size = 192) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      canvas
        .getContext('2d')
        .drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    img.src = url;
  });
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function friendlyError(err) {
  const code = err?.code || '';
  const map = {
    'auth/invalid-phone-number': 'That phone number doesn’t look right. Include your country code.',
    'auth/missing-phone-number': 'Enter your phone number.',
    'auth/invalid-verification-code': 'That code isn’t right. Check the text and try again.',
    'auth/code-expired': 'That code expired. Send a new one.',
    'auth/too-many-requests': 'Too many attempts. Wait a bit and try again.',
    'auth/credential-already-in-use': 'That number is already used by another account.',
    'auth/account-exists-with-different-credential': 'That number is already used by another account.',
    'auth/requires-recent-login': 'Please sign out and back in, then try again.',
    'auth/captcha-check-failed': 'The “I’m not a robot” check failed. Tick it again and resend.',
    'auth/invalid-app-credential':
      'Firebase rejected the “I’m not a robot” check for this site. On localhost, use test mode (see README). Otherwise tick it again and resend.',
    'auth/unauthorized-domain': 'This address isn’t allowed to sign in. Add it under Firebase Authentication → Settings → Authorized domains.',
    'auth/operation-not-allowed':
      'Firebase won’t send to this number. Either phone sign-in is off (Authentication → Sign-in method → Phone → Enable), or the SMS region policy doesn’t allow this country (Authentication → Settings → SMS region policy). Test numbers need both too.',
    'auth/billing-not-enabled': 'SMS sign-in needs billing enabled on the Firebase project (Blaze plan).',
    'auth/quota-exceeded': 'Too many texts were sent today. Try again later.',
    'permission-denied': 'You don’t have permission to do that.',
    unavailable: 'You seem to be offline. Try again when you’re connected.',
  };
  return map[code] || err?.message || 'Something went wrong.';
}
