export const LEGACY_STORE_KEYS: string[] = [
  "subscriptionLink",
  "subscription_link",
  "monthlySubscription",
  "monthly_subscription",
  "monthly_subscription_link",
  "vip_subscription",
  "vipSubscription",
  "store_subscription",
  "store_subscription_v1",
  "programming_books_subscription_v1",
  "products",
  "books",
  "staticBooks",
  "store_books",
  "store_books_v1",
  "programming_books_list_v1",
  "siteSettings",
  "site_settings",
  "store_settings",
  "store_settings_v1",
  "limited_offers",
  "special_offers",
  "header_bell_notifications",
  "external_bell_read",
  "bell_notifications",
];

export function cleanupLegacyStoreKeys(keysToRemove: string[] = LEGACY_STORE_KEYS) {
  try {
    keysToRemove.forEach((key) => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
  } catch (_) {}
}
