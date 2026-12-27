import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { useState, type ComponentProps, type ReactElement } from 'react';
import { AccessibilityInfo, Dimensions, processColor, StyleSheet, useColorScheme, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaProvider, type EdgeInsets } from 'react-native-safe-area-context';
import type { TestInstance } from 'test-renderer';
import { DiaryDayProvider } from '@/features/diary/diary-day';
import { TabBar } from '@/navigation/tab-bar';
import { ServicesProvider, type AppServices } from '@/services/app-services';
import { Button, Chip, Choice, Field, IconButton, NumberField, Segmented, ToggleRow } from '@/ui/controls';
import { Icon, ICONS } from '@/ui/icon';
import { Badge, Card, Divider, EmptyState, LegalNote, ListCard, ListRow, Notice, ProgressBar, Screen, ScreenTitle, Section, SmallPrint } from '@/ui/layout';
import { ProgressRing, ringProgress } from '@/ui/progress-ring';
import { AppText } from '@/ui/text';
import { palettes, space, TOUCH } from '@/ui/theme';
import { drawnShadows } from './support/drawn-shadows';
import { testServices } from './support/fakes';

// The kit on its own: no router and no data. What the screens do with it is in app.test.tsx.
jest.mock('expo-haptics');
// The tab bar is drawn with the kit and is here for its look alone. Its button for logging food needs the router and the data.
jest.mock('@/features/draft/use-start-logging', () => ({ useStartLogging: () => () => undefined }));

beforeEach(() => {
  jest.clearAllMocks();
});

const press = (name: string, role: 'button' | 'radio' | 'link' = 'button') => fireEvent.press(screen.getByRole(role, { name }));

/** What the phone is asked to draw for an icon. */
const SYMBOL = 'ViewManagerAdapter_SymbolModule';
/** The icons and spinners on the screen. */
const pictures = () => screen.container.queryAll(({ type }) => type === SYMBOL || type === 'ActivityIndicator');

/** The edge around a control, as it is handed to the phone. */
function edgeOf(control: TestInstance) {
  const { borderWidth, borderColor }: ViewStyle = StyleSheet.flatten<ViewStyle>(control.props.style) ?? {};
  return { width: borderWidth, colour: borderColor };
}

const styleOf = (view: TestInstance): TextStyle => StyleSheet.flatten<TextStyle>(view.props.style) ?? {};

/**
 * Whether two things in a row stand on one line only as long as both fit there whole. Jest lays nothing out, so this looks at
 * what the phone goes by: the row may wrap, and the first of the two asks for the full width of its words. With `flex: 1`, or
 * as the one view of its row that can both grow and shrink, it would ask for nothing and be given what the other one leaves,
 * down to a letter a line.
 */
function goesBelowWhereItDoesNotFit(first: TestInstance) {
  const { flex, flexBasis, flexGrow, flexShrink } = styleOf(first);
  return styleOf(first.parent!).flexWrap === 'wrap' && flexGrow === 1 && [flex, flexBasis, flexShrink].every((value) => value === undefined);
}

