import {
  bodyProfileSchema,
  manualTarget,
  MAXIMUM_KCAL,
  minimumKcal,
  suggestTarget,
  type BodyProfile,
  type Target,
  type TargetNote,
  type TargetSuggestion,
} from '@platewise/core';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useSettings } from '@/data/queries';
import { useIsTyping } from '@/features/settings/use-is-typing';
import { useSaveSettings } from '@/features/settings/use-save-settings';
import { Button, Choice, Field, Segmented } from '@/ui/controls';
import { amountProblem, formatGrams, formatKcal, parseAmount, readingsOf } from '@/ui/format';
import { Icon } from '@/ui/icon';
import { Card, Notice, Screen, Section, SmallPrint } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { space } from '@/ui/theme';
import { bodyFromForm, formFromProfile, withUnits, type BodyForm, type Units } from './body-form';

const MODES = [
  { value: 'calculated', label: 'Suggest one' },
  { value: 'manual', label: 'I have a number' },
] as const;
const SEXES = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'unspecified', label: 'Prefer not to say' },
] as const;
const ACTIVITIES = [
  { value: 'low', label: 'Mostly sitting' },
  { value: 'light', label: 'Lightly active' },
  { value: 'moderate', label: 'Active' },
  { value: 'high', label: 'Very active' },
] as const;
const GOALS = [
  { value: 'lose', label: 'Lose slowly' },
  { value: 'maintain', label: 'Stay as I am' },
  { value: 'gain', label: 'Gain' },
] as const;
const UNITS = [
  { value: 'metric', label: 'kg, cm' },
  { value: 'imperial', label: 'lb, ft' },
] as const;
/** The fields of the form that take a number. */
const NUMBERS = ['age', 'height', 'inches', 'weight'] as const;
type NumberKey = (typeof NUMBERS)[number];

const NOTES: Record<TargetNote, string> = {
  'raised-to-minimum': 'We raised this to the lowest amount we suggest without medical supervision.',
  // Nothing about the amount itself: when that was raised as well, it is more than what keeps somebody where they are.
  'loss-not-advised':
    'Losing weight is not advised at your height and weight, so we do not suggest a target for it. A doctor can help if you see it differently.',
};
const CHECK_DETAILS = 'Please check your age, height and weight. The formula only works for adults and typical values.';
/** How long the form has to rest before an iPhone is told the answer. Any sooner and it would talk over the key or the choice that led to it. */
const PAUSE_MS = 700;

/** The line a suggestion is known by: the title of its card, and what a screen reader is told. */
const aboutADay = ({ target }: TargetSuggestion) => `About ${formatKcal(target.kcal)} a day`;

export function TargetScreen() {
  const router = useRouter();
  const { profile, target, hideNumbers } = useSettings();
  const saveSettings = useSaveSettings();
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>(target?.origin ?? 'calculated');
  // Both ways are kept here, so neither loses what was typed while the other one is showing.
  const [form, setForm] = useState<BodyForm>(() => formFromProfile(profile));
  const [typed, setTyped] = useState(target ? String(target.kcal) : '');
  // The target the screen opened on is never too low. It is kept here because the screen is still in view for a moment once the target is removed.
  const [openedOn] = useState(target);

  const parsed = bodyProfileSchema.safeParse(bodyFromForm(form));
  const suggestion = parsed.success ? suggestTarget(parsed.data) : undefined;
  const kcal = parseAmount(typed);
  // Its lowest number goes by the sex in the form, as that of the suggestion does.
  const typedTarget = kcal === undefined ? undefined : manualTarget(kcal, form.sex, openedOn);
  // What the button in the footer saves. A suggestion goes with the details it came from, so the form opens on them the next time.
  const result =
    mode === 'manual' ? typedTarget && { target: typedTarget } : parsed.success && suggestion ? { target: suggestion.target, profile: parsed.data } : undefined;

  // Back to where the screen was opened from, which is the diary or Settings. Opened by a link from outside the app, it has nothing behind it.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const save = (next: { target: Target | null; profile?: BodyProfile }) => saveSettings.mutate(next, { onSuccess: leave });
  // Setting and removing are saved the same way, each from a button of its own. The one that was pressed shows the work, and the other waits.
  const isRemoving = saveSettings.isPending && saveSettings.variables.target === null;
  const isSaving = saveSettings.isPending && !isRemoving;
  // The number can be out of view when this button comes on, so the button names it. Not for someone who hides numbers: the footer is always in view.
  const label = result && !hideNumbers ? `Use ${formatKcal(result.target.kcal)} a day` : 'Use this target';

  return (
    // The step forward is in the footer, as on every form: the answer it takes appears at the far end of a long screen.
    <Screen footer={<Button label={label} disabled={!result || isRemoving} busy={isSaving} onPress={() => result && save(result)} />}>
      <AppText color="textMuted" balanced>
        Optional. The diary works just as well without a target.
      </AppText>
      <Segmented label="How do you want to set it?" options={MODES} value={mode} onChange={setMode} />
      {mode === 'calculated' ? (
        <CalculatedTarget form={form} setForm={setForm} suggestion={suggestion} />
      ) : (
        <ManualTarget lowest={minimumKcal(form.sex, openedOn)} text={typed} onChangeText={setTyped} target={typedTarget} />
      )}
      {target ? <Button variant="danger" label="Remove target" disabled={isSaving} busy={isRemoving} onPress={() => save({ target: null })} /> : null}
      <SmallPrint>
        {mode === 'calculated' ? 'An estimate from the Mifflin-St Jeor formula, not medical advice.' : 'Not medical advice.'} If you are pregnant,
        breastfeeding, have a health condition or have had an eating disorder, please talk to a doctor or dietitian first.
      </SmallPrint>
    </Screen>
  );
}

