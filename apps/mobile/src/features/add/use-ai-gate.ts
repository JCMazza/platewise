import { useRouter } from 'expo-router';
import { hasAiConsent } from '@/data/settings-repository';
import { useSettings } from '@/data/queries';

export const AI_ROUTES = ['/add', '/capture', '/describe', '/handle-share', '/review'] as const;
export type AiRoute = (typeof AI_ROUTES)[number];

/** Opens a screen that leads to AI, going through the consent screen first if needed. */
export function useAiGate() {
  const router = useRouter();
  const isAllowed = hasAiConsent(useSettings());
  return (route: AiRoute) => (isAllowed ? router.push(route) : router.push({ pathname: '/consent', params: { next: route } }));
}