describe('Button', () => {
  it('is a button named by its label and passes a press on', async () => {
    const onPress = jest.fn();
    await render(<Button label="Add to diary" icon="check" onPress={onPress} />);
    await press('Add to diary');
    expect(onPress).toHaveBeenCalledTimes(1);
    // The icon is decoration: the button is the only thing with a name to read out.
    expect(screen.getAllByLabelText(/./)).toHaveLength(1);
  });

  it('ignores presses while disabled, and says that it is disabled', async () => {
    const onPress = jest.fn();
    await render(<Button label="Continue" disabled onPress={onPress} />);
    await press('Continue');
    expect(onPress).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue' })).not.toBeBusy();
  });

  it('ignores presses while busy, and says that it is busy', async () => {
    const onPress = jest.fn();
    await render(<Button label="Add to diary" busy onPress={onPress} />);
    await press('Add to diary');
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeBusy();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeDisabled();
  });

  it('answers a press on the primary button with a haptic tap', async () => {
    await render(<Button label="Add to diary" onPress={jest.fn()} />);
    await press('Add to diary');
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it('fills the answer that removes something for good with the colour for danger', async () => {
    await render(<Button label="Delete everything" variant="destructive" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Delete everything' })).toHaveStyle({ backgroundColor: palettes.light.danger });
    expect(screen.getByText('Delete everything')).toHaveStyle({ color: palettes.light.onPrimary });
  });

  it.each(['secondary', 'plain', 'danger', 'destructive'] as const)('keeps still for a %s button', async (variant) => {
    const onPress = jest.fn();
    await render(<Button label="Log without AI" variant={variant} onPress={onPress} />);
    await press('Log without AI');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it('works on a phone that cannot give haptic feedback', async () => {
    jest.mocked(Haptics.impactAsync).mockRejectedValueOnce(new Error('No haptic engine'));
    const onPress = jest.fn();
    await render(<Button label="Add to diary" onPress={onPress} />);
    await press('Add to diary');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Button that takes no presses', () => {
  const button = () => screen.getByRole('button', { name: 'Add' });
  const spinner = () => screen.container.queryAll((node) => node.type === 'ActivityIndicator')[0];
  /** Unlike a spinner, an icon is given its colour as a number. */
  const icon = () => screen.container.queryAll((node) => node.props.tint !== undefined)[0];

  // The colours are part of the tests because theme.test.ts checks the contrast of exactly these pairs.
  it.each([
    ['primary', palettes.light.sunken],
    ['secondary', palettes.light.sunken],
    ['destructive', palettes.light.sunken],
    ['plain', 'transparent'],
    ['danger', 'transparent'],
  ] as const)('is quiet and can still be read while a %s one is switched off', async (variant, fill) => {
    await render(<Button label="Add" icon="check" variant={variant} disabled onPress={jest.fn()} />);
    expect(button()).toHaveStyle({ backgroundColor: fill, opacity: 1 });
    expect(screen.getByText('Add')).toHaveStyle({ color: palettes.light.textMuted });
    expect(icon()).toHaveProp('tint', processColor(palettes.light.textMuted));
  });

  // A screen may switch a button off for as long as its work runs. It is busy then, and that is what it looks like.
  it.each([
    ['primary', palettes.light.primary, palettes.light.onPrimary],
    ['secondary', palettes.light.primarySoft, palettes.light.primary],
    ['destructive', palettes.light.danger, palettes.light.onPrimary],
    ['plain', 'transparent', palettes.light.primary],
    ['danger', 'transparent', palettes.light.danger],
  ] as const)('keeps its colours while a %s one is busy, with a spinner in place of the icon', async (variant, fill, ink) => {
    for (const disabled of [false, true]) {
      await render(<Button label="Add" icon="check" variant={variant} busy disabled={disabled} onPress={jest.fn()} />);
      expect(button()).toHaveStyle({ backgroundColor: fill, opacity: 1 });
      expect(screen.getByText('Add')).toHaveStyle({ color: ink });
      expect(spinner()).toHaveProp('color', ink);
      expect(icon()).toBeUndefined();
    }
  });

  // The press that started the work counts as a finger on the button for a moment longer.
  it.each(['disabled', 'busy'] as const)('does not give in to a finger once it is %s', async (state) => {
    const { rerender } = await render(<Button label="Add" onPress={jest.fn()} />);
    await fireEvent(button(), 'responderGrant', { persist: () => undefined, nativeEvent: {} });
    expect(button()).toHaveStyle({ opacity: 0.85, transform: [{ scale: 0.985 }] });
    await rerender(<Button label="Add" onPress={jest.fn()} {...{ [state]: true }} />);
    expect(button()).toHaveStyle({ opacity: 1, transform: [{ scale: 1 }] });
  });
});

describe('IconButton', () => {
  it('is named by its label, because the icon says nothing', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="close" label="Close" onPress={onPress} />);
    await press('Close');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getAllByLabelText(/./)).toHaveLength(1);
  });

  it('ignores presses while disabled, and says that it is disabled', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="trash" label="Remove Rice" disabled onPress={onPress} />);
    await press('Remove Rice');
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Remove Rice' })).toBeDisabled();
  });

  it('shows a spinner in place of its icon while it is busy, and does not look switched off', async () => {
    const onPress = jest.fn();
    await render(<IconButton icon="image" label="Import" busy tint="#FFFFFF" onPress={onPress} />);
    await press('Import');
    expect(onPress).not.toHaveBeenCalled();
    const button = () => screen.getByRole('button', { name: 'Import' });
    expect(button()).toBeBusy();
    expect(button()).toBeDisabled();
    expect(button()).toHaveStyle({ opacity: 1 });
    expect(pictures()).toMatchObject([{ type: 'ActivityIndicator', props: { color: '#FFFFFF' } }]);

    await screen.rerender(<IconButton icon="image" label="Import" tint="#FFFFFF" onPress={onPress} />);
    expect(button()).toBeEnabled();
    expect(pictures()).toMatchObject([{ type: SYMBOL, props: { tintColor: '#FFFFFF' } }]);
  });
});

describe('Icon', () => {
  // On Android an icon is one character of a font, and nothing on the screen says which one it should have been.
  it('has for Android the character that its symbol has in the font', () => {
    const table = join(dirname(require.resolve('expo-symbols/package.json')), 'build/android/symbols.json');
    const characters: Record<string, number> = JSON.parse(readFileSync(table, 'utf8'));
    for (const { android, glyph } of Object.values(ICONS)) expect([android, glyph]).toEqual([android, characters[android]]);
  });

  // The tests here run as an iPhone. How Android draws an icon is in on-android.test.tsx.
  it('is a symbol of the iPhone, in the box it is given', async () => {
    await render(<Icon name="add" size={28} color="primary" />);
    expect(pictures()).toMatchObject([{ type: SYMBOL, props: { name: 'plus', size: 28, tint: processColor(palettes.light.primary) } }]);
    expect(screen.root).toHaveStyle({ width: 28, height: 28 });
  });
});

describe('Chip', () => {
  it('says whether it is the chosen one when it is one of several', async () => {
    await render(
      <>
        <Chip role="radio" label="Photo" selected onPress={jest.fn()} />
        <Chip role="radio" label="Video" onPress={jest.fn()} />
      </>,
    );
    expect(screen.getByRole('radio', { name: 'Photo' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Video' })).not.toBeChecked();
  });

  it.each([true, false])('is a button with no checked state when it stands for an action, and says whether its result is there (%s)', async (selected) => {
    const onPress = jest.fn();
    await render(<Chip label="1 cup" selected={selected} onPress={onPress} />);
    await press('1 cup');
    expect(onPress).toHaveBeenCalledTimes(1);
    const { accessibilityState } = screen.getByRole('button', { name: '1 cup' }).props;
    expect(accessibilityState.checked).toBeUndefined();
    expect(accessibilityState.selected).toBe(selected);
  });

  it('is read out by its accessibility label when the visible one is a symbol', async () => {
    const onPress = jest.fn();
    await render(<Chip label="+10" accessibilityLabel="10 grams more" onPress={onPress} />);
    expect(screen.getByText('+10')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: '+10' })).toBeNull();
    await press('10 grams more');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores presses while disabled, and says that it is disabled', async () => {
    const onPress = jest.fn();
    await render(<Chip role="radio" label="Video" disabled onPress={onPress} />);
    await press('Video', 'radio');
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Video' })).toBeDisabled();
  });
});

const MEALS = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
] as const;

describe('Choice', () => {
  it('is a radio group named by the question written above it', async () => {
    await render(<Choice label="Which meal?" options={MEALS} value="lunch" onChange={jest.fn()} />);
    // A group is not something a screen reader stops on, so it is found by its label and not by its role.
    const group = screen.getByLabelText('Which meal?');
    expect(group).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.getByText('Which meal?')).toBeOnTheScreen();
    expect(within(group).getAllByRole('radio')).toHaveLength(MEALS.length);
    expect(within(group).getByRole('radio', { name: 'Lunch' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Dinner' })).not.toBeChecked();
  });

  it('reports the value of the option that is picked', async () => {
    const onChange = jest.fn();
    await render(<Choice label="Which meal?" options={MEALS} value="lunch" onChange={onChange} />);
    await press('Dinner', 'radio');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('dinner');
  });

  it('has nothing picked while there is no value', async () => {
    await render(<Choice label="Which meal?" options={MEALS} value={undefined} onChange={jest.fn()} />);
    expect(screen.getAllByRole('radio', { checked: false })).toHaveLength(MEALS.length);
  });
});

const PERIODS = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;

describe('Segmented', () => {
  it('is a radio group whose label is spoken and not shown', async () => {
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    const group = screen.getByLabelText('Period');
    expect(group).toHaveProp('accessibilityRole', 'radiogroup');
    expect(screen.queryByText('Period')).toBeNull();
    expect(within(group).getByRole('radio', { name: 'Week' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Month' })).not.toBeChecked();
  });

  it('switches to the option that is pressed', async () => {
    const onChange = jest.fn();
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={onChange} />);
    await press('Month', 'radio');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('month');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the selected option is pressed again', async () => {
    const onChange = jest.fn();
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={onChange} />);
    await press('Week', 'radio');
    expect(onChange).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it('ignores presses while disabled, and says so for every option', async () => {
    const onChange = jest.fn();
    await render(<Segmented label="Period" options={PERIODS} value="week" disabled onChange={onChange} />);
    await press('Month', 'radio');
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getAllByRole('radio', { disabled: true })).toHaveLength(PERIODS.length);
  });

  // The fill of the chosen option is close to the track, so it has an edge too. The colours are part of the test
  // because theme.test.ts checks the contrast of this edge with exactly this fill and this track.
  it('marks the chosen option with an edge, which the others have without showing it', async () => {
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    const chosen = screen.getByRole('radio', { name: 'Week' });
    expect(screen.getByLabelText('Period')).toHaveStyle({ backgroundColor: palettes.light.sunken });
    expect(chosen).toHaveStyle({ backgroundColor: palettes.light.surface, borderColor: palettes.light.outline });
    expect(edgeOf(chosen).width).toBeGreaterThanOrEqual(1);
    // As wide as the one that shows, so the words stay where they are when the choice moves.
    expect(edgeOf(screen.getByRole('radio', { name: 'Month' }))).toEqual({ width: edgeOf(chosen).width, colour: 'transparent' });
  });

  // A shadow would run out from under the track on one side only.
  it('lies flat', async () => {
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    const { boxShadow }: ViewStyle = StyleSheet.flatten<ViewStyle>(screen.getByRole('radio', { name: 'Week' }).props.style) ?? {};
    expect(boxShadow).toBeUndefined();
  });

  // A long option only just fits half of a phone. The edge takes its room from the space beside the words, so they
  // wrap no sooner than they would without it.
  it('leaves the words of an option as much room as they have without the edge', async () => {
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    for (const option of screen.getAllByRole('radio')) {
      const { paddingHorizontal }: ViewStyle = StyleSheet.flatten<ViewStyle>(option.props.style) ?? {};
      expect(Number(paddingHorizontal) + Number(edgeOf(option).width)).toBe(space.md);
    }
  });

  // On a small phone or in large text a long option takes two lines. Ends that are a full half circle would cut into them.
  it('keeps the words of an option in its middle, and clear of its corners when they take two lines', async () => {
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    const track = styleOf(screen.getByLabelText('Period'));
    for (const option of screen.getAllByRole('radio')) {
      const { minHeight, borderRadius, paddingVertical } = styleOf(option);
      expect(borderRadius).toBe(Number(minHeight) / 2);
      expect(Number(paddingVertical)).toBeGreaterThan(0);
      // The two edges run side by side around the corner.
      expect(track.borderRadius).toBe(Number(borderRadius) + Number(track.padding));
      expect(within(option).getByText(/./)).toHaveStyle({ textAlign: 'center' });
    }
  });
});

describe('Field', () => {
  it('is found by its label and passes on what is typed', async () => {
    const onChangeText = jest.fn();
    await render(<Field label="Name" value="" onChangeText={onChangeText} />);
    expect(screen.getByText('Name')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Lentil soup');
    expect(onChangeText).toHaveBeenCalledWith('Lentil soup');
  });

  it('shows a hint and reads it out with the field', async () => {
    await render(<Field label="Calories (kcal)" hint="For the whole portion" />);
    expect(screen.getByText('For the whole portion')).toBeOnTheScreen();
    expect(screen.getByLabelText('Calories (kcal)')).toHaveProp('accessibilityHint', 'For the whole portion');
  });

  it('shows an error in place of the hint', async () => {
    await render(<Field label="How old are you?" hint="Platewise is made for adults" error="Enter your age in years" />);
    expect(screen.getByText('Enter your age in years')).toBeOnTheScreen();
    expect(screen.queryByText('Platewise is made for adults')).toBeNull();
    expect(screen.getByLabelText('How old are you?')).toHaveProp('accessibilityHint', 'Enter your age in years');
  });

  it('keeps its label for screen readers when the label is not shown', async () => {
    await render(<Field label="Search foods" labelHidden leading="search" placeholder="Banana, oat milk" />);
    expect(screen.queryByText('Search foods')).toBeNull();
    expect(screen.getByLabelText('Search foods')).toBeOnTheScreen();
    // The icon in front is decoration, so the field is the only thing here with a name.
    expect(screen.getAllByLabelText(/./)).toHaveLength(1);
  });

  it('still tells the caller about focus and blur', async () => {
    const onFocus = jest.fn();
    const onBlur = jest.fn();
    await render(<Field label="Name" onFocus={onFocus} onBlur={onBlur} />);
    const event = { nativeEvent: { target: 1 } };

    await fireEvent(screen.getByLabelText('Name'), 'focus', event);
    expect(onFocus).toHaveBeenCalledWith(event);
    expect(onBlur).not.toHaveBeenCalled();

    await fireEvent(screen.getByLabelText('Name'), 'blur', event);
    expect(onBlur).toHaveBeenCalledWith(event);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });
});

describe('Field with a button to empty it', () => {
  it('offers the button while the field holds text', async () => {
    const onClear = jest.fn();
    await render(<Field label="Search foods" value="ban" onClear={onClear} />);
    await press('Clear Search foods');
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['is empty', <Field key="empty" label="Search foods" value="" onClear={jest.fn()} />],
    ['cannot be emptied this way', <Field key="plain" label="Search foods" value="ban" />],
  ])('has no such button when the field %s', async (_case, field) => {
    await render(field);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Field with a problem', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  it('says the problem at once, and once', async () => {
    const { rerender } = await render(<Field label="Calories (kcal)" value="abc" />);
    expect(announce).not.toHaveBeenCalled();

    await rerender(<Field label="Calories (kcal)" value="abc" error="Please enter a number" />);
    await rerender(<Field label="Calories (kcal)" value="abcd" error="Please enter a number" />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Please enter a number');
  });

  it('says nothing about a hint', async () => {
    await render(<Field label="Calories (kcal)" hint="For the whole portion" />);
    expect(announce).not.toHaveBeenCalled();
  });
});

describe('the box of a Field', () => {
  /** The box around the text input, which carries the fill. */
  const box = () => screen.getByLabelText('Name').parent as TestInstance;

  // `sunken` is what a button is filled with that is switched off, and an empty field would look switched off as well.
  it.each([
    ['on the page', <Field key="page" label="Name" />],
    [
      'on a card',
      <Card key="card">
        <Field label="Name" />
      </Card>,
    ],
  ])('is filled like a card and has an edge that can be seen, %s', async (_place, field) => {
    await render(field);
    expect(box()).toHaveStyle({ backgroundColor: palettes.light.surface, borderColor: palettes.light.outline });
  });

  it('has a ring around it while it is typed in', async () => {
    await render(<Field label="Name" />);
    await fireEvent(screen.getByLabelText('Name'), 'focus', { nativeEvent: { target: 1 } });
    expect(box()).toHaveStyle({ borderColor: palettes.light.primary });
    const { boxShadow }: ViewStyle = StyleSheet.flatten<ViewStyle>(box().props.style) ?? {};
    expect(drawnShadows(boxShadow)).toEqual([
      { offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 3, color: processColor(palettes.light.primarySoft) },
    ]);
  });
});

describe('Field with a button for the words in it', () => {
  const send = (state: { disabled?: boolean; busy?: boolean } = {}) => {
    const onPress = jest.fn();
    return { onPress, field: <Field label="Message" value="Hello" action={{ icon: 'send', label: 'Send', onPress, ...state }} /> };
  };
  const button = () => screen.getByRole('button', { name: 'Send' });

  it('passes a press on, with a haptic tap', async () => {
    const { field, onPress } = send();
    await render(field);
    await press('Send');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(button()).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(pictures()).toMatchObject([{ type: SYMBOL, props: { tint: processColor(palettes.light.onPrimary) } }]);
  });

  it('is quiet and takes no presses while there is nothing to do', async () => {
    const { field, onPress } = send({ disabled: true });
    await render(field);
    await press('Send');
    expect(onPress).not.toHaveBeenCalled();
    expect(button()).toBeDisabled();
    expect(button()).toHaveStyle({ backgroundColor: palettes.light.sunken, opacity: 1 });
    expect(pictures()).toMatchObject([{ type: SYMBOL, props: { tint: processColor(palettes.light.textMuted) } }]);
  });

  // The screen switches it off as well while its work runs.
  it('shows a spinner while it is busy, and does not look switched off', async () => {
    const { field, onPress } = send({ busy: true, disabled: true });
    await render(field);
    await press('Send');
    expect(onPress).not.toHaveBeenCalled();
    expect(button()).toBeBusy();
    expect(button()).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(pictures()).toMatchObject([{ type: 'ActivityIndicator', props: { color: palettes.light.onPrimary } }]);
  });

  it('is large enough for a finger', async () => {
    await render(send().field);
    const { width, height }: ViewStyle = StyleSheet.flatten<ViewStyle>(button().props.style) ?? {};
    const { hitSlop } = button().props;
    expect(Math.min(Number(width), Number(height)) + 2 * hitSlop).toBeGreaterThanOrEqual(TOUCH);
  });
});

/** As on the review screen: the number lives in the parent, and controls beside the field change it too. */
function Amount({ start, onChange }: { start: number; onChange?: (grams: number) => void }) {
  const [grams, setGrams] = useState(start);
  return (
    <>
      <NumberField
        label="Amount (g)"
        value={grams}
        onChange={(next) => {
          onChange?.(next);
          setGrams(next);
        }}
      />
      <Chip label="+10" accessibilityLabel="10 grams more" onPress={() => setGrams(grams + 10)} />
      <Chip label="−10" accessibilityLabel="10 grams less" onPress={() => setGrams(grams - 10)} />
    </>
  );
}

const amount = () => screen.getByLabelText('Amount (g)');

describe('NumberField', () => {
  it('reads a decimal comma', async () => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await fireEvent.changeText(amount(), '12,5');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(12.5);
  });

  it.each(['abc', '', '.', '-', '1e3', '12 g'])('does not report %j, which is not a number', async (text) => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await fireEvent.changeText(amount(), text);
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['12,', '12,50', '012', '.5'])('leaves %j on screen as it was typed', async (text) => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), text);
    expect(amount()).toHaveDisplayValue(text);
  });

  it('lets the field be emptied without putting the old number back', async () => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), '');
    expect(amount()).toHaveDisplayValue('');
  });

  it('shows a new value that comes from outside', async () => {
    await render(<NumberField label="Amount (g)" value={100} onChange={jest.fn()} />);
    expect(amount()).toHaveDisplayValue('100');
    await screen.rerender(<NumberField label="Amount (g)" value={150} onChange={jest.fn()} />);
    expect(amount()).toHaveDisplayValue('150');
  });

  it.each([
    ['12,5', '22.5'],
    ['', '110'],
  ])('replaces %j, as it was typed, with the number when the value changes from outside', async (typed, shown) => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), typed);
    await press('10 grams more');
    expect(amount()).toHaveDisplayValue(shown);
  });

  // What was typed is over once the value changes for another reason. It used to come back when the value returned.
  it('does not bring an emptied field back when the value returns to the old number', async () => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), '');
    await press('10 grams more');
    await press('10 grams less');
    expect(amount()).toHaveDisplayValue('100');
  });

  it.each([
    ['12,50', '12.5'],
    ['', '100'],
    ['abc', '100'],
  ])('shows the plain number again once the field with %j in it is left', async (typed, shown) => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), typed);
    await fireEvent(amount(), 'blur');
    expect(amount()).toHaveDisplayValue(shown);
  });

  it.each([
    [33.333, '33.3'],
    [149.96, '150'],
    [0, '0'],
  ])('writes %d from outside as %s, to one decimal at most', async (value, shown) => {
    await render(<NumberField label="Amount (g)" value={value} onChange={jest.fn()} />);
    expect(amount()).toHaveDisplayValue(shown);
  });
});

