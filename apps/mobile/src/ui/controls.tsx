import { plainDigits } from '@platewise/core';
import { createContext, use, useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  I18nManager,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
  type TextInputProps,
  type ViewInstance,
} from 'react-native';
import { amountProblem, parseAmount, readingsOf } from './format';
import { haptic } from './haptics';
import { Icon, type IconName } from './icon';
import { TypingContext } from './page-scroll';
import { AppText } from './text';
import { CONTROL, fonts, radius, space, TOUCH, useColors } from './theme';

/** Every control answers a touch the same way. Tiles and cards that can be pressed use it too. */
export const pressedStyle = (pressed: boolean, disabled = false) => ({
  opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
  transform: [{ scale: pressed && !disabled ? 0.985 : 1 }],
});

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  /**
   * One `primary` per screen: the step that moves the user on. `danger` takes something away: at
   * once where it is quickly put back (one food of a meal, the daily target), and after a question
   * where it is not (a whole meal). `destructive` is the answer in that question that removes it.
   */
  variant?: 'primary' | 'secondary' | 'plain' | 'danger' | 'destructive';
  /** `small` is for an action inside a card or a row. */
  size?: 'large' | 'small';
  disabled?: boolean;
  busy?: boolean;
}

export function Button({ label, onPress, icon, variant = 'primary', size = 'large', disabled = false, busy = false }: ButtonProps) {
  const colors = useColors();
  const inactive = disabled || busy;
  // What a button says is what the user is working towards, so one that is switched off is quiet but not faded: it can
  // still be read. A busy one does not look switched off. It keeps its colours and shows a spinner.
  const isOff = disabled && !busy;
  const fill = {
    primary: colors.primary,
    secondary: colors.primarySoft,
    plain: 'transparent',
    danger: 'transparent',
    destructive: colors.danger,
  }[variant];
  const background = isOff && fill !== 'transparent' ? colors.sunken : fill;
  const foreground = isOff
    ? 'textMuted'
    : ({ primary: 'onPrimary', secondary: 'primary', plain: 'primary', danger: 'danger', destructive: 'onPrimary' } as const)[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      hitSlop={size === 'small' ? 4 : 0}
      onPress={() => {
        if (variant === 'primary') haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.button, size === 'small' && styles.buttonSmall, { backgroundColor: background }, pressedStyle(pressed && !inactive)]}>
      {busy ? <ActivityIndicator color={colors[foreground]} /> : icon ? <Icon name={icon} color={foreground} size={20} /> : null}
      <AppText variant="label" color={foreground} style={[styles.buttonLabel, size === 'large' && styles.buttonLabelLarge]}>
        {label}
      </AppText>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a spinner instead of the icon, and does not look switched off. */
  busy?: boolean;
  /** `tonal` sits on a filled circle, for a button that stands alone. */
  variant?: 'plain' | 'tonal';
  /** Raw colours, for the camera screens only. */
  tint?: string;
  background?: string;
  accessibilityHint?: string;
}

export function IconButton({ icon, label, onPress, disabled = false, busy = false, variant = 'plain', tint, background, accessibilityHint }: IconButtonProps) {
  const colors = useColors();
  const inactive = disabled || busy;
  const fill = background ?? (variant === 'tonal' ? colors.sunken : 'transparent');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        { backgroundColor: pressed && variant === 'plain' && !background ? colors.sunken : fill },
        pressedStyle(pressed && !inactive, disabled && !busy),
      ]}>
      {busy ? <ActivityIndicator color={tint ?? colors.text} /> : <Icon name={icon} tint={tint} />}
    </Pressable>
  );
}

interface ChipProps {
  label: string;
  /** Spoken instead of the label when that is a symbol. */
  accessibilityLabel?: string;
  onPress: () => void;
  /** The choice that holds, or the action whose result is there already. */
  selected?: boolean;
  /** Exclusive choices are announced as radio buttons, single actions as buttons. */
  role?: 'button' | 'radio';
  disabled?: boolean;
  accessibilityHint?: string;
}

export function Chip({ label, accessibilityLabel = label, onPress, selected = false, role = 'button', disabled = false, accessibilityHint }: ChipProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={role === 'radio' ? { checked: selected, disabled } : { selected, disabled }}
      disabled={disabled}
      hitSlop={2}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: selected ? colors.primary : colors.surface, borderColor: selected ? colors.primary : colors.border },
        pressedStyle(pressed, disabled),
      ]}>
      <AppText variant="label" color={selected ? 'onPrimary' : 'text'}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * Chips side by side, wrapping onto more lines. The label names the group for assistive
 * technology; screen readers do not read it by themselves, so say it on screen as well.
 */
