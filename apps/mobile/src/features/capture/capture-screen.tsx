import { CameraView, type CameraMode } from 'expo-camera';
import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useServices } from '@/services/app-services';
import type { CapturedMedia } from '@/services/media';
import { IconButton } from '@/ui/controls';
import { formatCount } from '@/ui/format';
import { haptic } from '@/ui/haptics';
import { KeyboardSpace } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { cameraColors, CONTROL, fonts, radius, space, TOUCH } from '@/ui/theme';
import { CameraPermission } from './camera-permission';
import { useImportMedia } from './use-import-media';

const MAX_VIDEO_SECONDS = 8;
/** The shutter in points: the ring, the core inside it, and the square the core turns into while recording. */
const SHUTTER = { size: 80, ring: 4, core: 64, stop: 32, stopRadius: 8 } as const;
const MODES: readonly { value: CameraMode; label: string }[] = [
  { value: 'picture', label: 'Photo' },
  { value: 'video', label: 'Video' },
];

type Phase = 'idle' | 'taking' | 'recording';

/** Dark in the light theme too, like every camera: its colours come from `cameraColors`, not from the theme. */
export function CaptureScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { draft } = useServices();
  const { importMedia, isImporting } = useImportMedia();
  const camera = useRef<CameraView>(null);
  const [mode, setMode] = useState<CameraMode>('picture');
  const [isReady, setIsReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const isOpen = useRef(false);
  // A recording and an import are sent by the press that started them, which only knows the note as it was then. What is typed
  // meanwhile is read from here.
  const latestNote = useRef('');

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const changeNote = (text: string) => {
    latestNote.current = text;
    setNote(text);
  };

  const getNote = () => latestNote.current.trim() || undefined;
  const analyze = (media: CapturedMedia) => {
    void draft.getState().scan(media, getNote());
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
  const showsFailure = failed && phase !== 'recording';
  const hint =
    phase === 'recording'
      ? 'Move slowly around the plate'
      : failed
        ? 'That did not work. Please try again.'
        : mode === 'video'
          ? `Move around the plate for up to ${formatCount(MAX_VIDEO_SECONDS, 'second')}`
          : 'Fit the whole plate in, with a fork or your hand for scale';

  // Android reads the hint by itself when it changes: it is a live region. An iPhone has to be told
  // that a recording has begun and that the camera has failed, which it hears in no other way.
  useEffect(() => {
    if (process.env.EXPO_OS === 'ios' && (failed || phase === 'recording')) AccessibilityInfo.announceForAccessibility(hint);
  }, [failed, phase, hint]);

  return (
    <KeyboardSpace>
      <StatusBar style="light" />
      <View style={styles.screen}>
        <View style={styles.stage}>
          <CameraPermission standalone>
            <View style={styles.preview}>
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
              {/* Not a live region: a screen reader would read the time out every second. The hint below says when recording starts and ends. */}
              <View pointerEvents="none" style={styles.recording}>
                {phase === 'recording' ? <RecordingTime seconds={seconds} /> : null}
              </View>
            </View>
          </CameraPermission>
        </View>
        <SafeAreaView edges={['bottom']} style={styles.panel}>
          {/* On a narrow phone the longest hint needs two lines. The break strategies keep a single word from ending up alone on the second. */}
          <AppText
            variant="small"
            textBreakStrategy="balanced"
            lineBreakStrategyIOS="push-out"
            style={[styles.hint, showsFailure && styles.hintFailed]}
            accessibilityLiveRegion="polite">
            {hint}
          </AppText>
          <NoteField value={note} onChangeText={changeNote} />
          <View style={styles.controls}>
            <IconButton
              icon="image"
              label="Import a photo, screenshot or video"
              tint={cameraColors.text}
              background={cameraColors.control}
              disabled={phase !== 'idle'}
              busy={isImporting}
              onPress={() => void importMedia(getNote)}
            />
            <Shutter label={shutterLabel} mode={mode} phase={phase} isReady={isReady} onPress={() => void shoot()} />
            <View style={styles.spacer} />
          </View>
          <ModeSwitch value={mode} disabled={phase !== 'idle'} onChange={changeMode} />
        </SafeAreaView>
      </View>
    </KeyboardSpace>
  );
}

/** On top of the preview, where the eyes are while filming. */
function RecordingTime({ seconds }: { seconds: number }) {
  const format = (value: number) => `0:${String(Math.floor(value)).padStart(2, '0')}`;
  return (
    <View style={styles.pill}>
      <View style={styles.recordingDot} />
      <AppText variant="value" style={styles.pillLabel}>
        Recording {format(seconds)} / {format(MAX_VIDEO_SECONDS)}
      </AppText>
    </View>
  );
}

/** The kit's text field in camera colours. Its label is spoken and not shown: the placeholder says what to type. */
function NoteField({ value, onChangeText }: { value: string; onChangeText: (text: string) => void }) {
  const [isFocused, setIsFocused] = useState(false);
  return (
    <TextInput
      accessibilityLabel="Note, optional"
      placeholder="Anything hidden, like oil?"
      placeholderTextColor={cameraColors.textMuted}
      keyboardAppearance="dark"
      enterKeyHint="done"
      // iOS dims the highlight by itself. Android paints it as given, which would hide white text behind white.
      selectionColor={process.env.EXPO_OS === 'ios' ? cameraColors.text : cameraColors.control}
      cursorColor={cameraColors.text}
      selectionHandleColor={cameraColors.text}
      value={value}
      onChangeText={onChangeText}
      maxLength={500}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      style={[styles.note, isFocused && styles.noteFocused]}
    />
  );
}

/** A ring around a core that says what a press does: white takes a photo, red records, a square stops. */
function Shutter({ label, mode, phase, isReady, onPress }: { label: string; mode: CameraMode; phase: Phase; isReady: boolean; onPress: () => void }) {
  const isOff = !isReady || phase === 'taking';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !isReady, busy: phase === 'taking' }}
      disabled={isOff}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={[styles.shutter, isOff && styles.off]}>
      {({ pressed }) => (
        <View
          style={[
            phase === 'recording' ? styles.shutterStop : styles.shutterCore,
            { backgroundColor: mode === 'video' ? cameraColors.record : cameraColors.text },
            pressed && styles.shutterPressed,
          ]}
        />
      )}
    </Pressable>
  );
}

