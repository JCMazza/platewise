import { MINIMUM_AGE } from '@platewise/core';
import { useState } from 'react';
import { useSettings, useUpdateSettings } from '@/data/queries';
import { Button, Field } from '@/ui/controls';
import { parseAmount } from '@/ui/format';
import { Card, Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

/** One question, then straight to the first meal. */
export function WelcomeScreen() {
  const { ageGate } = useSettings();
  const updateSettings = useUpdateSettings();
  const [text, setText] = useState('');
  const age = parseAmount(text);
  const isValid = age !== undefined && age >= 1 && age <= 120;

  if (ageGate === 'minor') {
    return (
      <Screen insetTop>
        <AppText variant="title">Platewise is made for adults</AppText>
        <AppText>
          Counting calories is not a good fit while you are still growing, so we can’t set you up here. If you have questions about food or
          your body, a doctor, a school nurse or an adult you trust is a good person to ask.
        </AppText>
      </Screen>
    );
  }

  return (
    <Screen
      insetTop
      footer={
        <Button
          label="Continue"
          disabled={!isValid}
          busy={updateSettings.isPending}
          onPress={() => age !== undefined && updateSettings.mutate({ ageGate: age >= MINIMUM_AGE ? 'adult' : 'minor' })}
        />
      }>
      <AppText variant="title">Know what’s on your plate</AppText>
      <AppText>Take a photo, share a screenshot or type what you had. You check the result before it is saved.</AppText>
      <Card>
        <AppText variant="label">No account, no ads.</AppText>
        <AppText color="textMuted">Your diary is stored on this phone, not on our servers. You can export or delete it at any time.</AppText>
      </Card>
      <Field label="How old are you?" keyboardType="number-pad" value={text} onChangeText={setText} maxLength={3} hint="Your answer stays on this phone." />
    </Screen>
  );
}
