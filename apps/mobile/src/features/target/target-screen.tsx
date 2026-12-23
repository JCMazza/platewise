import { bodyProfileSchema, manualTarget, minimumKcal, suggestTarget, type BodyProfile, type Target, type TargetNote } from '@platewise/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSettings, useUpdateSettings } from '@/data/queries';
import { Button, Choice, Field } from '@/ui/controls';
import { formatKcal, formatNumber, parseAmount } from '@/ui/format';
import { Card, Notice, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';
import { bodyFromForm, formFromProfile, type BodyForm, type Units } from './body-form';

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

const NOTES: Record<TargetNote, string> = {
  'raised-to-minimum': 'We raised this to the lowest amount we suggest without medical supervision.',
  'loss-not-advised': 'Losing weight is not advised at your height and weight, so this keeps you where you are. A doctor can help if you see it differently.',
};

export function TargetScreen() {
  const router = useRouter();
  const { profile, target } = useSettings();
  const updateSettings = useUpdateSettings();
  const [mode, setMode] = useState<'calculated' | 'manual'>(target?.origin ?? 'calculated');

  const save = (next: { target: Target | null; profile?: BodyProfile }) =>
    updateSettings.mutate(next, { onSuccess: () => router.dismissTo('/') });

  return (
    <Screen>
      <AppText color="textMuted">Optional. The diary works just as well without a target.</AppText>
      <Choice
        label="How do you want to set it?"
        options={[
          { value: 'calculated', label: 'Suggest one' },
          { value: 'manual', label: 'I have a number' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'calculated' ? (
        <CalculatedTarget profile={profile} onSave={(next, body) => save({ target: next, profile: body })} />
      ) : (
        <ManualTarget sex={profile?.sex} initial={target} onSave={(next) => save({ target: next })} />
      )}
      {target ? <Button variant="danger" label="Remove target" onPress={() => save({ target: null })} /> : null}
      <AppText variant="small" color="textMuted">
        An estimate from a standard formula, not medical advice. If you are pregnant, breastfeeding, have a health condition or have had an
        eating disorder, please talk to a doctor or dietitian first.
      </AppText>
    </Screen>
  );
}

function CalculatedTarget({ profile, onSave }: { profile: BodyProfile | null; onSave: (target: Target, profile: BodyProfile) => void }) {
  const [form, setForm] = useState<BodyForm>(() => formFromProfile(profile));
  const change = (next: Partial<BodyForm>) => setForm((current) => ({ ...current, ...next }));
  const field = (key: 'age' | 'height' | 'inches' | 'weight', label: string) => (
    <Field label={label} keyboardType="decimal-pad" value={form[key]} onChangeText={(text) => change({ [key]: text })} maxLength={6} />
  );

  const parsed = bodyProfileSchema.safeParse(bodyFromForm(form));
  const suggestion = parsed.success ? suggestTarget(parsed.data) : undefined;
  const isFilledIn = Boolean(form.age && form.height && form.weight && form.sex && form.activity && form.goal);

  return (
    <>
      <Card>
        <Choice<Units> label="Units" options={UNITS} value={form.units} onChange={(units) => change({ units, height: '', inches: '', weight: '' })} />
        {field('age', 'Age')}
        {field('height', form.units === 'metric' ? 'Height (cm)' : 'Height (ft)')}
        {form.units === 'imperial' ? field('inches', 'and (in)') : null}
        {field('weight', form.units === 'metric' ? 'Weight (kg)' : 'Weight (lb)')}
        <Choice label="Sex, for the formula" options={SEXES} value={form.sex} onChange={(sex) => change({ sex })} />
        <Choice label="A normal day" options={ACTIVITIES} value={form.activity} onChange={(activity) => change({ activity })} />
        <Choice label="Goal" options={GOALS} value={form.goal} onChange={(goal) => change({ goal })} />
      </Card>
      {parsed.success && suggestion ? (
        <Notice>
          <AppText variant="heading">About {formatKcal(suggestion.target.kcal)} a day</AppText>
          <AppText>
            Protein {formatNumber(suggestion.target.protein)} g, carbs {formatNumber(suggestion.target.carbs)} g, fat{' '}
            {formatNumber(suggestion.target.fat)} g. Staying as you are takes about {formatKcal(suggestion.maintenanceKcal)}.
          </AppText>
          {suggestion.notes.map((note) => (
            <AppText key={note}>{NOTES[note]}</AppText>
          ))}
          <Button label="Use this target" onPress={() => onSave(suggestion.target, parsed.data)} />
        </Notice>
      ) : isFilledIn ? (
        <Notice>
          <AppText>Please check your age, height and weight. The formula only works for adults and typical values.</AppText>
        </Notice>
      ) : null}
    </>
  );
}

function ManualTarget({
  sex = 'unspecified',
  initial,
  onSave,
}: {
  sex?: BodyProfile['sex'];
  initial: Target | null;
  onSave: (target: Target) => void;
}) {
  const [text, setText] = useState(initial ? String(initial.kcal) : '');
  const kcal = parseAmount(text);
  const target = kcal === undefined ? undefined : manualTarget(kcal, sex);
  return (
    <Card>
      <Field
        label="Calories a day (kcal)"
        keyboardType="number-pad"
        value={text}
        onChangeText={setText}
        maxLength={5}
        hint={`The lowest target we support is ${formatKcal(minimumKcal(sex))}. Going lower needs medical supervision.`}
      />
      <Button label="Use this target" disabled={!target} onPress={() => target && onSave(target)} />
    </Card>
  );
}
