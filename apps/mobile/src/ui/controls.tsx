import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { Icon, type IconName } from './icon';
import { parseAmount } from './format';
import { AppText } from './text';
import { radius, space, TOUCH, useColors } from './theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'plain' | 'danger';
  disabled?: boolean;
  busy?: boolean;
}

export function Button({ label, onPress, icon, variant = 'primary', disabled = false, busy = false }: ButtonProps) {
  const colors = useColors();
  const background = { primary: colors.primary, secondary: colors.primarySoft, plain: 'transparent', danger: 'transparent' }[variant];
  const foreground = ({ primary: 'onPrimary', secondary: 'text', plain: 'primary', danger: 'danger' } as const)[variant];
  const inactive = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: background, opacity: inactive ? 0.5 : pressed ? 0.75 : 1 }]}>
      {busy ? <ActivityIndicator color={colors[foreground]} /> : icon ? <Icon name={icon} color={foreground} size={20} /> : null}
      <AppText variant="label" color={foreground} style={styles.buttonLabel}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, disabled = false }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? colors.sunken : 'transparent', opacity: disabled ? 0.35 : 1 }]}>
      <Icon name={icon} />
    </Pressable>
  );
}

interface ChipProps {
  label: string;
  /** Spoken instead of the label when that is a symbol. */
  accessibilityLabel?: string;
  onPress: () => void;
  selected?: boolean;
  /** Exclusive choices are announced as radio buttons, single actions as buttons. */
  role?: 'button' | 'radio';
  disabled?: boolean;
}

export function Chip({ label, accessibilityLabel = label, onPress, selected = false, role = 'button', disabled = false }: ChipProps) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={role === 'radio' ? { checked: selected, disabled } : { disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
        },
      ]}>
      <AppText variant="label" color={selected ? 'onPrimary' : 'text'}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <View accessibilityLabel={label} style={styles.chipRow}>
      {children}
    </View>
  );
}

export function Choice<Value extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value | undefined;
  onChange: (value: Value) => void;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <ChipRow>
        {options.map((option) => (
          <Chip key={option.value} role="radio" label={option.label} selected={option.value === value} onPress={() => onChange(option.value)} />
        ))}
      </ChipRow>
    </View>
  );
}

export function Field({ label, hint, style, ...props }: TextInputProps & { label: string; hint?: string }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        {...props}
        style={[styles.input, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }, style]}
      />
      {hint ? (
        <AppText variant="small" color="textMuted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * A number that can also change from outside (a stepper, a portion chip). What the user is typing
 * stays on screen as typed until the value changes for another reason or the field loses focus.
 */
export function NumberField({
  value,
  onChange,
  ...props
}: { label: string; hint?: string; value: number; onChange: (value: number) => void } & Pick<TextInputProps, 'style'>) {
  const [typed, setTyped] = useState<{ text: string; value: number }>();
  const isCurrent = typed !== undefined && Math.abs(typed.value - value) < 0.01;
  return (
    <Field
      {...props}
      keyboardType="decimal-pad"
      selectTextOnFocus
      value={isCurrent ? typed.text : String(Math.round(value * 10) / 10)}
      onChangeText={(text) => {
        const next = parseAmount(text);
        setTyped({ text, value: next ?? value });
        if (next !== undefined) onChange(next);
      }}
      onBlur={() => setTyped(undefined)}
    />
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.full,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  buttonLabel: { flexShrink: 1, textAlign: 'center' },
  iconButton: { width: TOUCH, height: TOUCH, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: radius.full, paddingHorizontal: space.lg },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  field: { gap: space.sm },
  input: { minHeight: TOUCH, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.md, fontSize: 16 },
});
