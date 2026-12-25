import { CameraView } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useServices } from '@/services/app-services';
import { barcodeSchema } from '@/services/barcode';
import { Button, Field } from '@/ui/controls';
import { Card, Screen, Section } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { cameraColors, MAX_CONTENT_WIDTH, radius, space } from '@/ui/theme';
import { CameraPermission } from './camera-permission';

/** The scan frame in points: its size, and the length and thickness of its corner brackets. */
const FRAME = { width: 240, height: 150, arm: 32, line: 3 } as const;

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
    void draft.getState().barcode(barcodeSchema.parse(code));
    router.dismissTo('/review');
  };

  return (
    <Screen>
      <CameraPermission>
        <View style={styles.scanner}>
          <View style={styles.window}>
            {isFocused ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'] }}
                onBarcodeScanned={({ data }) => lookUp(data)}
              />
            ) : null}
            <ScanFrame />
          </View>
          <AppText color="textMuted" style={styles.centered}>
            Hold the barcode in the frame.
          </AppText>
        </View>
      </CameraPermission>
      <Section title="No camera?">
        <Card>
          <Field
            label="Or type the number"
            leading="barcode"
            keyboardType="number-pad"
            value={typed}
            onChangeText={setTyped}
            maxLength={14}
            below={<Button variant="secondary" label="Look up" disabled={!barcodeSchema.safeParse(typed).success} onPress={() => lookUp(typed)} />}
          />
        </Card>
      </Section>
      <AppText variant="small" color="textMuted" balanced style={styles.centered}>
        The number is looked up at Open Food Facts.
      </AppText>
    </Screen>
  );
}

/**
 * Four corners that show where to hold the code. The picture around them is dimmed: white corners alone would be lost on a white
 * package. A sibling of the camera, which takes no children.
 */
function ScanFrame() {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.overlay}>
      <View style={styles.frame}>
        <View style={[styles.bracket, styles.topLeft]} />
        <View style={[styles.bracket, styles.topRight]} />
        <View style={[styles.bracket, styles.bottomLeft]} />
        <View style={[styles.bracket, styles.bottomRight]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scanner: { gap: space.md },
  window: { height: 280, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: cameraColors.background },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // A shadow is only drawn outside its view, so the frame stays clear. This one reaches the edge of the widest window there is, and
  // the window cuts off what is too much. In numbers, because React Native leaves out a shadow in words that has no units.
  frame: {
    width: FRAME.width,
    height: FRAME.height,
    borderRadius: radius.sm,
    boxShadow: [{ offsetX: 0, offsetY: 0, spreadDistance: (MAX_CONTENT_WIDTH - FRAME.width) / 2, color: cameraColors.scrim }],
  },
  bracket: { position: 'absolute', width: FRAME.arm, height: FRAME.arm, borderColor: cameraColors.text },
  topLeft: { top: 0, left: 0, borderTopWidth: FRAME.line, borderLeftWidth: FRAME.line, borderTopLeftRadius: radius.sm },
  topRight: { top: 0, right: 0, borderTopWidth: FRAME.line, borderRightWidth: FRAME.line, borderTopRightRadius: radius.sm },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: FRAME.line, borderLeftWidth: FRAME.line, borderBottomLeftRadius: radius.sm },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: FRAME.line, borderRightWidth: FRAME.line, borderBottomRightRadius: radius.sm },
  centered: { textAlign: 'center' },
});