function CalculatedTarget({
  form,
  setForm,
  suggestion,
}: {
  form: BodyForm;
  setForm: (update: (current: BodyForm) => BodyForm) => void;
  /** Missing while the form is not filled in, or holds something the formula cannot use. */
  suggestion: TargetSuggestion | undefined;
}) {
  const change = (next: Partial<BodyForm>) => setForm((current) => ({ ...current, ...next }));
  const isMetric = form.units === 'metric';
  const [typedIn, setTypedIn] = useState<NumberKey>();
  const problem = (key: NumberKey) => {
    // Nobody is 1755 or 1.76 centimeters tall, or that old. So the two ways to read “1.755” are no help there, and the request
    // to check the details is.
    if ((key === 'age' || key === 'height') && readingsOf(form[key])) return undefined;
    return amountProblem(form[key], { isTyping: key === typedIn });
  };
  const hasProblem = NUMBERS.some(problem);
  // `spoken` is for a label that only says enough next to its neighbour.
  const field = (key: NumberKey, label: string, spoken = label) => (
    <View style={styles.cell}>
      <Field
        label={label}
        accessibilityLabel={spoken}
        keyboardType="decimal-pad"
        value={form[key]}
        onChangeText={(text) => {
          setTypedIn(key);
          change({ [key]: text });
        }}
        onBlur={() => setTypedIn(undefined)}
        maxLength={6}
        error={problem(key)}
      />
    </View>
  );
  const fields = [styles.fields, hasProblem && styles.fieldsWithMessage];

  // A field that cannot be read says itself what to enter. The request to check all of them would say less, and a screen reader would
  // break off the words of the field for it.
  const isFilledIn = Boolean(form.age && form.height && form.weight && form.sex && form.activity && form.goal) && !hasProblem;
  useAnnounceOnIos(suggestion ? aboutADay(suggestion) : isFilledIn ? CHECK_DETAILS : undefined, form);

  return (
    <>
      <Section title="About you">
        <Card style={styles.form}>
          <Segmented<Units> label="Units" options={UNITS} value={form.units} onChange={(units) => setForm((current) => withUnits(current, units))} />
          <View style={fields}>
            {field('age', 'Age')}
            {field('weight', isMetric ? 'Weight (kg)' : 'Weight (lb)')}
          </View>
          {/* Height keeps its place when the units change: the inches appear next to it. */}
          <View style={fields}>
            {field('height', isMetric ? 'Height (cm)' : 'Height (ft)')}
            {isMetric ? <View style={styles.cell} /> : field('inches', 'and (in)', 'Height, inches')}
          </View>
          <Choice label="Sex, for the formula" options={SEXES} value={form.sex} onChange={(sex) => change({ sex })} />
        </Card>
      </Section>
      <Section title="Activity and goal">
        <Card style={styles.form}>
          <Choice label="A normal day" options={ACTIVITIES} value={form.activity} onChange={(activity) => change({ activity })} />
          <Choice label="Goal" options={GOALS} value={form.goal} onChange={(goal) => change({ goal })} />
        </Card>
      </Section>
      {/*
        Either answer appears below the form while it is filled in. Each is a live region, so Android
        reads it out to someone who listens to the screen; an iPhone is told by the hook above.
      */}
      {suggestion ? (
        <SuggestedTarget suggestion={suggestion} />
      ) : isFilledIn ? (
        <Notice tone="neutral" icon="info">
          <AppText accessibilityLiveRegion="polite">{CHECK_DETAILS}</AppText>
        </Notice>
      ) : null}
    </>
  );
}

/**
 * VoiceOver has no live regions, so on an iPhone the app says a new answer itself, once the form
 * has rested for a moment. What the form opens with is not said: the screen reader is still busy
 * with the screen then.
 */
