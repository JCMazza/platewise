import { useCameraPermissions } from 'expo-camera';
import { useEffect, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';
import { Button } from '@/ui/controls';
import { Card } from '@/ui/layout';
import { AppText } from '@/ui/text';

/** Shows its children once the camera may be used, and until then a card that explains and asks. */
export function CameraPermission({ children }: { children: ReactNode }) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();

  // Access may have been granted in the system settings meanwhile.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);

  if (!permission) return null;
  if (permission.granted) return children;
  return (
    <Card>
      <AppText variant="heading">Camera access is off</AppText>
      <AppText color="textMuted">The camera is used only while this screen is open, to photograph food or scan a barcode.</AppText>
      {permission.canAskAgain ? (
        <Button label="Allow camera" onPress={() => void requestPermission()} />
      ) : (
        <Button label="Open settings" onPress={() => void Linking.openSettings()} />
      )}
    </Card>
  );
}
