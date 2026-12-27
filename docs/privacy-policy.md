# Platewise privacy notes

Last updated: December 27, 2026

In short:

- Your diary is stored on this phone.
- Export or delete it at any time.
- No account and no ads.
- AI analysis is off until you allow it.

## About these notes

Platewise is an early prototype and an experiment, not a finished product. These notes describe how this version of the app works.

## No account and no ads

You do not need an account. Platewise never asks for your name or email address.

There are no ads. Platewise itself has no analytics, no tracking and no crash reporting.

One part is made by Google: on Android, barcodes are read on your phone by a component called ML Kit. Google states that ML Kit may fetch updates from Google, and that it reports to Google how it performs and how it is used. Platewise does not see those reports.

## What is stored on your phone

Your diary is stored on your phone, not on a Platewise server: your meals, their foods and values, and the picture a meal was logged from. So are your target and your settings.

A meal you have not saved yet is kept on your phone too, until you save or discard it, so that it is not lost when your phone closes the app.

The age you enter at the start is not stored. Platewise only remembers whether you are an adult.

Body details (age, height, weight, sex, activity and goal) are stored on your phone only if you use a suggested target. Removing the target does not remove them. Deleting all your data does.

Pictures, videos and exports leave temporary copies in the app’s own storage. Your phone may clear them when it needs space, and “Delete all my data” clears them at once.

If the file of your diary is ever damaged, you can start a new diary. The damaged file and the pictures of its meals then stay on your phone until you use “Delete all my data”.

Nothing is synced. If you remove the app or lose your phone, the diary is gone unless a backup holds a copy.

## Backups

On Android, backup of the app’s data is switched off, so your diary is not copied to your Google account.

On an iPhone, your diary and its pictures, a damaged diary that was kept, a meal you have not saved yet, your target, your settings and your body details can be part of your device backup, in iCloud or on a computer, if you use backups. Your iPhone’s settings decide that, not Platewise.

## AI analysis: what is sent

AI analysis is off until you allow it, and you can turn it off again in Settings. Search, barcodes and entering food yourself work without it.

While it is on, Platewise sends what you give it to analyze: a picture you take, choose or share with the app, or words you type as a description, as a note on a picture or as a correction.

Before a picture is sent, your phone makes it smaller if it is large and saves it as a new image. That removes the location and other details stored in the file.

From a video, three still images are sent. The video itself and its sound are never sent.

When you correct a meal in words, or answer a question the AI asks about it, the foods of that one meal are sent too, with their amounts, their nutrition values and where those values came from.

A random id is sent with each request. Your phone creates it the first time you use AI analysis and keeps it in its secure storage. It is not derived from your device or linked to you, and it only serves to limit how often the service is used. Deleting your data in the app does not remove it.

## AI analysis: where it goes

What is sent goes to the Platewise server and from there to Anthropic, the company behind the Claude AI models.

The server does not store your pictures, your words or the foods of a meal. It holds them only while it works on your request.

To limit use, the server counts requests per random id and per network address. The counts are kept in memory only. They start again each day and are gone when the server restarts.

Anthropic gets your pictures and words from the server, not from your phone. It sees neither your network address nor the random id.

Anthropic handles what it receives under its own terms. According to those terms, it normally deletes it within 30 days. It may keep for longer what it flags as breaking its usage rules, and what the law requires it to keep.

## What is never sent

The rest of your diary, your age and body details and your target are never sent to the Platewise server, to Anthropic or to Open Food Facts. Pictures already in your diary are never sent again.

## Barcodes and food search

A barcode is not analyzed by AI. Your phone sends the number straight to Open Food Facts, a non-profit food database written by volunteers, whether AI analysis is on or off.

Like any website, Open Food Facts sees your network address. The app puts the barcode number and its own name and version in the request, and nothing about you or your diary.

Food search works offline. It uses a list of foods that comes with the app, so what you type in the search box stays on your phone.

## Camera, pictures and microphone

The camera is used only while a camera screen is open, and only after you have allowed it.

Platewise does not use the microphone. Videos are recorded without sound.

You choose pictures and videos in your phone’s own picker. Platewise gets only those and never asks for access to the rest of your library.

Platewise does not ask for your location or your contacts, and it sends no notifications.

## Export and delete

In Settings you can export your diary as a CSV file. The file is made on your phone, and you choose where it goes.

Deleting a meal removes it from the diary together with its picture.

“Delete all my data” in Settings removes your diary, pictures, target, settings and temporary files from your phone. This cannot be undone.

Deleting on your phone cannot recall what was already sent for analysis. Anthropic removes that on its own schedule.

## Age and health

Platewise is for adults aged 18 and over. It asks for your age when you start and relies on your answer.

Platewise gives estimates, not medical advice. Do not use it to dose insulin or to check for allergens. Talk to a doctor or dietitian about a health condition, pregnancy or a big change in how you eat.

## Changes to these notes

When these notes change, the date at the top changes with them.

If what is sent for AI analysis changes, or who receives it, Platewise asks for your permission again before it sends anything.

## Who runs Platewise

There is no company behind Platewise. It is a prototype, and its code is public to read.

In this version, the Platewise server is run by whoever set the app up. During development that is the computer the app is run from, which it reaches over the local network without encryption.

As long as that server has no key for Anthropic, it passes nothing on and answers with sample data, which the app marks as a sample.

Questions are welcome on the project page.

---

Project page: <https://github.com/JCMazza/platewise>

Platewise gives estimates, not medical advice.
