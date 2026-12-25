import app from '../app.json';

// The store and the phone show a list of what an app may do before anybody has opened it. Libraries put entries on that list for
// things this app never does, such as reading the whole photo library, and the privacy notes promise that it does not.

describe('the Android app', () => {
  it.each([
    ['listen to the microphone', ['RECORD_AUDIO']],
    ['draw over other apps', ['SYSTEM_ALERT_WINDOW']],
    ['read or change the files on the phone', ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE']],
    ['use the fingerprint reader', ['USE_BIOMETRIC', 'USE_FINGERPRINT']],
  ])('does not ask to %s', (_what, permissions) => {
    const blocked = app.expo.android.blockedPermissions;
    expect(blocked).toEqual(expect.arrayContaining(permissions.map((name) => `android.permission.${name}`)));
  });
});