// Every key is stored at once, so the 1.23 on the way to “1,234” is too. With the last key the field has to ask, and to take that back.
describe('NumberField with a text it cannot use', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  const WHICH = 'Enter 1234 or 1,23';
  const NO_NUMBER = 'Please enter a number';

  /** One key after the other, as on a phone. */
  const typeKeys = async (text: string) => {
    for (let length = 1; length <= text.length; length += 1) await fireEvent.changeText(amount(), text.slice(0, length));
  };

  it('asks which number is meant, where every other problem of a field is told', async () => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await typeKeys('1,234');
    expect(onChange.mock.calls).toEqual([[1], [1], [1.2], [1.23], [100]]);
    expect(amount()).toHaveDisplayValue('1,234');
    expect(screen.getByText(WHICH)).toHaveStyle({ color: palettes.light.danger });
    expect(amount()).toHaveProp('accessibilityHint', WHICH);
    expect(announce.mock.calls).toEqual([[WHICH]]);
  });

  it.each([
    ['1234', 1234],
    ['1,23', 1.23],
  ])('takes %s for an answer', async (answer, value) => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await typeKeys('1,234');
    await fireEvent.changeText(amount(), answer);
    expect(onChange).toHaveBeenLastCalledWith(value);
    expect(screen.queryByText(/enter/i)).toBeNull();
  });

  // It would otherwise show 1.2 by then, as if that had been typed, and say nothing.
  it.each([
    ['1,234', WHICH],
    ['1,234.5', NO_NUMBER],
  ])('goes on asking about “%s” when it is left', async (text, message) => {
    await render(<Amount start={100} />);
    await typeKeys(text);
    await fireEvent(amount(), 'blur');
    expect(amount()).toHaveDisplayValue(text);
    expect(screen.getByText(message)).toBeOnTheScreen();
  });

  it('has nothing left to ask once the number changes from outside', async () => {
    await render(<Amount start={100} />);
    await typeKeys('1,234');
    await fireEvent(amount(), 'blur');
    await press('10 grams more');
    expect(amount()).toHaveDisplayValue('110');
    expect(screen.queryByText(WHICH)).toBeNull();
  });

  it('goes back to the number from before the typing also when one unclear text follows another', async () => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await typeKeys('1,234');
    await fireEvent(amount(), 'blur');
    await fireEvent.changeText(amount(), '1,23');
    await fireEvent.changeText(amount(), '1,235');
    expect(onChange).toHaveBeenLastCalledWith(100);
  });

  it('leaves the number alone when the unclear one comes in one piece, as from the clipboard', async () => {
    const onChange = jest.fn();
    await render(<Amount start={100} onChange={onChange} />);
    await fireEvent.changeText(amount(), '1,234');
    expect(screen.getByText(WHICH)).toBeOnTheScreen();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['', '1,', '12.', '.', ','])('says nothing about %j, which may still become a number', async (text) => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), text);
    expect(screen.queryByText(/enter/i)).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });

  it('asks for a number in place of letters, and shows the one it has once it is left', async () => {
    await render(<Amount start={100} />);
    await fireEvent.changeText(amount(), 'abc');
    expect(screen.getByText(NO_NUMBER)).toBeOnTheScreen();
    await fireEvent(amount(), 'blur');
    expect(amount()).toHaveDisplayValue('100');
    expect(screen.queryByText(NO_NUMBER)).toBeNull();
  });
});

