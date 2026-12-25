import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';

/** Whether a number is still being typed, so that half of one is not called wrong. Its field sets this on every change, and back when it is left. */
export function useIsTyping() {
  // Not at first: what a field opens with was typed earlier.
  const [isTyping, setIsTyping] = useState(false);
  // Putting the keyboard away ends the typing too. On Android the cursor stays in the field then, so the field does not say that it was left.
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidHide', () => setIsTyping(false));
    return () => subscription.remove();
  }, []);
  return [isTyping, setIsTyping] as const;
}
