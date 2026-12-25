import { createContext, useRef, type ReactNode, type RefObject } from 'react';
import { ScrollView, type ScrollViewInstance, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import { space } from './theme';

/** A field with all that belongs to it: its label, the note below it, a button for what was typed. */
type FieldArea = RefObject<ViewInstance | null>;

interface Typing {
  /** Somebody is typing in this field and should see all of it. */
  show: (field: FieldArea) => void;
  leave: (field: FieldArea) => void;
}

/** How a field tells the page around it that somebody types there. */
export const TypingContext = createContext<Typing | undefined>(undefined);

/** Between a field that is typed in and the keyboard or the footer below it. */
const ROOM = space.md;

interface PageScrollProps {
  children: ReactNode;
  /** The look of the content, not of the window it moves in. */
  style: StyleProp<ViewStyle>;
  scrollRef?: RefObject<ScrollViewInstance | null>;
}

/** The part of a screen that scrolls. It never shows less than a full page of what there is, and keeps the field in view that somebody types in. */
export function PageScroll({ children, style, scrollRef }: PageScrollProps) {
  const own = useRef<ScrollViewInstance>(null);
  const scroll = scrollRef ?? own;
  const place = useRef({ offset: 0, height: 0, contentHeight: 0 });
  const isDragged = useRef(false);
  const typedIn = useRef<FieldArea>(undefined);

  // Android looks after this for a page that is in view. One behind another tab or screen would come back scrolled past its end.
  const comeBack = () => {
    const { offset, height, contentHeight } = place.current;
    const furthest = Math.max(0, contentHeight - height);
    if (offset <= furthest) return;
    scroll.current?.scrollTo({ y: furthest, animated: false });
    place.current.offset = furthest;
  };

  // The phone itself brings no more than the box of the field into view, with its lower edge right on the keyboard or the footer.
  const showField = () => {
    const content = scroll.current?.getInnerViewRef();
    const field = typedIn.current?.current;
    // Whoever is moving the page by hand wants to see something else.
    if (!content || !field || isDragged.current) return;
    field.measureLayout(content, (_left, top, _width, height) => {
      // On a small phone there may be no room for all of it. What was typed is at its beginning.
      const y = Math.min(top, top + height + ROOM - place.current.height);
      if (y > place.current.offset) scroll.current?.scrollTo({ y, animated: true });
    });
  };
  const typing: Typing = {
    show: (field) => {
      // A tap into a field is the end of any earlier drag. Android does not say so when a gesture of the phone itself has cut it short.
      if (typedIn.current !== field) isDragged.current = false;
      typedIn.current = field;
      showField();
    },
    leave: (field) => {
      if (typedIn.current === field) typedIn.current = undefined;
    },
  };

  return (
    <TypingContext value={typing}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={style}
        scrollEventThrottle={16}
        onScroll={({ nativeEvent }) => {
          place.current.offset = nativeEvent.contentOffset.y;
        }}
        onScrollBeginDrag={() => {
          isDragged.current = true;
        }}
        onScrollEndDrag={() => {
          isDragged.current = false;
        }}
        onLayout={({ nativeEvent: { layout } }) => {
          const isSmaller = layout.height < place.current.height;
          place.current.height = layout.height;
          // Smaller is when the keyboard has opened, or the footer needs more room.
          if (isSmaller) showField();
          else comeBack();
        }}
        onContentSizeChange={(_width, height) => {
          place.current.contentHeight = height;
          comeBack();
        }}>
        {children}
      </ScrollView>
    </TypingContext>
  );
}
