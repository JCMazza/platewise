import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';

export const AI_ROUTES = ['/add', '/capture', '/describe', '/handle-share', '/review'] as const;
export type AiRoute = (typeof AI_ROUTES)[number];

/**
 * What a screen still has to do when it is back from the consent screen with a yes: open the picker, which is no
 * screen of its own to go on to, or send the correction that was typed. It travels in the routes as `then`.
 */
export const AI_STEPS = ['import', 'correct'] as const;
export type AiStep = (typeof AI_STEPS)[number];

/**
 * Opens a screen that leads to AI, going through the consent screen first if needed. After a yes
 * there, the screen it goes on to is told what is left to do. With AI allowed already, that is up to the caller.
 */
export function useAiGate() {
  const router = useRouter();
  const isAllowed = hasAiConsent(useSettings());
  return (route: AiRoute, then?: AiStep) =>
    isAllowed ? router.navigate(route) : router.navigate({ pathname: '/consent', params: then ? { next: route, then } : { next: route } });
}

/** Goes on with what a screen had to ask for AI for, once it is back with a yes. Without a second tap: the first one asked for it. */
export function useAfterConsent(step: AiStep, goOn: () => void) {
  const router = useRouter();
  const { then } = useLocalSearchParams<{ then?: string }>();
  const isAllowed = hasAiConsent(useSettings());
  useEffect(() => {
    if (then !== step) return;
    // A frame later, so that the consent screen is on its way out before anything covers the app.
    const frame = requestAnimationFrame(() => {
      // Out of the route first: it is done this once, and not again when the screen is drawn or shown later.
      router.setParams({ then: undefined });
      if (isAllowed) goOn();
    });
    return () => cancelAnimationFrame(frame);
  }, [goOn, isAllowed, router, step, then]);
}