export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    // A view that only lays out its children is dropped on the phone, and its label with it.
    <View accessibilityLabel={label} collapsable={label === undefined} style={styles.chipRow}>
      {children}
    </View>
  );
}

interface OptionsProps<Value extends string> {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value | undefined;
  onChange: (value: Value) => void;
}

/** One of several options, with the question written above. Wraps onto more lines when there are many. */
export function Choice<Value extends string>({ label, options, value, onChange }: OptionsProps<Value>) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} collapsable={false} style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <ChipRow>
        {options.map((option) => (
          <Chip key={option.value} role="radio" label={option.label} selected={option.value === value} onPress={() => onChange(option.value)} />
        ))}
      </ChipRow>
    </View>
  );
}

/** Two or three short options that switch what the screen shows. The label is spoken, not shown. */
export function Segmented<Value extends string>({ label, options, value, onChange, disabled = false }: OptionsProps<Value> & { disabled?: boolean }) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segmented, { backgroundColor: colors.sunken }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => {
              if (selected) return;
              haptic.select();
              onChange(option.value);
            }}
            style={({ pressed }) => [
              styles.segment,
              // The fill is close to the track in both modes, and darker than it in dark mode, so an edge marks the chosen option.
              selected && { backgroundColor: colors.surface, borderColor: colors.outline },
              { opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
            ]}>
            <AppText variant="label" color={selected ? 'text' : 'textMuted'} style={styles.segmentLabel}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Counts the fields of a screen that show a problem. For a screen that cannot tell by itself what somebody has typed so far:
 * it holds its button back as long as there is one.
 */
export const FieldProblems = createContext<Dispatch<SetStateAction<number>> | undefined>(undefined);

interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  /** Shown instead of the hint, in the colour for problems. */
  error?: string;
  /** For a search box, where the placeholder already says what to type, or when the label stands above a whole row. It is still spoken. */
  labelHidden?: boolean;
  leading?: IconName;
  /** Shows a button that empties the field while it holds text. */
  onClear?: () => void;
  /** A button at the end of the field that does something with the words in it, such as sending them. */
  action?: FieldActionProps;
  /** What else belongs to the field, such as a button that uses the number in it. The keyboard does not cover it while somebody types. */
  below?: ReactNode;
  /**
   * For words that may need more than one line. The field starts as low as any other and grows with them. The key for a new line
   * ends the input, as in a chat.
   */
  grows?: boolean;
}

interface FieldActionProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Shows a spinner instead of the icon, and does not look switched off. */
  busy?: boolean;
}

