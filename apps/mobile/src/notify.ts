import * as Notifications from 'expo-notifications';
import type { Channel, Reminder } from './reminders';

// Android lists these in the app's notification settings, where each can be silenced.
const channels: Record<Channel, string> = { tasks: 'Tasks at a set time', today: 'Morning list', habits: 'Evening habits', reset: 'Sunday reset' };
Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

export async function allowReminders(): Promise<boolean> {
  // Android 13 and later only ask for permission once a channel exists.
  for (const [id, name] of Object.entries(channels)) await Notifications.setNotificationChannelAsync(id, { name, importance: Notifications.AndroidImportance.HIGH });
  return (await Notifications.requestPermissionsAsync()).granted;
}

let queue: Promise<unknown> = Promise.resolve();
let scheduled: string | undefined;
/** Replaces everything scheduled before. Runs one at a time, so two quick changes cannot leave duplicates. */
export function scheduleReminders(reminders: Reminder[]): Promise<void> {
  const next = queue.then(async () => {
    const key = JSON.stringify(reminders);
    if (key === scheduled) return;
    scheduled = undefined;
    await Notifications.cancelAllScheduledNotificationsAsync();
    for (const { channel, at, title, body } of reminders) {
      await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: channel } });
    }
    scheduled = key;
  });
  queue = next.catch(() => {});
  return next;
}