/** The kit's `Segmented` in camera colours, and only as wide as its two words. */
function ModeSwitch({ value, disabled, onChange }: { value: CameraMode; disabled: boolean; onChange: (mode: CameraMode) => void }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Camera mode" style={styles.modes}>
      {MODES.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            hitSlop={{ top: space.xs, bottom: space.xs }}
            onPress={() => {
              if (selected) return;
              haptic.select();
              onChange(option.value);
            }}
            style={({ pressed }) => [styles.mode, selected && styles.modeSelected, disabled ? styles.off : pressed && styles.modePressed]}>
            <AppText variant="label" style={selected ? styles.modeLabelSelected : styles.modeLabel}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: cameraColors.background },
  stage: { flex: 1 },
  preview: { flex: 1, borderRadius: radius.lg, overflow: 'hidden' },
  recording: { position: 'absolute', top: space.md, left: space.md, right: space.md, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.full,
    paddingStart: space.md,
    paddingEnd: space.lg,
    paddingVertical: space.sm,
    backgroundColor: cameraColors.field,
  },
  recordingDot: { width: 10, height: 10, borderRadius: radius.full, backgroundColor: cameraColors.record },
  pillLabel: { flexShrink: 1, color: cameraColors.text },
  panel: { paddingHorizontal: space.screen, paddingVertical: space.md, gap: space.lg },
  hint: { textAlign: 'center', color: cameraColors.textMuted },
  hintFailed: { color: cameraColors.text },
  note: {
    minHeight: CONTROL,
    borderWidth: 1,
    borderColor: cameraColors.outline,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    backgroundColor: cameraColors.field,
    color: cameraColors.text,
    fontFamily: fonts.regular,
    // One size below the kit's fields, so that the placeholder fits a narrow phone in one line.
    fontSize: 15,
  },
  noteFocused: { borderColor: cameraColors.textMuted },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shutter: {
    width: SHUTTER.size,
    height: SHUTTER.size,
    borderRadius: radius.full,
    borderWidth: SHUTTER.ring,
    borderColor: cameraColors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterCore: { width: SHUTTER.core, height: SHUTTER.core, borderRadius: radius.full },
  shutterStop: { width: SHUTTER.stop, height: SHUTTER.stop, borderRadius: SHUTTER.stopRadius },
  shutterPressed: { transform: [{ scale: 0.92 }] },
  /** As wide as the gallery button, so the shutter sits in the middle. */
  spacer: { width: TOUCH },
  modes: { alignSelf: 'center', flexDirection: 'row', gap: space.xs, borderRadius: radius.full, padding: space.xs, backgroundColor: cameraColors.control },
  /** With the slop above and below, a full touch target inside the padding of the track. */
  mode: {
    minWidth: 2 * TOUCH,
    minHeight: TOUCH - 2 * space.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.full,
    paddingHorizontal: space.lg,
  },
  modeSelected: { backgroundColor: cameraColors.text },
  modePressed: { opacity: 0.7 },
  modeLabel: { color: cameraColors.textMuted },
  modeLabelSelected: { color: cameraColors.background },
  /** The kit dims a control that cannot be used right now by this much. */
  off: { opacity: 0.45 },
});
