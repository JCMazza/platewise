import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './controls';
import { AppText } from './text';
import { fonts, radius, space, useColors, useShadows } from './theme';

export interface DialogAction {
  label: string;
  /**
   * `alternative` is another way to go on, next to the one that is offered first. `destructive`
   * removes something for good. `cancel` changes nothing: it is also what the back button and a
   * tap beside the dialog choose, and it is always shown last.
   */
  role?: 'default' | 'alternative' | 'destructive' | 'cancel';
  onPress?: () => void;
}

export interface DialogRequest {
  title: string;
  message?: string;
  /** Without actions the dialog is a message with one button to close it. */
  actions?: readonly DialogAction[];
}

type ShowDialog = (request: DialogRequest) => void;

const DialogContext = createContext<ShowDialog | undefined>(undefined);

const CLOSE: readonly DialogAction[] = [{ label: 'OK', role: 'cancel' }];
const VARIANTS = { default: 'primary', alternative: 'secondary', destructive: 'destructive', cancel: 'plain' } as const;
/** Room for three answers in the largest text, with the first line of the words still showing above them. */
const ROOM_FOR_ANSWERS = 340;
/** How long an iPhone takes to fade a window away, with some room. */
const FADING_MS = 500;

/** Asks a question, or says that something went wrong, in the app's own look. */
export function useDialog(): ShowDialog {
  const show = use(DialogContext);
  if (!show) throw new Error('useDialog needs a DialogProvider above it');
  return show;
}

/**
 * Shows one dialog at a time above everything below it. It belongs around the navigator. The
 * dialog opens from the root window, so a screen presented as a native modal would cover it; the
 * app has none.
 *
 * An iPhone drops a window that is opened while another one is still fading away, and the app would
 * wait behind it for good. A dialog that follows this closely, because something failed at once, is
 * held back until the last one is gone.
 */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<DialogRequest>();
  const closedAt = useRef<number>(undefined);
  useEffect(() => {
    if (!request) return;
    return () => {
      closedAt.current = Date.now();
    };
  }, [request]);
  const show = (next: DialogRequest) => {
    const since = closedAt.current === undefined ? FADING_MS : Date.now() - closedAt.current;
    if (process.env.EXPO_OS === 'ios' && since >= 0 && since < FADING_MS) setTimeout(() => setRequest(next), FADING_MS - since);
    else setRequest(next);
  };
  return (
    <DialogContext value={show}>
      {children}
      {request ? <Dialog request={request} onClose={() => setRequest(undefined)} /> : null}
    </DialogContext>
  );
}

function Dialog({ request, onClose }: { request: DialogRequest; onClose: () => void }) {
  const colors = useColors();
  const shadows = useShadows();
  const insets = useSafeAreaInsets();
  const { height } = useSafeAreaFrame();
  // The card ends where the safe area does, less the space it also keeps to the sides. The deeper of the two edges counts
  // above and below, because the card stands in the middle of the screen.
  const room = height - 2 * (Math.max(insets.top, insets.bottom) + space.xl);
  // Very large text can need more than that. Then the words scroll and the answers stay in place under them: the last one
  // changes nothing, and nobody would look for an answer that is out of sight. A low window, such as half of a small
  // screen, can be too low for the answers alone. There they scroll along, so that each of them can still be reached.
  const answersStay = room >= ROOM_FOR_ANSWERS;
  const given = request.actions?.length ? request.actions : CLOSE;
  const cancel = given.find((action) => action.role === 'cancel');
  const actions = [...given.filter((action) => action !== cancel), ...(cancel ? [cancel] : [])];
  const choose = (action: DialogAction | undefined) => {
    onClose();
    action?.onPress?.();
  };
  const answers = (
    <View style={styles.actions}>
      {actions.map((action) => (
        <Button key={action.label} label={action.label} variant={VARIANTS[action.role ?? 'default']} onPress={() => choose(action)} />
      ))}
    </View>
  );

  return (
    <Modal transparent visible statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={() => choose(cancel)}>
      {/* Android opens the window of a dialog too low, without the bars of the phone, and gives it its height a moment later. The
          app's own window is as high as it is going to be. Measured by that one, the dialog opens where it stays. */}
      <View style={[styles.layer, { minHeight: height }]}>
        {/* A tap beside the dialog closes it. Screen readers have the last button for that. */}
        <Pressable
          testID="dialog-backdrop"
          accessibilityElementsHidden
          importantForAccessibility="no"
          onPress={() => choose(cancel)}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            cancel && styles.endsQuietly,
            { maxHeight: room, backgroundColor: colors.surface, borderColor: colors.border },
            shadows.floating,
          ]}>
          <ScrollView alwaysBounceVertical={false} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={styles.scrolled}>
            <View style={styles.words}>
              <AppText variant="title" balanced style={styles.title}>
                {request.title}
              </AppText>
              {request.message ? <AppText color="textMuted">{request.message}</AppText> : null}
            </View>
            {answersStay ? null : answers}
          </ScrollView>
          {answersStay ? answers : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  card: { width: '100%', maxWidth: 380, borderRadius: radius.lg + 4, borderWidth: StyleSheet.hairlineWidth, padding: space.xl, gap: space.xl },
  // Less room below a last button that is words without a fill: it brings its own space.
  endsQuietly: { paddingBottom: space.md },
  // As wide as the card, so the scroll bar runs along its edge and not over the words.
  scroll: { marginHorizontal: -space.xl },
  scrolled: { paddingHorizontal: space.xl, gap: space.xl },
  words: { gap: space.sm },
  // Between `title` and `heading`: a question has to fit a narrow card.
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 31, letterSpacing: -0.2 },
  actions: { gap: space.sm },
});
