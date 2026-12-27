import { screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { ADULT, openApp, press, type } from './support/open-app';

// The form for a food whose values somebody types in, and what it makes of a number that can be read in two ways. The way from
// there into the diary is in log-without-ai.test.tsx.

/** Opens the form with everything in it that an entry needs, so that only the field in question can hold it up. */
async function openForm() {
  const fixture = await openApp(ADULT, '/quick-add');
  await type('Name', 'Pie');
  await type('Calories (kcal)', '412');
  expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  return fixture;
}

describe('a number that can be read in two ways', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });

  it.each(['Calories (kcal)', 'Protein (g), optional', 'Carbs (g), optional', 'Fat (g), optional', 'Weight of the portion (g), optional'])(
    'is asked for again in “%s”, with both ways to choose from',
    async (field) => {
      await openForm();
      await type(field, '70.125');
      expect(screen.getByText('Enter 70125 or 70.13')).toBeOnTheScreen();
      expect(screen.getByLabelText(field)).toHaveProp('accessibilityHint', 'Enter 70125 or 70.13');
      expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

      await type(field, '70.13');
      expect(screen.queryByText(/^Enter \d/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
    },
  );

  it.each([
    ['1234', /^Pie, 1 portion · 1.234 kcal$/],
    ['1,23', 'Pie, 1 portion · 1 kcal'],
  ])('is not added before it is clear, and then as it was typed: %s', async (answer, added) => {
    const { draft } = await openForm();
    await type('Calories (kcal)', '1,234');
    await press('Add');
    expect(draft.getState().draft.items).toEqual([]);

    await type('Calories (kcal)', answer);
    await press('Add');
    expect(await screen.findByRole('button', { name: added })).toBeOnTheScreen();
  });

  it('is asked for in the digits and with the sign that this phone types', async () => {
    await openForm();
    // 70.125 in Arabic digits, with the decimal sign that comes with them. The answer is 70.13.
    await type('Fat (g), optional', '\u0667\u0660\u066b\u0661\u0662\u0665');
    expect(screen.getByText('Enter \u0667\u0660\u0661\u0662\u0665 or \u0667\u0660\u066b\u0661\u0663')).toBeOnTheScreen();
    await type('Fat (g), optional', '\u0667\u0660\u066b\u0661\u0663');
    expect(screen.queryByText(/^Enter [\u0660-\u0669]/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add' })).toBeEnabled();
  });

  it('is asked for out loud as well, for somebody who listens to the screen', async () => {
    await openForm();
    for (const text of ['1', '1,', '1,2', '1,23', '1,234']) await type('Protein (g), optional', text);
    expect(announce.mock.calls).toEqual([['Enter 1234 or 1,23']]);
  });
});
