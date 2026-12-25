import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, type ViewStyle } from 'react-native';
import { SafeAreaProvider, type EdgeInsets, type Metrics } from 'react-native-safe-area-context';
import type { TestInstance } from 'test-renderer';
import { Button } from '@/ui/controls';
import { DialogProvider, useDialog, type DialogRequest } from '@/ui/dialog';
import { palettes, space } from '@/ui/theme';

jest.mock('expo-haptics');

/** The window of the app on a phone of today, bars included. */
const HEIGHT = 914;
const NO_BARS = { top: 0, right: 0, bottom: 0, left: 0 };

const windowOf = (height: number, insets: EdgeInsets): Metrics => ({ frame: { x: 0, y: 0, width: 411, height }, insets });

/** A screen with one button that opens the dialog under test. */
function Asker({ request }: { request: DialogRequest }) {
  const showDialog = useDialog();
  return <Button label="Ask" variant="secondary" onPress={() => showDialog(request)} />;
}

/** The dialog has to know how high the window is and how much of it the bars of the phone cover. In the app the router tells it. */
async function ask(request: DialogRequest, { height = HEIGHT, bars = NO_BARS }: { height?: number; bars?: EdgeInsets } = {}) {
  await render(
    <SafeAreaProvider testID="window" initialMetrics={windowOf(height, bars)}>
      <DialogProvider>
        <Asker request={request} />
      </DialogProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Ask' }));
}

const press = async (name: string) => fireEvent.press(await screen.findByRole('button', { name }));
const names = () => screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);

function deleteMeal() {
  const onDelete = jest.fn();
  const onCancel = jest.fn();
  const request: DialogRequest = {
    title: 'Delete this meal?',
    message: 'This cannot be undone.',
    actions: [
      { label: 'Cancel', role: 'cancel', onPress: onCancel },
      { label: 'Delete', role: 'destructive', onPress: onDelete },
    ],
  };
  return { request, onDelete, onCancel };
}