describe('NumberField as a field', () => {
  // Android selects the text once more the next time the field is laid out. With 150 typed over 100 that came after the 1,
  // and the 5 took its place: 50 g in the diary, and nothing on the screen to notice it by.
  it('selects its number for somebody who comes to it, and never again while they type', async () => {
    await render(<NumberField label="Amount (g)" value={100} onChange={jest.fn()} />);
    const field = screen.getByLabelText('Amount (g)');
    expect(field).toHaveProp('selectTextOnFocus', true);
    await fireEvent(field, 'focus');
    expect(field).toHaveProp('selectTextOnFocus', false);
    await fireEvent.changeText(field, '1');
    expect(field).toHaveProp('selectTextOnFocus', false);
    await fireEvent(field, 'blur');
    expect(field).toHaveProp('selectTextOnFocus', true);
  });

  it('shows a problem like any other field', async () => {
    await render(<NumberField label="Amount (g)" value={0} onChange={jest.fn()} error="Enter an amount above 0" />);
    expect(screen.getByText('Enter an amount above 0')).toBeOnTheScreen();
  });

  it('can keep its label for screen readers only', async () => {
    await render(<NumberField label="Amount (g)" labelHidden value={120} onChange={jest.fn()} />);
    expect(screen.queryByText('Amount (g)')).toBeNull();
    expect(amount()).toHaveDisplayValue('120');
  });
});

