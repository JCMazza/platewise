import { useCameraPermissions } from 'expo-camera';
import { useEffect, type ReactNode } from 'react';
import { AppState, Linking, ScrollView, StyleSheet } from 'react-native';
import { Button } from '@/ui/controls';
import { EmptyState } from '@/ui/layout';
import { space } from '@/ui/theme';

interface CameraPermissionProps {
  children: ReactNode;
  /** Set where no `Screen` is around the camera. The card then keeps a margin, sits in the middle and scrolls when the space is too small for it. */
  standalone?: boolean;
}

/** Shows its children once the camera may be used, and until then a card that explains and asks. */
export function CameraPermission({ children, standalone = false }: CameraPermissionProps) {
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

  const card = (
    <EmptyState icon="camera" title="Camera access is off" text="The camera is used only while this screen is open, to photograph food or scan a barcode.">
      {permission.canAskAgain ? (
        // Not “Allow”: that is the answer to the question of the phone, which comes next.
        <Button label="Continue" onPress={() => void requestPermission()} />
      ) : (
        <Button label="Open settings" onPress={() => void Linking.openSettings()} />
      )}
    </EmptyState>
  );
  if (!standalone) return card;
  return (
    <ScrollView alwaysBounceVertical={false} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.standalone}>
      {card}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  standalone: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.screen, paddingVertical: space.md },
});
