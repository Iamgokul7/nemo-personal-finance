import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

type NativeNotificationsModule = {
  scheduleReminder: (
    id: number,
    title: string,
    body: string,
    route: string,
    delayMs: number,
    repeatIntervalMs: number,
  ) => Promise<boolean>;
  notifyNow: (id: number, title: string, body: string, route: string) => Promise<boolean>;
  cancelReminder: (id: number) => Promise<boolean>;
  cancelAll: () => Promise<boolean>;
};

const nativeNotifications: NativeNotificationsModule | undefined =
  Platform.OS === 'android'
    ? (NativeModules.NemoNotifications as NativeNotificationsModule | undefined)
    : undefined;

export type ReminderPreferences = {
  budgetReminders: boolean;
  savingsReminders: boolean;
  spendingAlerts: boolean;
  monthlySummary: boolean;
};

export const defaultReminderPreferences: ReminderPreferences = {
  budgetReminders: false,
  savingsReminders: false,
  spendingAlerts: false,
  monthlySummary: false,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const IDS = {
  budget: 2101,
  savings: 2102,
  monthlySummary: 2103,
  spendingAlert: 2104,
  test: 2199,
} as const;

export const notificationsSupported = Boolean(nativeNotifications);

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
  if (apiLevel < 33) return true;
  try {
    const already = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (already) return true;
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS, {
      title: 'Financial reminders',
      message: 'Allow Nemo to send budget reminders, spending limit alerts, and monthly summaries.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

export async function syncScheduledReminders(prefs: ReminderPreferences): Promise<void> {
  if (!nativeNotifications) return;

  if (prefs.budgetReminders) {
    await nativeNotifications.scheduleReminder(
      IDS.budget,
      'Monthly budget check-in',
      'Open Nemo to review your category spending and remaining budget.',
      'budget',
      DAY_MS,
      7 * DAY_MS,
    );
  } else {
    await nativeNotifications.cancelReminder(IDS.budget);
  }

  if (prefs.savingsReminders) {
    await nativeNotifications.scheduleReminder(
      IDS.savings,
      'Savings goal reminder',
      'Check how close you are to your primary savings goal this month.',
      'goals',
      2 * DAY_MS,
      7 * DAY_MS,
    );
  } else {
    await nativeNotifications.cancelReminder(IDS.savings);
  }

  if (prefs.monthlySummary) {
    await nativeNotifications.scheduleReminder(
      IDS.monthlySummary,
      'Your monthly summary is ready',
      'Review your income, expenses, and savings progress with Nemo.',
      'home',
      3 * DAY_MS,
      30 * DAY_MS,
    );
  } else {
    await nativeNotifications.cancelReminder(IDS.monthlySummary);
  }
}

export async function sendSpendingLimitAlert(category: string, excessFormatted: string): Promise<boolean> {
  if (!nativeNotifications) return false;
  return nativeNotifications.notifyNow(
    IDS.spendingAlert,
    `${category} budget exceeded`,
    `You're ${excessFormatted} over your planned ${category} budget. Tap to review.`,
    'budget',
  );
}

export async function scheduleTestReminder(delaySeconds = 5): Promise<boolean> {
  if (!nativeNotifications) return false;
  const granted = await ensureNotificationPermission();
  if (!granted) return false;
  return nativeNotifications.scheduleReminder(
    IDS.test,
    'Nemo reminder working',
    'Tap this notification anytime to jump straight back to your financial dashboard.',
    'home',
    delaySeconds * 1000,
    0,
  );
}

export async function cancelAllReminders(): Promise<void> {
  await nativeNotifications?.cancelAll();
}