describe('ToggleRow', () => {
  it('is a switch named by its title, with the detail as its hint', async () => {
    await render(<ToggleRow title="Hide numbers" detail="Keep a food diary without calories and macros." value onChange={jest.fn()} />);
    const toggle = screen.getByRole('switch', { name: 'Hide numbers' });
    expect(toggle).toBeChecked();
    expect(toggle).toHaveProp('accessibilityHint', 'Keep a food diary without calories and macros.');
    expect(screen.getByText('Hide numbers')).toBeOnTheScreen();
    expect(screen.getByText('Keep a food diary without calories and macros.')).toBeOnTheScreen();
  });

  it.each([true, false])('reports %s when the row is pressed to switch to that', async (next) => {
    const onChange = jest.fn();
    await render(<ToggleRow title="Hide numbers" value={!next} onChange={onChange} />);
    await fireEvent.press(screen.getByRole('switch', { name: 'Hide numbers' }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(next);
  });

  it.each([true, false])('reports %s when the control itself is moved to that', async (next) => {
    const onChange = jest.fn();
    await render(<ToggleRow title="Hide numbers" value={!next} onChange={onChange} />);
    // The control is hidden from screen readers, which have the row. A finger can still move it.
    const [, control] = screen.getAllByRole('switch', { includeHiddenElements: true });
    await fireEvent(control as TestInstance, 'valueChange', next);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(next);
  });

  it('is one switch to a screen reader: the control inside the row is not a second one', async () => {
    await render(<ToggleRow title="Hide numbers" value={false} onChange={jest.fn()} />);
    expect(screen.getAllByRole('switch')).toHaveLength(1);
  });
});

describe('the switch of a ToggleRow', () => {
  afterEach(() => {
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  // The colours are part of the test because theme.test.ts checks the contrast of exactly these pairs.
  it.each([
    ['on', 'light', true],
    ['off', 'light', false],
    ['on', 'dark', true],
    ['off', 'dark', false],
  ] as const)('has the same light thumb when it is %s in the %s, and a track that is deep enough for it', async (_state, scheme, value) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    await render(<ToggleRow title="Hide numbers" value={value} onChange={jest.fn()} />);
    const [, control] = screen.getAllByRole('switch', { includeHiddenElements: true });
    const { switchThumb, switchOn, outline } = palettes[scheme];
    expect(control).toHaveProp('thumbTintColor', switchThumb);
    // The phone is given both tracks and takes the one for the state it is in.
    expect(control).toHaveProp('onTintColor', switchOn);
    expect(control).toHaveProp('tintColor', outline);
  });
});

describe('ListRow', () => {
  it.each([
    ['Rice, about 150 g, 195 kcal', { title: 'Rice', detail: 'about 150 g', value: '195 kcal' }],
    ['Rice, about 150 g', { title: 'Rice', detail: 'about 150 g' }],
    ['Rice, 195 kcal', { title: 'Rice', detail: '', value: '195 kcal' }],
    ['Rice', { title: 'Rice' }],
  ])('is one button read out as "%s"', async (label, texts) => {
    const onPress = jest.fn();
    await render(<ListRow {...texts} chevron onPress={onPress} />);
    await press(label);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getAllByLabelText(/./)).toHaveLength(1);
  });

  it('passes on a hint about what a press does', async () => {
    await render(<ListRow title="Open Food Facts" accessibilityHint="Opens in your browser" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Open Food Facts' })).toHaveProp('accessibilityHint', 'Opens in your browser');
  });

  it('puts its value below the title where both do not fit on one line, and breaks no word for it', async () => {
    await render(<ListRow title="Daily target" detail="Set by you" value="2,000 kcal" onPress={jest.fn()} />);
    const words = screen.getByText('Daily target').parent!;
    expect(screen.getByText('2,000 kcal').parent).toBe(words.parent);
    expect(goesBelowWhereItDoesNotFit(words)).toBe(true);
    // On a line of its own it stands where the title begins.
    expect(styleOf(words.parent!).justifyContent).toBeUndefined();
    expect(styleOf(screen.getByText('2,000 kcal')).textAlign).toBeUndefined();
  });
});

/**
 * What a list card draws, top to bottom. A line is the upper edge of the row below it. As a view of its own, as thin as a line
 * is, the phone may round it away.
 */
async function drawnIn(card: ReactElement): Promise<('row' | 'line')[]> {
  await render(card);
  return (screen.root!.children as TestInstance[]).flatMap((row) => {
    expect(row).toContainElement(row.queryAll(({ props }) => props.accessibilityRole !== undefined)[0]!);
    const { borderTopWidth, borderColor } = styleOf(row);
    if (borderTopWidth === undefined) return ['row'];
    expect([borderTopWidth, borderColor]).toEqual([StyleSheet.hairlineWidth, palettes.light.border]);
    return ['line', 'row'];
  });
}

describe('ListCard', () => {
  it.each([
    [1, ['row']],
    [2, ['row', 'line', 'row']],
    [3, ['row', 'line', 'row', 'line', 'row']],
  ])('draws a line between each two of %d rows, and none around them', async (count, expected) => {
    const titles = ['Daily target', 'Export diary', 'Privacy'].slice(0, count);
    const card = (
      <ListCard>
        {titles.map((title) => (
          <ListRow key={title} title={title} onPress={jest.fn()} />
        ))}
      </ListCard>
    );
    expect(await drawnIn(card)).toEqual(expected);
  });

  it('skips rows that are left out, without a stray line', async () => {
    const card = (
      <ListCard>
        {null}
        <ListRow title="Export diary" onPress={jest.fn()} />
        {false}
        {undefined}
        <ListRow title="Privacy" onPress={jest.fn()} />
        {null}
      </ListCard>
    );
    expect(await drawnIn(card)).toEqual(['row', 'line', 'row']);
  });

  it('treats rows of another kind and rows from a list like any other', async () => {
    const card = (
      <ListCard>
        <ToggleRow title="Hide numbers" value={false} onChange={jest.fn()} />
        {['Export diary', 'Privacy'].map((title) => (
          <ListRow key={title} title={title} onPress={jest.fn()} />
        ))}
      </ListCard>
    );
    expect(await drawnIn(card)).toEqual(['row', 'line', 'row', 'line', 'row']);
  });
});

describe('Divider', () => {
  it('is the edge of something higher than the line, which no phone rounds away, and takes up no more room than the line', async () => {
    await render(<Divider />);
    const { height, marginBottom, borderTopWidth, borderColor } = styleOf(screen.root!);
    expect([borderTopWidth, borderColor]).toEqual([StyleSheet.hairlineWidth, palettes.light.border]);
    expect(Number(height)).toBeGreaterThanOrEqual(1);
    expect(Number(height) + Number(marginBottom)).toBeCloseTo(StyleSheet.hairlineWidth);
  });
});

describe('EmptyState', () => {
  it('says what is missing under a heading and offers the way forward', async () => {
    const onPress = jest.fn();
    await render(
      <EmptyState icon="diary" title="Nothing logged yet" text="Your first meal takes a few seconds.">
        <Button label="Log food" onPress={onPress} />
      </EmptyState>,
    );
    expect(screen.getByRole('header', { name: 'Nothing logged yet' })).toBeOnTheScreen();
    expect(screen.getByText('Your first meal takes a few seconds.')).toBeOnTheScreen();
    await press('Log food');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Notice', () => {
  // The background is part of the test because theme.test.ts checks the contrast of exactly these pairs.
  it.each([
    ['info', 'primarySoft'],
    ['neutral', 'sunken'],
    ['danger', 'dangerSoft'],
  ] as const)('shows its message as a %s notice on %s', async (tone, background) => {
    await render(
      <Notice tone={tone} icon="info">
        <AppText>You are offline. Search still works.</AppText>
      </Notice>,
    );
    expect(screen.getByText('You are offline. Search still works.')).toBeOnTheScreen();
    expect(screen.root).toHaveStyle({ backgroundColor: palettes.light[background] });
    // The icon repeats the tone and has nothing of its own to say.
    expect(screen.queryAllByLabelText(/./)).toHaveLength(0);
  });

  // The words grow with the text size of the phone, and the icon does not. So it stands in the middle of a line of text that has
  // no words, and that line is level with the first one of the notice.
  it.each([
    ['its icon', { icon: 'info' }],
    ['a spinner', { busy: true }],
  ] as const)('has %s in the middle of its first line at every text size', async (_what, mark) => {
    await render(
      <Notice {...mark}>
        <AppText variant="label">You are offline</AppText>
        <AppText variant="small">Search still works.</AppText>
      </Notice>,
    );
    expect(screen.root).toHaveStyle({ alignItems: 'baseline' });
    const [front] = screen.root!.children as TestInstance[];
    expect(front).toHaveProp('importantForAccessibility', 'no-hide-descendants');
    const [line, middle] = front!.children as TestInstance[];
    const { fontSize, lineHeight, fontFamily } = styleOf(screen.getByText('You are offline'));
    expect(styleOf(line!)).toMatchObject({ fontSize, lineHeight, fontFamily });
    expect(String(line!.props.children).trim()).toBe('');
    expect(middle).toHaveStyle({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' });
    expect(middle!.queryAll(({ type }) => type === SYMBOL || type === 'ActivityIndicator')).toHaveLength(1);
  });

  it('has nothing in front of its words without an icon', async () => {
    await render(
      <Notice>
        <AppText variant="label">You are offline</AppText>
      </Notice>,
    );
    expect(screen.root!.children).toHaveLength(1);
  });
});

describe('Badge', () => {
  // As for the notice: these are the pairs of colours whose contrast theme.test.ts checks.
  it.each([
    ['neutral', 'textMuted', 'sunken'],
    ['primary', 'primary', 'primarySoft'],
  ] as const)('writes its word as a %s badge in %s on %s', async (tone, ink, paper) => {
    await render(<Badge label="Estimate" tone={tone} />);
    expect(screen.getByText('Estimate')).toHaveStyle({ color: palettes.light[ink] });
    expect(screen.root).toHaveStyle({ backgroundColor: palettes.light[paper] });
  });
});

/** The outermost view of a screen on a phone with these edges, and the part of it that scrolls. In the app the router says how wide they are. */
async function screenOnPhone(edges: Partial<EdgeInsets>, props: Partial<ComponentProps<typeof Screen>>) {
  const insets = { top: 0, right: 0, bottom: 0, left: 0, ...edges };
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 411, height: 914 }, insets }}>
      <Screen {...props}>
        <AppText>The last line</AppText>
      </Screen>
    </SafeAreaProvider>,
  );
  let page = screen.getByText('The last line');
  while (page.parent!.type !== 'RNCSafeAreaProvider') page = page.parent!;
  const [scroller] = page.queryAll((view) => view.props.contentContainerStyle !== undefined);
  return { page, scroller: scroller! };
}

// The upper edge of a phone belongs to its clock. A view that asks the phone for the height of that itself gets the answer after it
// was drawn once, and the page then drops by it.
describe('Screen at the upper edge of the phone', () => {
  it.each([
    ['clear of the clock when it has no header', { insetTop: true }, 24],
    ['clear of the clock when it is one of the tabs', { inTabs: true }, 24],
    ['right below its header when it has one', {}, 0],
  ])('stands %s, from the first time it is drawn', async (_where, props, expected) => {
    const { page } = await screenOnPhone({ top: 24 }, props);
    expect(page.type).toBe('View');
    expect(page).toHaveStyle({ paddingTop: expected });
    expect(screen.container.queryAll((view) => view.type === 'RNCSafeAreaView')).toEqual([]);
  });

  it('stays clear of the camera at the side of a phone that is held sideways', async () => {
    const { page } = await screenOnPhone({ left: 30, right: 20 }, {});
    expect(page).toHaveStyle({ paddingLeft: 30, paddingRight: 20 });
  });
});

// The lower edge of a phone belongs to its home indicator or its gesture bar.
describe('Screen at the lower edge of the phone', () => {
  const BAR = 34;

  /** Whether the page stops above the bar, and how much room there is below its last line. */
  async function lowerEdge(bottom: number, props: Partial<ComponentProps<typeof Screen>>) {
    const { page, scroller } = await screenOnPhone({ bottom }, props);
    const { paddingBottom: roomBelow } = StyleSheet.flatten<ViewStyle>(scroller.props.contentContainerStyle) ?? {};
    expect(roomBelow).toEqual(expect.any(Number));
    return { stopsAbove: bottom > 0 && styleOf(page).paddingBottom === bottom, roomBelow: roomBelow as number };
  }

  it('lets a page run on behind the bar, and its end come to stand clear of it', async () => {
    const without = await lowerEdge(0, {});
    expect(without.roomBelow).toBeGreaterThanOrEqual(space.lg);
    expect(await lowerEdge(BAR, {})).toEqual({ stopsAbove: false, roomBelow: without.roomBelow + BAR });
  });

  it('keeps a footer above the bar, and the page as it is', async () => {
    const footer = <Button label="Continue" onPress={() => undefined} />;
    const without = await lowerEdge(0, { footer });
    expect(await lowerEdge(BAR, { footer })).toEqual({ stopsAbove: true, roomBelow: without.roomBelow });
  });

  it('leaves the bar to the tab bar on the screens that have one', async () => {
    const without = await lowerEdge(0, { inTabs: true });
    expect(await lowerEdge(BAR, { inTabs: true })).toEqual({ stopsAbove: false, roomBelow: without.roomBelow });
  });
});

describe('Section', () => {
  it('names its group with a heading and shows what belongs to it', async () => {
    await render(
      <Section title="Today" trailing={<Badge label="3 meals" />}>
        <AppText>Porridge</AppText>
      </Section>,
    );
    expect(screen.getByRole('header', { name: 'Today' })).toBeOnTheScreen();
    expect(screen.getByText('3 meals')).toBeOnTheScreen();
    expect(screen.getByText('Porridge')).toBeOnTheScreen();
  });

  it('puts what stands beside its name below it where both do not fit on one line, and breaks no word for it', async () => {
    await render(
      <Section title="Breakfast" trailing={<AppText variant="value">12,345 kcal</AppText>}>
        <AppText>Porridge</AppText>
      </Section>,
    );
    const name = screen.getByText('Breakfast');
    expect(screen.getByText('12,345 kcal').parent).toBe(name.parent);
    expect(goesBelowWhereItDoesNotFit(name)).toBe(true);
  });
});

describe('ScreenTitle', () => {
  it('is the one heading of its screen, with a line below and actions beside it', async () => {
    const onPress = jest.fn();
    await render(<ScreenTitle title="Diary" subtitle="Thursday 24 December" trailing={<IconButton icon="calendar" label="Pick a day" onPress={onPress} />} />);
    expect(screen.getAllByRole('header')).toHaveLength(1);
    expect(screen.getByRole('header', { name: 'Diary' })).toBeOnTheScreen();
    expect(screen.getByText('Thursday 24 December')).toBeOnTheScreen();
    await press('Pick a day');
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('LegalNote', () => {
  const note = (onPress: () => void) => (
    <LegalNote link="Privacy policy" onPress={onPress}>
      Your diary stays on this phone.
    </LegalNote>
  );

  it('is one link, read out as the sentence with the linked words at its end', async () => {
    const onPress = jest.fn();
    await render(note(onPress));
    expect(screen.getAllByRole('link')).toHaveLength(1);
    await press('Your diary stays on this phone. Privacy policy', 'link');
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  // The underlined words are what looks like the link, so that is where a finger goes.
  it('follows the link when the underlined words are pressed', async () => {
    const onPress = jest.fn();
    await render(note(onPress));
    await fireEvent.press(screen.getByText('Privacy policy'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('ringProgress', () => {
  // A share that is not a number, or has no end, comes from a goal of zero. There is nothing to compare, so nothing is drawn.
  it.each([
    [0, 0],
    [0.25, 0.25],
    [1, 1],
    [-0.5, 0],
    [1.75, 1],
    [Number.NaN, 0],
    [Number.NEGATIVE_INFINITY, 0],
    [Number.POSITIVE_INFINITY, 0],
  ])('draws a share of %d as %d of the ring', (share, drawn) => {
    expect(ringProgress(share)).toBe(drawn);
  });
});

describe('ProgressRing', () => {
  const ring = (value: number) => (
    <ProgressRing value={value} size={96} stroke={10} color={palettes.light.heroAccent} track={palettes.light.heroTrack}>
      <AppText>40%</AppText>
    </ProgressRing>
  );
  /** The circles as react-native-svg hands them to the phone: the track first, then the arc when there is one. */
  const circles = () => screen.container.queryAll((node) => node.type === 'RNSVGCircle');

  // An arc of no length still has round ends, which would show as a dot at the top.
  it.each([0, -0.5, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY])('draws the track alone for a share of %d', async (value) => {
    await render(ring(value));
    expect(circles()).toHaveLength(1);
  });

  it.each([0.25, 1, 1.75, 400])('draws an arc for a share of %d that stops at the full circle', async (value) => {
    await render(ring(value));
    expect(circles()).toHaveLength(2);
    const [drawn, whole] = circles()[1]?.props.strokeDasharray as [number, number];
    expect(drawn / whole).toBeCloseTo(ringProgress(value));
  });

  it('is decoration: a screen reader skips it and what is written inside', async () => {
    await render(ring(0.4));
    expect(screen.root).toHaveProp('accessibilityElementsHidden', true);
    expect(screen.root).toHaveProp('importantForAccessibility', 'no-hide-descendants');
    expect(screen.queryByText('40%')).toBeNull();
    expect(screen.getByText('40%', { includeHiddenElements: true })).toBeOnTheScreen();
  });
});

/** How much of its track the bar fills, as it tells the phone. */
async function fillOf(value: number) {
  await render(<ProgressBar value={value} color={palettes.light.primary} />);
  const [fill] = screen.container.queryAll(() => true, { matchDeepestOnly: true });
  const { width, minWidth } = StyleSheet.flatten<ViewStyle>(fill?.props.style) ?? {};
  return { width, minWidth };
}

describe('ProgressBar', () => {
  // The ring of a day and the bars below it show shares of the same goals, so they have to agree on every number.
  const fillsLikeTheRing = async (share: number) => {
    expect(await fillOf(share)).toHaveProperty('width', `${ringProgress(share) * 100}%`);
  };

  // A share that is not a number, or has no end, draws nothing in both: the target screen divides by what the user typed.
  it.each([0, 0.25, 1, -0.5, 1.75, Number.NEGATIVE_INFINITY, Number.NaN, Number.POSITIVE_INFINITY])(
    'fills as much as the ring for a share of %d',
    fillsLikeTheRing,
  );

  it('shows the smallest share as a dot, and none as nothing', async () => {
    expect(await fillOf(0.001)).toEqual({ width: '0.1%', minWidth: 6 });
    expect(await fillOf(0)).toEqual({ width: '0%', minWidth: undefined });
  });

  it('is decoration: a screen reader skips it', async () => {
    await render(<ProgressBar value={0.4} color={palettes.light.primary} />);
    expect(screen.root).toHaveProp('accessibilityElementsHidden', true);
    expect(screen.root).toHaveProp('importantForAccessibility', 'no-hide-descendants');
  });

  // Where a bar ends is what shows the amount, so theme.test.ts checks the contrast of the bars with this track.
  it('lies on a track of the colour for sunken things', async () => {
    await render(<ProgressBar value={0.4} color={palettes.light.carbs} />);
    expect(screen.root).toHaveStyle({ backgroundColor: palettes.light.sunken });
  });
});

describe('AppText', () => {
  it.each(['display', 'title', 'heading', 'overline'] as const)('is a heading in the %s variant', async (variant) => {
    await render(<AppText variant={variant}>Today</AppText>);
    expect(screen.getByRole('header', { name: 'Today' })).toBeOnTheScreen();
  });

  it.each(['body', 'label', 'value', 'small', 'hero'] as const)('is plain text in the %s variant', async (variant) => {
    await render(<AppText variant={variant}>Porridge</AppText>);
    expect(screen.getByText('Porridge')).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
  });

  const largestScale = (text: string): number => screen.getByText(text).props.maxFontSizeMultiplier;

  it.each(['display', 'hero', 'title'] as const)('lets large %s type grow, but less than body text', async (variant) => {
    await render(
      <>
        <AppText variant={variant}>Large</AppText>
        <AppText>Body</AppText>
      </>,
    );
    expect(largestScale('Large')).toBeGreaterThan(1);
    expect(largestScale('Large')).toBeLessThan(largestScale('Body'));
  });

  it('lets body text grow to twice its size at least', async () => {
    await render(<AppText>Body</AppText>);
    expect(largestScale('Body')).toBeGreaterThanOrEqual(2);
  });

  it('is enlarged by an iPhone itself, which stops the lines with the letters', async () => {
    // In a test a phone is set to twice the ordinary text size, unless the test says otherwise.
    expect(Dimensions.get('window').fontScale).toBe(2);
    await render(<AppText variant="title">Today</AppText>);
    expect(screen.getByText('Today')).toHaveStyle({ fontSize: 32, lineHeight: 38 });
    expect(screen.getByText('Today')).toHaveProp('allowFontScaling', true);
  });

  it('leaves the role and the limit to a caller that sets them', async () => {
    await render(
      <AppText accessibilityRole="link" maxFontSizeMultiplier={1.2}>
        Privacy policy
      </AppText>,
    );
    expect(screen.getByRole('link', { name: 'Privacy policy' })).toHaveProp('maxFontSizeMultiplier', 1.2);
  });

  it('is drawn in the colour role it is given', async () => {
    await render(
      <>
        <AppText>Saved</AppText>
        <AppText color="danger">That did not work</AppText>
      </>,
    );
    expect(screen.getByText('Saved')).toHaveStyle({ color: palettes.light.text });
    expect(screen.getByText('That did not work')).toHaveStyle({ color: palettes.light.danger });
  });
});

/** The height a finger can hit: what is drawn plus the slop above and below it. */
function touchHeight(target: TestInstance): number {
  const { height, minHeight }: ViewStyle = StyleSheet.flatten<ViewStyle>(target.props.style) ?? {};
  const slop: number | { top?: number; bottom?: number } = target.props.hitSlop ?? 0;
  const extra = typeof slop === 'number' ? slop * 2 : (slop.top ?? 0) + (slop.bottom ?? 0);
  return Number(height ?? minHeight ?? 0) + extra;
}

const TOUCHABLE: [name: string, role: 'button' | 'radio' | 'link', control: () => ReactElement][] = [
  ['a large button', 'button', () => <Button label="Add to diary" onPress={jest.fn()} />],
  ['a small button', 'button', () => <Button label="Change" size="small" onPress={jest.fn()} />],
  ['an icon button', 'button', () => <IconButton icon="close" label="Close" onPress={jest.fn()} />],
  ['a chip', 'button', () => <Chip label="Skip" onPress={jest.fn()} />],
  ['every option of a choice', 'radio', () => <Choice label="Which meal?" options={MEALS} value="lunch" onChange={jest.fn()} />],
  ['every option of a segmented control', 'radio', () => <Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />],
  ['a list row', 'button', () => <ListRow title="Privacy" onPress={jest.fn()} />],
  // Small print, but the whole note is the link, so it is as easy to hit as a button.
  ['a legal note', 'link', () => <LegalNote link="Privacy policy" onPress={jest.fn()}>Your diary stays on this phone.</LegalNote>],
];

describe('touch targets', () => {
  it.each(TOUCHABLE)('%s is tall enough for a finger', async (_name, role, control) => {
    await render(control());
    for (const target of screen.getAllByRole(role)) expect(touchHeight(target)).toBeGreaterThanOrEqual(TOUCH);
  });
});

describe('dark mode', () => {
  afterEach(() => {
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  it('takes the colours of the kit from the dark palette', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await render(<Button label="Add to diary" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Add to diary' })).toHaveStyle({ backgroundColor: palettes.dark.primary });
    expect(screen.getByText('Add to diary')).toHaveStyle({ color: palettes.dark.onPrimary });
  });

  // In the dark the chosen option has no shadow and a fill that is darker than the track. The edge is what marks it.
  it('marks the chosen option of a segmented control with an edge in the dark as well', async () => {
    jest.mocked(useColorScheme).mockReturnValue('dark');
    await render(<Segmented label="Period" options={PERIODS} value="week" onChange={jest.fn()} />);
    expect(screen.getByLabelText('Period')).toHaveStyle({ backgroundColor: palettes.dark.sunken });
    expect(screen.getByRole('radio', { name: 'Week' })).toHaveStyle({ backgroundColor: palettes.dark.surface, borderColor: palettes.dark.outline });
    expect(screen.getByRole('radio', { name: 'Month' })).toHaveStyle({ borderColor: 'transparent' });
  });
});

describe('ListRow that does work or leaves the app', () => {
  it('takes no taps while its work is running, and says that it is busy', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="Export diary" detail="A CSV file for any spreadsheet" busy onPress={onPress} />);
    const row = screen.getByRole('button', { name: 'Export diary, A CSV file for any spreadsheet' });
    await fireEvent.press(row);
    expect(onPress).not.toHaveBeenCalled();
    expect(row).toBeBusy();
    expect(row).toBeDisabled();
  });

  it('is a link when it opens a web page', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="Open Food Facts" role="link" accessibilityHint="Opens in your browser" onPress={onPress} />);
    await press('Open Food Facts', 'link');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('small print', () => {
  it('follows a section as a footnote', async () => {
    await render(
      <Section title="With AI" footnote="AI is off until you allow it.">
        <AppText>Photo or short video</AppText>
      </Section>,
    );
    expect(screen.getByText('AI is off until you allow it.')).toBeOnTheScreen();
  });

  it('closes a screen as a quiet line that is not a heading', async () => {
    await render(<SmallPrint>Platewise 0.1.0 · Estimates, not medical advice.</SmallPrint>);
    expect(screen.getByText('Platewise 0.1.0 · Estimates, not medical advice.')).toHaveStyle({ color: palettes.light.textMuted, textAlign: 'center' });
    expect(screen.queryByRole('header')).toBeNull();
  });
});

describe('Card and EmptyState', () => {
  it('tints the one card a screen wants noticed', async () => {
    await render(
      <Card tone="tint">
        <AppText>About 2,000 kcal a day</AppText>
      </Card>,
    );
    expect(screen.getByText('About 2,000 kcal a day').parent).toHaveStyle({ backgroundColor: palettes.light.primarySoft });
  });

  it('shows an empty state with a title alone', async () => {
    await render(<EmptyState icon="diary" title="Nothing to check" />);
    expect(screen.getByRole('header', { name: 'Nothing to check' })).toBeOnTheScreen();
  });
});

describe('AppText for reading', () => {
  it('balances the lines of a headline on both platforms', async () => {
    await render(<AppText balanced>Know what is on your plate</AppText>);
    const text = screen.getByText('Know what is on your plate');
    expect(text).toHaveProp('textBreakStrategy', 'balanced');
    expect(text).toHaveProp('lineBreakStrategyIOS', 'push-out');
  });

  it('opens a paragraph with a strong sentence that is not announced as a heading', async () => {
    await render(<AppText variant="lead">Platewise gives estimates, not medical advice.</AppText>);
    expect(screen.getByText('Platewise gives estimates, not medical advice.')).toBeOnTheScreen();
    expect(screen.queryByRole('header')).toBeNull();
  });
});

describe('hints', () => {
  it('reads out what an icon button or a chip will do', async () => {
    await render(
      <>
        <IconButton icon="remove" label="10 grams less" accessibilityHint="Changes the amount" onPress={jest.fn()} />
        <Chip label="Two eggs on toast" accessibilityHint="Fills the field" onPress={jest.fn()} />
      </>,
    );
    expect(screen.getByRole('button', { name: '10 grams less' })).toHaveProp('accessibilityHint', 'Changes the amount');
    expect(screen.getByRole('button', { name: 'Two eggs on toast' })).toHaveProp('accessibilityHint', 'Fills the field');
  });
});

// The day that the diary shows comes with the meal that is being put together, and the bar steps through the days.
let services: AppServices;
beforeAll(async () => {
  ({ services } = await testServices());
});

/** The tab bar on its own, with the three tabs as a navigator hands them over. Where they lead is in navigation.test.tsx. */
function tabBar(open: 'index' | 'trends' | 'settings') {
  const routes = ['index', 'trends', 'settings'].map((name) => ({ key: `${name}-key`, name }));
  const navigator = {
    state: { index: routes.findIndex((route) => route.name === open), routes },
    emitter: { emit: () => ({ defaultPrevented: false }) },
    navigateToTab: jest.fn(),
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  return (
    <ServicesProvider services={services}>
      <DiaryDayProvider>
        <TabBar {...(navigator as unknown as BottomTabBarProps)} />
      </DiaryDayProvider>
    </ServicesProvider>
  );
}

describe('the tab bar', () => {
  afterEach(() => {
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  // The soft fill of the tab you are on is close to the bar, and its green to the grey of the other tabs. The colours are
  // part of the test because theme.test.ts checks the contrast of the edge with exactly this fill and this bar.
  it.each(['light', 'dark'] as const)('marks the tab you are on with an edge in the %s, which the other tabs have without showing it', async (scheme) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    await render(tabBar('trends'));
    const open = screen.getByRole('button', { name: 'Trends' });
    expect(open).toBeSelected();
    expect(open.parent).toHaveStyle({ backgroundColor: palettes[scheme].surface });
    expect(open).toHaveStyle({ backgroundColor: palettes[scheme].primarySoft, borderColor: palettes[scheme].primary });
    expect(edgeOf(open).width).toBeGreaterThanOrEqual(1);
    for (const name of ['Diary', 'Settings']) {
      const other = screen.getByRole('button', { name });
      expect(other).not.toBeSelected();
      // As wide as the one that shows, so nothing moves when the tab changes.
      expect(edgeOf(other)).toEqual({ width: edgeOf(open).width, colour: 'transparent' });
    }
  });

  describe('leaves room between the words and the round edge of a tab', () => {
    const WINDOW = Dimensions.get('window');
    afterEach(() => act(async () => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') })));

    /** How wide the words are in the typeface of the app, in parts of the size of their letters. */
    const WORDS = [['Diary', 2.5], ['Trends', 3.35], ['Settings', 4.01]] as const;

    // Jest lays nothing out, so this does what the phone would do with the numbers it is given.
    it.each([
      [320, 1],
      [320, 1.3],
      [320, 2],
      [360, 1],
      [360, 1.3],
      [360, 2],
      [411, 1],
      [411, 2],
    ])('on a phone %d wide with text at %d times its size', async (width, fontScale) => {
      Dimensions.set({ window: { ...WINDOW, width, fontScale }, screen: Dimensions.get('screen') });
      await render(tabBar('settings'));
      const tabs = WORDS.map(([name]) => screen.getByRole('button', { name }));
      const group = tabs[0]!.parent!;
      const bar = styleOf(group.parent!);
      const { padding, gap, borderWidth } = styleOf(group);
      const around = 2 * (Number(padding) + Number(borderWidth)) + 2 * Number(gap);
      const forTabs = width - 2 * Number(bar.paddingHorizontal) - Number(bar.gap) - Number(styleOf(screen.getByRole('button', { name: 'Log food' })).width) - around;

      const words = WORDS.map(([name, wide]) => {
        const { props } = screen.getByText(name);
        return wide * Number(styleOf(screen.getByText(name)).fontSize) * Math.min(fontScale, Number(props.maxFontSizeMultiplier));
      });
      const sum = words.reduce((all, word) => all + word, 0);
      const beside = tabs.map((tab, index) => {
        const { flex, flexGrow } = styleOf(tab);
        expect(flex ?? flexGrow).toBe(1);
        // The tabs share the bar evenly, or what is left of it once every word has its own width.
        return (flex === 1 ? forTabs / 3 - words[index]! : (forTabs - sum) / 3) / 2;
      });
      // The edge is a half circle at either end. As low as the words stand it has come in by 8 points.
      expect(Math.min(...beside)).toBeGreaterThanOrEqual(9.5);
    });

    it('with three equal tabs on an ordinary phone', async () => {
      Dimensions.set({ window: { ...WINDOW, width: 411, fontScale: 1 }, screen: Dimensions.get('screen') });
      await render(tabBar('settings'));
      for (const [name] of WORDS) expect(screen.getByRole('button', { name })).toHaveStyle({ flex: 1 });
    });
  });
});
