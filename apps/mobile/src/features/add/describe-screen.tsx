import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useServices } from '@/services/app-services';
import { Button, Field } from '@/ui/controls';
import { Screen } from '@/ui/layout';

export function DescribeScreen() {
  const router = useRouter();
  const { draft } = useServices();
  const [text, setText] = useState('');

  const submit = () => {
    void draft.getState().describe(text.trim());
    router.dismissTo('/review');
  };

  return (
    <Screen footer={<Button label="Continue" disabled={!text.trim()} onPress={submit} />}>
      <Field
        label="What did you have?"
        hint="Amounts help most: “200 g rice, chicken curry, 1 tbsp oil”. Any language works, and so does your keyboard’s dictation."
        placeholder="Two eggs on toast with butter, and a latte"
        value={text}
        onChangeText={setText}
        autoFocus
        multiline
        maxLength={1000}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
    </Screen>
  );
}