export function Field({
  label,
  hint,
  error,
  labelHidden = false,
  leading,
  onClear,
  action,
  below,
  grows = false,
  style,
  selectTextOnFocus = false,
  onFocus,
  onBlur,
  ...props
}: FieldProps) {
  const colors = useColors();
  const page = use(TypingContext);
  const area = useRef<ViewInstance>(null);
  const height = useRef(0);
  const [isFocused, setIsFocused] = useState(false);
  const note = error ?? hint;
  // The hint of a field is only read when it gets focus, so a problem that appears is said at once.
  useEffect(() => {
    if (error) AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  const countProblems = use(FieldProblems);
  const hasProblem = Boolean(error);
  useEffect(() => {
    if (!hasProblem || !countProblems) return;
    countProblems((count) => count + 1);
    return () => countProblems((count) => count - 1);
  }, [hasProblem, countProblems]);
  return (
    <View
      ref={area}
      style={styles.field}
      onLayout={({ nativeEvent: { layout } }) => {
        // A note has come up while somebody types, or the words have gone onto another line. Less than a point is only the
        // rounding to pixels, which changes with every move of the field.
        const hasGrown = layout.height >= height.current + 1;
        height.current = layout.height;
        if (hasGrown && isFocused) page?.show(area);
      }}>
      {labelHidden ? null : <AppText variant="label">{label}</AppText>}
      <View
        style={[
          styles.inputBox,
          // Never filled like a button that is switched off. The edge says where to type, on the page as well as on a card.
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : isFocused ? colors.primary : colors.outline },
          isFocused && { boxShadow: `0 0 0 3px ${error ? colors.dangerSoft : colors.primarySoft}` },
        ]}>
        {leading ? <Icon name={leading} color="textMuted" size={20} /> : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={note}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          {...(grows && { multiline: true, submitBehavior: 'blurAndSubmit' })}
          {...props}
          // On Android this also selects the text the next time the field is laid out. That may be right after the first
          // digit, and the second one would then take its place. So it is over as soon as the field has the focus.
          selectTextOnFocus={selectTextOnFocus && !isFocused}
          onFocus={(event) => {
            setIsFocused(true);
            page?.show(area);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setIsFocused(false);
            page?.leave(area);
            onBlur?.(event);
          }}
          style={[styles.input, grows && styles.growingInput, { color: props.editable === false ? colors.textMuted : colors.text }, style]}
        />
        {onClear && props.value ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Clear ${label}`} hitSlop={12} onPress={onClear} style={styles.clear}>
            <Icon name="close" color="textMuted" size={18} />
          </Pressable>
        ) : null}
        {action ? <FieldAction {...action} /> : null}
      </View>
      {note ? (
        <AppText variant="small" color={error ? 'danger' : 'textMuted'}>
          {note}
        </AppText>
      ) : null}
      {below ? <View style={styles.below}>{below}</View> : null}
    </View>
  );
}

function FieldAction({ icon, label, onPress, disabled = false, busy = false }: FieldActionProps) {
  const colors = useColors();
  const inactive = disabled || busy;
  const isOff = disabled && !busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      hitSlop={(CONTROL - ACTION) / 2}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [styles.action, { backgroundColor: isOff ? colors.sunken : colors.primary }, pressedStyle(pressed && !inactive)]}>
      {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Icon name={icon} color={isOff ? 'textMuted' : 'onPrimary'} size={20} />}
    </Pressable>
  );
}

/**
 * A number that can also change from outside (a stepper, a portion chip). What the user is typing
 * stays on screen as typed until the value changes for another reason or the field loses focus.
 * A number that the field cannot read stays without the focus too, with what to enter instead.
 */
export function NumberField({
  value,
  onChange,
  error,
  ...props
}: { value: number; onChange: (value: number) => void } & Pick<FieldProps, 'label' | 'hint' | 'error' | 'labelHidden' | 'style'>) {
  const [typed, setTyped] = useState<{ text: string; value: number; before: number }>();
  // Once the value has changed for another reason, what was typed is over for good: coming back
  // to the old value later must show that value, not the old keystrokes.
  if (typed !== undefined && Math.abs(typed.value - value) >= 0.01) setTyped(undefined);
  // The value is another one than what stands here then. The field has to say so, or nobody would know.
  const problem = typed && amountProblem(typed.text, { isTyping: true });
  return (
    <Field
      {...props}
      error={problem ?? error}
      keyboardType="decimal-pad"
      selectTextOnFocus
      value={typed ? typed.text : String(Math.round(value * 10) / 10)}
      onChangeText={(text) => {
        const before = typed ? typed.before : value;
        const number = parseAmount(text);
        // On the way to “1,234” the keys before the last one have given 1.23, which nobody meant. While the field asks which
        // number it is, the one from before the typing counts again.
        const next = number ?? (readingsOf(text) ? before : value);
        setTyped({ text, value: next, before });
        if (number !== undefined || next !== value) onChange(next);
      }}
      onBlur={() => {
        // The value would come up in place of a number that was not understood, as if that had been the answer. In a text
        // without a digit there is no number to lose.
        if (!problem || !/\d/.test(plainDigits(typed.text))) setTyped(undefined);
      }}
    />
  );
}

/** A setting that is on or off, as a row of a list. */
export function ToggleRow({
  title,
  detail,
  leading,
  value,
  disabled = false,
  onChange,
}: {
  title: string;
  detail?: string;
  leading?: ReactNode;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const colors = useColors();
  const change = (next: boolean) => {
    haptic.select();
    onChange(next);
  };
  return (
    // The whole row is the switch: the control alone is a small target, most of all on an iPhone.
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={detail}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => change(!value)}
      style={({ pressed }) => [styles.toggleRow, { opacity: disabled ? 0.45 : pressed ? 0.6 : 1 }]}>
      {leading}
      <View style={styles.grow}>
        <AppText variant="label">{title}</AppText>
        {detail ? (
          <AppText variant="small" color="textMuted" balanced>
            {detail}
          </AppText>
        ) : null}
      </View>
      {process.env.EXPO_OS === 'android' ? (
        <DrawnSwitch value={value} />
      ) : (
        <Switch
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          value={value}
          disabled={disabled}
          onValueChange={change}
          trackColor={{ true: colors.switchOn, false: colors.outline }}
          thumbColor={colors.switchThumb}
          ios_backgroundColor={colors.outline}
          style={styles.switch}
        />
      )}
    </Pressable>
  );
}

/**
 * A switch as on an iPhone, for Android. The thumb of its own switch is higher than the track and half outside of it, and
 * nearly white on a white card. A press on it is a press on its row.
 */
function DrawnSwitch({ value }: { value: boolean }) {
  const colors = useColors();
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.timing(position, { toValue: value ? 1 : 0, duration: 140, useNativeDriver: true }).start();
  }, [position, value]);
  const way = (SWITCH.width - SWITCH.height) * (I18nManager.isRTL ? -1 : 1);
  return (
    <View style={[styles.track, { backgroundColor: value ? colors.switchOn : colors.outline }]}>
      <Animated.View
        style={[
          styles.thumb,
          { backgroundColor: colors.switchThumb, transform: [{ translateX: position.interpolate({ inputRange: [0, 1], outputRange: [0, way] }) }] },
        ]}
      />
    </View>
  );
}

/** An option of a segmented control: how high it is while its words fit on one line, and how wide the edge around the chosen one is. */
const SEGMENT = 40;
const SEGMENT_EDGE = 1.5;
/** Between the options of a segmented control and the edge of its track. */
const SEGMENT_SPACE = 4;
/** The height of one line in a field that grows. */
const GROWING_LINE = 22;
/** The round button at the end of a field, with the same small space above, below and beside it. */
const ACTION = 40;
const ACTION_SPACE = (CONTROL - ACTION) / 2 - 1;
/** Between the thumb of a switch and the edge of its track. */
const THUMB_SPACE = 3;
const SWITCH = { width: 52, height: 32 } as const;

const styles = StyleSheet.create({
  button: {
    minHeight: CONTROL,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.full,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  buttonSmall: { minHeight: 40, paddingHorizontal: space.lg, paddingVertical: space.sm, alignSelf: 'flex-start' },
  buttonLabel: { flexShrink: 1, textAlign: 'center' },
  buttonLabelLarge: { fontSize: 16, lineHeight: 22 },
  iconButton: { width: TOUCH, height: TOUCH, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: radius.full, paddingHorizontal: space.lg, paddingVertical: space.sm },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // The corners stay as round as one line of words makes them. Around two lines a full half circle would cut into the words.
  segmented: { flexDirection: 'row', borderRadius: SEGMENT / 2 + SEGMENT_SPACE, padding: SEGMENT_SPACE, gap: SEGMENT_SPACE },
  // Every option has the edge and only the chosen one shows it, so the words stay where they are when the choice moves.
  // The edge takes its room from the space beside the words, so a long option wraps no sooner than it would without it.
  segment: {
    flex: 1,
    minHeight: SEGMENT,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: SEGMENT_EDGE,
    borderColor: 'transparent',
    borderRadius: SEGMENT / 2,
    paddingHorizontal: space.md - SEGMENT_EDGE,
    paddingVertical: SEGMENT_SPACE,
  },
  segmentLabel: { textAlign: 'center' },
  field: { gap: space.sm },
  /** As far from the field as the parts of a card are from each other. */
  below: { paddingTop: space.md - space.sm },
  inputBox: {
    minHeight: CONTROL,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
  },
  clear: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  // Stays with the last line when the text grows onto more of them.
  action: {
    width: ACTION,
    height: ACTION,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    marginBottom: ACTION_SPACE,
    marginRight: ACTION_SPACE - space.lg,
  },
  input: { flex: 1, minHeight: CONTROL - 2, paddingVertical: space.md, fontFamily: fonts.regular, fontSize: 16 },
  /** A field for several lines starts at the top. With this much above it, a single line stands in the middle. */
  growingInput: { lineHeight: GROWING_LINE, paddingVertical: (CONTROL - 2 - GROWING_LINE) / 2 },
  toggleRow: { minHeight: TOUCH + 16, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  grow: { flex: 1, gap: 2 },
  // On an iPhone the switch would otherwise sit at the top of the row.
  switch: { alignSelf: 'center' },
  track: { width: SWITCH.width, height: SWITCH.height, padding: THUMB_SPACE, borderRadius: radius.full },
  thumb: { width: SWITCH.height - 2 * THUMB_SPACE, height: SWITCH.height - 2 * THUMB_SPACE, borderRadius: radius.full },
});