describe('a question in a dialog', () => {
  it('shows nothing until it is asked', async () => {
    await render(
      <DialogProvider>
        <Asker request={deleteMeal().request} />
      </DialogProvider>,
    );
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('shows the question, what follows from it, and the answers with the way out last', async () => {
    await ask(deleteMeal().request);
    expect(screen.getByRole('header', { name: 'Delete this meal?' })).toBeOnTheScreen();
    expect(screen.getByText('This cannot be undone.')).toBeOnTheScreen();
    // The button that opened the dialog is still in the tree below it.
    expect(names()).toEqual(['Ask', 'Delete', 'Cancel']);
  });

  it('marks the answer that removes something, and keeps the way out quiet', async () => {
    await ask(deleteMeal().request);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveStyle({ backgroundColor: palettes.light.danger });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveStyle({ backgroundColor: 'transparent' });
  });

  it('makes one answer stand out where there are two ways to go on', async () => {
    await ask({
      title: 'Apply your correction first?',
      actions: [
        { label: 'Fix it first' },
        { label: 'Save without it', role: 'alternative' },
        { label: 'Cancel', role: 'cancel' },
      ],
    });
    expect(names()).toEqual(['Ask', 'Fix it first', 'Save without it', 'Cancel']);
    expect(screen.getByRole('button', { name: 'Fix it first' })).toHaveStyle({ backgroundColor: palettes.light.primary });
    expect(screen.getByRole('button', { name: 'Save without it' })).toHaveStyle({ backgroundColor: palettes.light.primarySoft });
  });

  it('does what the chosen answer says and closes', async () => {
    const { request, onDelete, onCancel } = deleteMeal();
    await ask(request);
    await press('Delete');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('changes nothing when the way out is chosen', async () => {
    const { request, onDelete, onCancel } = deleteMeal();
    await ask(request);
    await press('Cancel');
    expect(onDelete).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('takes the back button of the phone as the way out', async () => {
    const { request, onDelete, onCancel } = deleteMeal();
    await ask(request);
    const [modal] = screen.container.queryAll((node) => typeof node.props.onRequestClose === 'function');
    await fireEvent(modal!, 'requestClose');
    expect(onDelete).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('takes a tap beside the dialog as the way out', async () => {
    const { request, onDelete, onCancel } = deleteMeal();
    await ask(request);
    await fireEvent.press(screen.getByTestId('dialog-backdrop', { includeHiddenElements: true }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Delete this meal?')).toBeNull();
  });

  it('can be asked again after it was answered', async () => {
    const { request, onDelete } = deleteMeal();
    await ask(request);
    await press('Cancel');
    await press('Ask');
    await press('Delete');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('waits on an iPhone until the question before it has faded away, which would take the new one along', async () => {
    jest.useFakeTimers();
    try {
      await ask(deleteMeal().request);
      await press('Cancel');
      await press('Ask');
      expect(screen.queryByText('Delete this meal?')).toBeNull();
      await act(async () => jest.advanceTimersByTimeAsync(500));
      expect(screen.getByText('Delete this meal?')).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('a message in a dialog', () => {
  it('has one button, which closes it', async () => {
    await ask({ title: 'Export failed', message: 'The diary could not be exported. Please try again.' });
    expect(screen.getByText('Export failed')).toBeOnTheScreen();
    expect(names()).toEqual(['Ask', 'OK']);
    await press('OK');
    expect(screen.queryByText('Export failed')).toBeNull();
  });

  it('can do without a second sentence', async () => {
    await ask({ title: 'The page could not be opened' });
    expect(screen.getByRole('header', { name: 'The page could not be opened' })).toBeOnTheScreen();
  });
});

/** The question with the most answers in the app. */
function unfinishedMeal() {
  const onAnswer = jest.fn();
  const request: DialogRequest = {
    title: 'You have an unfinished meal',
    message: 'Starting something else discards it.',
    actions: [
      { label: 'Open it', onPress: () => onAnswer('Open it') },
      { label: 'Discard it', role: 'destructive', onPress: () => onAnswer('Discard it') },
      { label: 'Keep it', role: 'cancel', onPress: () => onAnswer('Keep it') },
    ],
  };
  return { request, onAnswer };
}

// Nothing is laid out here. These tests hold what it rests on that every answer can be reached: where the card has to
// end, what scrolls when it is not high enough, and that each answer is there to be pressed.
describe('a dialog that needs more room than the window has', () => {
  /** The window of the app on a small phone, and when two apps share its screen. */
  const SMALL_PHONE = 640;
  const HALF_OF_IT = 320;
  const THREE_BUTTON_BAR = { ...NO_BARS, top: 24, bottom: 48 };

  const card = () => screen.container.queryAll((node) => node.props.accessibilityViewIsModal === true)[0]!;
  const scroller = () => screen.container.queryAll((node) => node.type === 'RCTScrollView')[0]!;
  const answersIn = (part: TestInstance) => within(part).queryAllByRole('button').map((button) => button.props.accessibilityLabel as string);
  /** The card stands in the middle of the window, so this much of the window is left above it and below it. */
  const leftAround = (height: number) => (height - Number(StyleSheet.flatten<ViewStyle>(card().props.style)?.maxHeight)) / 2;

  it.each([
    ['at the bottom', THREE_BUTTON_BAR, 48],
    ['at the top', { ...NO_BARS, top: 59, bottom: 34 }, 59],
  ])('stops as far from the deeper bar of the phone, %s, as it is from the sides', async (_where, bars, deeper) => {
    await ask(unfinishedMeal().request, { height: SMALL_PHONE, bars });
    expect(card().parent).toHaveStyle({ flex: 1, justifyContent: 'center', padding: space.xl });
    expect(leftAround(SMALL_PHONE)).toBe(deeper + space.xl);
  });

  it('follows the window when that changes while the question is open', async () => {
    await ask(unfinishedMeal().request, { bars: THREE_BUTTON_BAR });
    expect(leftAround(HEIGHT)).toBe(48 + space.xl);
    await fireEvent(screen.getByTestId('window', { includeHiddenElements: true }), 'insetsChange', { nativeEvent: windowOf(SMALL_PHONE, THREE_BUTTON_BAR) });
    expect(leftAround(SMALL_PHONE)).toBe(48 + space.xl);
    expect(card().parent).toHaveStyle({ minHeight: SMALL_PHONE });
  });

  // Android gives the window of a dialog its full height only after it is there. A dialog that went by that one would open
  // too high, with a strip at the bottom of the screen that is not dimmed, and then jump into its place.
  it('stands where it stays from the start, however high its own window is at first', async () => {
    await ask(unfinishedMeal().request, { bars: THREE_BUTTON_BAR });
    expect(card().parent).toHaveStyle({ minHeight: HEIGHT });
  });

  it('scrolls the words, and keeps the answers in place under them', async () => {
    await ask(unfinishedMeal().request, { height: SMALL_PHONE, bars: THREE_BUTTON_BAR });
    expect(within(scroller()).getByRole('header', { name: 'You have an unfinished meal' })).toBeOnTheScreen();
    expect(within(scroller()).getByText('Starting something else discards it.')).toBeOnTheScreen();
    expect(answersIn(scroller())).toEqual([]);
    expect(answersIn(card())).toEqual(['Open it', 'Discard it', 'Keep it']);
  });

  it('scrolls the answers along in a window that can be too low for them alone', async () => {
    await ask(unfinishedMeal().request, { height: HALF_OF_IT, bars: THREE_BUTTON_BAR });
    expect(within(scroller()).getByRole('header', { name: 'You have an unfinished meal' })).toBeOnTheScreen();
    expect(answersIn(scroller())).toEqual(['Open it', 'Discard it', 'Keep it']);
    expect(answersIn(card())).toEqual(['Open it', 'Discard it', 'Keep it']);
  });

  it.each([SMALL_PHONE, HALF_OF_IT])('takes each of its answers in a window that is %d high', async (height) => {
    const { request, onAnswer } = unfinishedMeal();
    await ask(request, { height, bars: THREE_BUTTON_BAR });
    for (const answer of ['Open it', 'Discard it', 'Keep it']) {
      await press(answer);
      expect(onAnswer).toHaveBeenLastCalledWith(answer);
      expect(screen.queryByText('You have an unfinished meal')).toBeNull();
      await press('Ask');
    }
    expect(onAnswer).toHaveBeenCalledTimes(3);
  });

  // An answer that scrolls along would otherwise need a second tap while the keyboard is open: the first one only closes that.
  it('lies still while everything fits, and takes the first tap on an answer', async () => {
    await ask(unfinishedMeal().request);
    expect(scroller()).toHaveProp('alwaysBounceVertical', false);
    expect(scroller()).toHaveProp('keyboardShouldPersistTaps', 'handled');
  });
});

describe('a dialog without its provider', () => {
  it('fails with words that say what is missing', async () => {
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(render(<Asker request={{ title: 'Delete this meal?' }} />)).rejects.toThrow('useDialog needs a DialogProvider above it');
    quiet.mockRestore();
  });
});
