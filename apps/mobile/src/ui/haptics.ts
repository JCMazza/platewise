import * as Haptics from 'expo-haptics';

/** A phone without a vibration motor, or one in power saving, must never break a tap. */
async function run(effect: () => Promise<void> | void) {
  try {
    await effect();
  } catch {
    // Feedback is a nicety.
  }
}

export const haptic = {
  /** A button was pressed. */
  tap: () => void run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** One of several options was picked. */
  select: () => void run(() => Haptics.selectionAsync()),
  /** Something was saved. */
  success: () => void run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
