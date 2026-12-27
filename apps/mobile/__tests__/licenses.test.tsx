import { fireEvent, screen } from '@testing-library/react-native';
import { licenseName, packagesOn } from '@/features/legal/licenses';
import { ADULT, goBack, openApp, press } from './support/open-app';

// The page with the licences of the open-source packages in the app, which “How it works” leads to. Whether the list behind it is
// complete is a matter of licenses-list.test.ts.

const HOW_IT_WORKS = 'How it works, Estimates, sources and support';
const LICENSES = 'Open-source licenses, The software this app is built with';
const INTRO = 'Platewise is built from these open-source packages. Tap one to read its license. Not every library inside them is listed.';
const ZUSTAND = /^zustand, MIT License, version \d/;
const MIT_TERMS = /^Permission is hereby granted, free of charge/;

describe('the open-source licences', () => {
  it('open from “How it works”, and the way back leads there again', async () => {
    await openApp(ADULT, '/settings');
    await press(HOW_IT_WORKS);
    await press(LICENSES);
    expect(await screen.findByText(INTRO)).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByText('How an estimate is made')).toBeOnTheScreen();
    expect(screen.queryByText(INTRO)).toBeNull();
  });

  it('show the text of one only when it is asked for, and tell a screen reader whether it is open', async () => {
    await openApp(ADULT, '/licenses');
    const row = await screen.findByRole('button', { name: ZUSTAND });
    expect(row).toBeCollapsed();
    expect(row).toHaveProp('accessibilityHint', 'Opens the license');
    expect(screen.queryByText(MIT_TERMS)).toBeNull();

    await fireEvent.press(row);
    expect(row).toBeExpanded();
    expect(row).toHaveProp('accessibilityHint', 'Closes the license');
    expect(screen.getByText('Copyright (c) 2019 Paul Henschel')).toBeOnTheScreen();
    expect(screen.getByText(MIT_TERMS)).toBeOnTheScreen();

    await fireEvent.press(row);
    expect(row).toBeCollapsed();
    expect(screen.queryByText(MIT_TERMS)).toBeNull();
  });

  it.each(['instrument-sans', 'instrument-serif'])('include that of the typeface in %s', async (name) => {
    await openApp(ADULT, '/licenses');
    await press(new RegExp(`^@expo-google-fonts/${name}, MIT License and SIL Open Font License 1\\.1, version \\d`));
    expect(await screen.findByText(/^Copyright \d+ The Instrument (Sans|Serif) Project Authors/)).toBeOnTheScreen();
    expect(screen.getByText(/^SIL OPEN FONT LICENSE Version 1\.1/)).toBeOnTheScreen();
  });

  it('are those of the packages on this kind of phone', () => {
    const [android, iPhone] = ['android', 'ios'].map((platform) => packagesOn(platform).map(({ name }) => name));
    // The icons on Android are drawn with this font. An iPhone brings its own symbols.
    expect(android).toContain('@expo-google-fonts/material-symbols');
    expect(iPhone).not.toContain('@expo-google-fonts/material-symbols');
    expect(android).toContain('expo');
    expect(iPhone).toContain('expo');
  });

  it('have their names written out', () => {
    const names = ['android', 'ios'].flatMap(packagesOn).flatMap(({ license }) => licenseName(license).split(' and '));
    expect(names).toContain('Apache License 2.0');
    expect(names.filter((name) => !name.includes('License'))).toEqual([]);
  });
});