function useAnnounceOnIos(text: string | undefined, form: BodyForm) {
  const settled = useRef(text);
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios' || settled.current === text) return;
    const timer = setTimeout(() => {
      settled.current = text;
      if (text) AccessibilityInfo.announceForAccessibility(text);
    }, PAUSE_MS);
    // Every change of the form starts the pause again, also one that leaves the answer as it is: the number is still being
    // typed. So an answer that only passes by is never said.
    return () => clearTimeout(timer);
  }, [text, form]);
}

/** What the form leads to, so it is the one tinted card on the screen. The button that takes it is in the footer. */
function SuggestedTarget({ suggestion }: { suggestion: TargetSuggestion }) {
  const { target, maintenanceKcal, notes } = suggestion;
  return (
    <Card tone="tint" style={styles.suggestion}>
      <View style={styles.suggestionHead}>
        {/* The line below is the heading: two in a row would be read out as two headings. */}
        <AppText variant="overline" color="primary" accessibilityRole="text">
          Suggested target
        </AppText>
        <AppText variant="title" balanced accessibilityLiveRegion="polite">
          {aboutADay(suggestion)}
        </AppText>
      </View>
      <AppText balanced>
        Protein {formatGrams(target.protein)}, carbs {formatGrams(target.carbs)}, fat {formatGrams(target.fat)}.
        {/* There to compare the suggestion with, so it is left out where it would only name the same number again. Not to somebody who
            asked to lose weight, though: it says what the number is, now that it is not that. */}
        {maintenanceKcal === target.kcal && !notes.includes('loss-not-advised')
          ? null
          : ` Staying as you are takes about ${formatKcal(maintenanceKcal)}.`}
      </AppText>
      {notes.map((note) => (
        <View key={note} style={styles.note}>
          <Icon name="info" color="primary" size={20} />
          <AppText balanced style={styles.grow}>
            {NOTES[note]}
          </AppText>
        </View>
      ))}
    </Card>
  );
}

function ManualTarget({
  lowest,
  text,
  onChangeText,
  target,
}: {
  /** The lowest number that is taken, in kilocalories. */
  lowest: number;
  text: string;
  onChangeText: (text: string) => void;
  /** Missing while the number is not one the app can use. */
  target: Target | undefined;
}) {
  const [isTyping, setIsTyping] = useIsTyping();
  // “1”, “12” and “120” may be on the way to 1,200, so they are left alone. A number as long as the lowest target is taken as meant.
  // Only 1000 could still grow, into 10,000, and whoever has typed that far most likely wants 1,000, which is too low.
  const isUnfinished = isTyping && text.length < String(lowest).length;

  return (
    <Card style={styles.form}>
      <Field
        label="Calories a day (kcal)"
        keyboardType="number-pad"
        value={text}
        onChangeText={(next) => {
          setIsTyping(true);
          onChangeText(next);
        }}
        onBlur={() => setIsTyping(false)}
        maxLength={5}
        hint={`The lowest target we support is ${formatKcal(lowest)}. Going lower needs medical supervision.`}
        error={target || isUnfinished ? undefined : whatToEnter(text, lowest)}
      />
      {/* The diary compares the day with these three as well, so they are named before they are set. */}
      {target ? (
        <AppText variant="small" color="textMuted" balanced>
          {`This also sets protein ${formatGrams(target.protein)}, carbs ${formatGrams(target.carbs)} and fat ${formatGrams(target.fat)}, a common balance of the three.`}
        </AppText>
      ) : null}
    </Card>
  );
}

/** What to do about a text that cannot be a target. */
function whatToEnter(text: string, lowest: number): string | undefined {
  // No target is as low as 2.23. So of the two ways to read “2,225” only the first is worth typing, if it is not too low or too high.
  const thousands = readingsOf(text)?.thousands;
  const kcal = parseAmount(thousands ?? text);
  if (kcal === undefined) return amountProblem(text);
  // “2,20” is on its way to “2,200” and reads as 2.2 until then. Nobody means that, so it is not called too low.
  if (!Number.isInteger(kcal)) return undefined;
  if (kcal < lowest) return `Enter ${formatKcal(lowest)} or more. Going lower needs medical supervision.`;
  if (kcal > MAXIMUM_KCAL) return `Enter ${formatKcal(MAXIMUM_KCAL)} or less. That is the highest target we support.`;
  return thousands && `Enter ${thousands}`;
}

const styles = StyleSheet.create({
  // A question and its answer sit closer together than two questions do.
  form: { gap: space.lg },
  // The boxes line up along their lower edge, also when a label needs two lines at a large text size.
  fields: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  // Along that edge a message under one field would push the other one down.
  fieldsWithMessage: { alignItems: 'flex-start' },
  cell: { flex: 1 },
  suggestion: { gap: space.sm },
  suggestionHead: { gap: space.xs },
  note: { flexDirection: 'row', gap: space.sm },
  grow: { flex: 1 },
});
