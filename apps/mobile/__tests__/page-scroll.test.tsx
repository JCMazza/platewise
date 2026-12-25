import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { ScrollView, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { TestInstance } from 'test-renderer';
import { Button, Field } from '@/ui/controls';
import { Screen } from '@/ui/layout';
import { AppText } from '@/ui/text';

// Jest lays nothing out and scrolls nothing. These tests say where everything is, as the phone would, and see where the page is
// asked to go.

/** One function for every scroll view, and for every view, that there is in a test. */
const scrollTo = jest.spyOn(ScrollView.prototype as ScrollViewInstance, 'scrollTo');
const contentOf = jest.spyOn(ScrollView.prototype as ScrollViewInstance, 'getInnerViewRef');
const measureIn = jest.spyOn(View.prototype as ViewInstance, 'measureLayout');

/** Where the field on the page is, with its label, its note and its button. */
let field = { top: 0, height: 0 };
const CONTENT = {} as ViewInstance;

beforeEach(() => {
  scrollTo.mockClear();
  contentOf.mockReturnValue(CONTENT);
  measureIn.mockImplementation((relativeTo, onSuccess) => {
    expect(relativeTo).toBe(CONTENT);
    onSuccess(0, field.top, 320, field.height);
  });
});

afterAll(() => jest.restoreAllMocks());

const PHONE = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 24, right: 0, bottom: 0, left: 0 } };
const open = (shown: ReactElement) => render(<SafeAreaProvider initialMetrics={PHONE}>{shown}</SafeAreaProvider>);

const page = () => screen.container.queryAll(({ props }) => props.contentContainerStyle !== undefined)[0]!;
const box = (height: number) => ({ nativeEvent: { layout: { x: 0, y: 0, width: 360, height } } });
/** How much of the page is in view. It gets less when the keyboard opens, and more when that is put away. */
const showsOf = (height: number) => fireEvent(page(), 'layout', box(height));
const isLong = (height: number) => fireEvent(page(), 'contentSizeChange', 360, height);
const isScrolledTo = (y: number) => fireEvent.scroll(page(), { nativeEvent: { contentOffset: { x: 0, y } } });

describe('a page that gets shorter', () => {
  beforeEach(async () => {
    await open(
      <Screen>
        <AppText>Nothing logged yet</AppText>
      </Screen>,
    );
    await showsOf(600);
    await isLong(2000);
  });

  it.each([
    ['the furthest place that still shows a full page', 900, 300],
    ['its top when all of it fits', 400, 0],
  ])('comes back to %s, without a movement', async (_place, height, y) => {
    await isScrolledTo(1400);
    await isLong(height);
    expect(scrollTo.mock.calls).toEqual([[{ y, animated: false }]]);
  });

  it('stays where it is as long as there is a full page to see', async () => {
    await isScrolledTo(300);
    await isLong(900);
    await isLong(1500);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  // All pages make room for the keyboard, also the one behind the screen that somebody types in.
  it('comes back as well when it got shorter behind a keyboard that is then put away', async () => {
    await showsOf(300);
    await isScrolledTo(400);
    await isLong(700);
    expect(scrollTo).not.toHaveBeenCalled();
    await showsOf(600);
    expect(scrollTo.mock.calls).toEqual([[{ y: 100, animated: false }]]);
  });

  // The phone may take a moment to say that the page has moved.
  it('is not moved again from where it came back to, whatever is added and taken away below', async () => {
    await isScrolledTo(1400);
    await isLong(900);
    scrollTo.mockClear();
    await isLong(1500);
    await isLong(1200);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});

describe('a field that somebody types in', () => {
  const input = () => screen.getByLabelText('Barcode number');
  /** The view around a part of the field whose height the page goes by. */
  const around = (part: TestInstance) => {
    let view = part;
    while (view.props.onLayout === undefined) view = view.parent!;
    return view;
  };
  /** The field takes this much room now, with all that belongs to it. */
  const isHigh = (height: number) => {
    field.height = height;
    return fireEvent(around(input()), 'layout', box(height));
  };

  beforeEach(async () => {
    field = { top: 500, height: 100 };
    await open(
      <Screen footer={<Button label="Add to diary" onPress={() => undefined} />}>
        <Field label="Barcode number" hint="The digits below the bars" below={<Button label="Look up" onPress={() => undefined} />} />
      </Screen>,
    );
    await showsOf(700);
    await isLong(1000);
    await isHigh(100);
  });

  it('comes to stand clear of the keyboard with all that belongs to it when that opens', async () => {
    for (const part of [screen.getByText('Barcode number'), screen.getByText('The digits below the bars'), screen.getByRole('button', { name: 'Look up' })]) {
      expect(around(part)).toBe(around(input()));
    }
    await fireEvent(input(), 'focus');
    expect(scrollTo).not.toHaveBeenCalled();
    await showsOf(400);
    // Its lower edge is at 600, and 12 points of the page are left below it.
    expect(scrollTo.mock.calls).toEqual([[{ y: 212, animated: true }]]);
  });

  it('comes to stand clear of a keyboard that is open already', async () => {
    await showsOf(400);
    await fireEvent(input(), 'focus');
    expect(scrollTo.mock.calls).toEqual([[{ y: 212, animated: true }]]);
  });

  it('does so again when a reason comes up below it', async () => {
    await showsOf(400);
    await fireEvent(input(), 'focus');
    await isScrolledTo(212);
    scrollTo.mockClear();
    await isHigh(140);
    expect(scrollTo.mock.calls).toEqual([[{ y: 252, animated: true }]]);
  });

  it('is left alone while it stays as high as it is, or gets lower', async () => {
    await showsOf(400);
    await fireEvent(input(), 'focus');
    scrollTo.mockClear();
    // The phone rounds to its pixels, which changes a little with every place on the page.
    await isHigh(100.3);
    await isHigh(80);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('is never scrolled past its beginning, however little room there is', async () => {
    await showsOf(80);
    await fireEvent(input(), 'focus');
    expect(scrollTo.mock.calls).toEqual([[{ y: 500, animated: true }]]);
  });

  it('stays where it is when all of it is in view', async () => {
    await showsOf(400);
    await isScrolledTo(300);
    await fireEvent(input(), 'focus');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('does not pull at a page that somebody moves by hand', async () => {
    await fireEvent(input(), 'focus');
    await fireEvent(page(), 'scrollBeginDrag');
    await showsOf(400);
    await isHigh(140);
    expect(scrollTo).not.toHaveBeenCalled();
    await fireEvent(page(), 'scrollEndDrag');
    expect(scrollTo).not.toHaveBeenCalled();
    await isHigh(160);
    expect(scrollTo.mock.calls).toEqual([[{ y: 272, animated: true }]]);
  });

  // The gesture that leaves the app starts on the page as well, and the page never hears of its end.
  it('comes into view after a drag that the phone took over', async () => {
    await showsOf(400);
    await fireEvent(page(), 'scrollBeginDrag');
    await fireEvent(input(), 'focus');
    expect(scrollTo.mock.calls).toEqual([[{ y: 212, animated: true }]]);
  });

  it('is an ordinary part of the page again once it is left', async () => {
    await fireEvent(input(), 'focus');
    await fireEvent(input(), 'blur');
    await showsOf(400);
    await isHigh(140);
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
