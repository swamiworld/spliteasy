// Public, non-secret settings for the hosted app. Everything here ends up in the
// browser bundle and in privacy.html / terms.html, so never put secrets here.
export const APP = {
  name: 'SplitEzy',

  /** Person or business that runs the app, shown in the privacy policy and terms. */
  operator: 'Swami Ramalingam',
  /** Contact and grievance email shown on the legal pages and the Account page. */
  supportEmail: 'ramalingam.swaminathan@gmail.com',
  /** Where Firestore stores data, e.g. 'India (Mumbai, asia-south1)'. Check Firestore > Databases in the console. */
  dataRegion: 'India (Mumbai, asia-south1)',
  /** Date the privacy policy and terms were last changed (YYYY-MM-DD). */
  legalUpdated: '2026-12-11',

  /**
   * Where the app now lives: 'https://splitezy.in' once that domain shows Connected in Firebase Hosting. When set, visits to the old
   * GitHub Pages address are redirected here. Leave empty until the new site is live.
   */
  canonicalOrigin: 'https://splitezy.in',

  /** UPI donations. The Support page is hidden until upiId is set. */
  donate: { upiId: 'swami.ramalingam@ptsbi', payeeName: 'Swami Ramalingam' },

  /** Fraud Defense (reCAPTCHA Enterprise) site key for Firebase App Check. Empty = App Check off. */
  appCheckSiteKey: '6LdgF0YuAAAAABk-e1vafZ53K1vrs7qzvIJrLcqX',

  /** Firebase notifications (web push): the public "Web Push certificate" key pair from Cloud Messaging settings. */
  vapidKey: 'BHMJAzHmMzzIjqC863D1MJH4KSYIBBRgD2EknjuU0hX_x2bg-HM7Akv_HLjkJG3RRJOse1BwV75ORZwHxqfh5LQ',
};

/**
 * Firebase user IDs of the app operator(s), who see the Usage and Feedback page.
 * Must match isAppAdmin() in firestore.rules (a test checks this).
 */
export const ADMIN_UIDS = ['QbcwDOa6LrPHasxTV9jYFKuBeY63'];

/** Hard limits, mirrored in firestore.rules. */
export const LIMITS = {
  groupName: 60,
  memberName: 40,
  description: 100,
  maxMembers: 50,
  maxAmount: 1_00_00_000_00, // ₹1 crore, in paise
};
