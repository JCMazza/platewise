import { CameraView } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useServices } from '@/services/app-services';
import type { CapturedMedia } from '@/services/media';
import { Chip, IconButton } from '@/ui/controls';
import { KeyboardSpace, Row } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { radius, space, TOUCH, useColors } from '@/ui/theme';
import { CameraPermission } from './camera-permission';
import { useImportMedia } from './use-import-media';

const MAX_VIDEO_SECONDS = 8;

export function CaptureScreen() {
  const router = useRouter();
  const colors = useColors();
  const isFocused = useIsFocused();
  const { draft } = useServices();
  const importMedia = useImportMedia();
  const camera = useRef<CameraView>(null);
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [isReady, setIsReady] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'taking' | 'recording'>('idle');
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const isOpen = useRef(false);

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const analyze = (media: CapturedMedia) => {
    void draft.getState().scan(media, note.trim() || undefined);
    router.dismissTo('/review');
  };

  const shoot = async () => {
    if (phase === 'recording') {
      camera.current?.stopRecording();
      return;
    }
    if (phase !== 'idle' || !isReady) return;
    setFailed(false);
    setSeconds(0);
    setPhase(mode === 'video' ? 'recording' : 'taking');
    try {
      const result =
        mode === 'video'
          ? await camera.current?.recordAsync({ maxDuration: MAX_VIDEO_SECONDS })
          : await camera.current?.takePictureAsync({ quality: 0.9 });
      // Leaving the screen ends a recording. That is a cancellation, not something to analyse.
      if (result && isOpen.current) analyze({ kind: mode === 'video' ? 'video' : 'photo', uri: result.uri });
    } catch {
      setFailed(true);
    } finally {
      setPhase('idle');
    }
  };

  const changeMode = (next: typeof mode) => {
    if (next === mode) return;
    // Only Android restarts the camera, and reports it ready again, when the mode changes.
    if (process.env.EXPO_OS === 'android') setIsReady(false);
    setMode(next);
  };

  const shutterLabel = phase === 'recording' ? 'Stop recording' : mode === 'video' ? 'Record video' : 'Take photo';
  const hint =
    phase === 'recording'
      ? 'Move slowly around the plate'
      : failed
        ? 'That did not work. Please try again.'
        : mode === 'video'
          ? `Move around the plate for up to ${MAX_VIDEO_SECONDS} seconds`
          : 'Fit the whole plate in, with a fork or your hand for scale';

  return (
    <KeyboardSpace>
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <View style={styles.camera}>
          <CameraPermission>
            {isFocused ? (
              <CameraView
                ref={camera}
                style={StyleSheet.absoluteFill}
                mode={mode}
                mute
                videoQuality="720p"
                onCameraReady={() => setIsReady(true)}
                onRecordingProgress={({ duration }) => setSeconds(duration)}
              />
            ) : null}
          </CameraPermission>
        </View>
        <SafeAreaView edges={['bottom']} style={styles.panel}>
            {phase === 'recording' ? <RecordingTime seconds={seconds} /> : null}
            <AppText variant="small" color="textMuted" style={styles.hint} accessibilityLiveRegion="polite">
              {hint}
            </AppText>
            <TextInput
              accessibilityLabel="Note, optional"
              placeholder="Anything we can’t see? e.g. fried in butter"
              placeholderTextColor={colors.textMuted}
              value={note}
              onChangeText={setNote}
              maxLength={500}
              style={[styles.note, { borderColor: colors.border, backgroundColor: colors.surface, color: colors.text }]}
            />
            <Row style={styles.controls}>
              <IconButton icon="image" label="Import a photo, screenshot or video" disabled={phase !== 'idle'} onPress={() => void importMedia(note.trim() || undefined)} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={shutterLabel}
                accessibilityState={{ disabled: !isReady, busy: phase === 'taking' }}
                disabled={!isReady || phase === 'taking'}
                onPress={() => void shoot()}
                style={[styles.shutter, { borderColor: colors.primary, opacity: isReady && phase !== 'taking' ? 1 : 0.4 }]}>
                <View style={[phase === 'recording' ? styles.shutterStop : styles.shutterCore, { backgroundColor: colors.primary }]} />
              </Pressable>
              <View style={styles.spacer} />
            </Row>
            <Row style={styles.modes}>
              <Chip role="radio" label="Photo" selected={mode === 'picture'} disabled={phase !== 'idle'} onPress={() => changeMode('picture')} />
              <Chip role="radio" label="Video" selected={mode === 'video'} disabled={phase !== 'idle'} onPress={() => changeMode('video')} />
            </Row>
        </SafeAreaView>
      </View>
    </KeyboardSpace>
  );
}

function RecordingTime({ seconds }: { seconds: number }) {
  const colors = useColors();
  const format = (value: number) => `0:${String(Math.floor(value)).padStart(2, '0')}`;
  return (
    <Row style={styles.modes}>
      <View style={[styles.recordingDot, { backgroundColor: colors.danger }]} />
      <AppText variant="label">
        Recording {format(seconds)} / {format(MAX_VIDEO_SECONDS)}
      </AppText>
    </Row>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  camera: { flex: 1, justifyContent: 'center', paddingHorizontal: space.lg },
  panel: { padding: space.lg, gap: space.md },
  recordingDot: { width: 12, height: 12, borderRadius: 6 },
  hint: { textAlign: 'center' },
  note: { minHeight: TOUCH, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, fontSize: 16 },
  controls: { justifyContent: 'space-between' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
  shutterCore: { width: 58, height: 58, borderRadius: 29 },
  shutterStop: { width: 28, height: 28, borderRadius: 6 },
  spacer: { width: TOUCH },
  modes: { justifyContent: 'center' },
});
