import { CameraView } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useServices } from '@/services/app-services';
import { barcodeSchema } from '@/services/barcode';
import { Button, Field } from '@/ui/controls';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius } from '@/ui/theme';
import { CameraPermission } from './camera-permission';

export function BarcodeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { draft } = useServices();
  const [typed, setTyped] = useState('');
  /** The camera reports the same code many times a second. */
  const handled = useRef(false);

  const lookUp = (code: string) => {
    if (handled.current || !barcodeSchema.safeParse(code).success) return;
    handled.current = true;
    void draft.getState().barcode(code);
    router.dismissTo('/review');
  };

  return (
    <Screen>
      <CameraPermission>
        <View style={styles.camera}>
          {isFocused ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
              onBarcodeScanned={({ data }) => lookUp(data)}
            />
          ) : null}
        </View>
        <AppText color="textMuted">Hold the barcode in the frame.</AppText>
      </CameraPermission>
      <Card>
        <Field label="Or type the number" keyboardType="number-pad" value={typed} onChangeText={setTyped} maxLength={14} />
        <Button variant="secondary" label="Look up" disabled={!barcodeSchema.safeParse(typed).success} onPress={() => lookUp(typed)} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#000000' },
});
