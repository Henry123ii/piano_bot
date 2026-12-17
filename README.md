# HKU Piano Companion · v2.3.1

> **Please don’t circulate this extension or its download link in the HKU music community.** Practice rooms are already hard to book. If enough people use a booking bot, students booking by hand could end up with almost no chance of getting a room. I’d hate for anyone to feel they need a bot just to practise.

I made this because I kept having to plan my day around the moment a piano room became available. Most weeks I just wanted the same hour to practise, and I was typing the same details into the same form every time.

It started as a small script. Now it’s an Edge extension where I can pick a room for a one-off session or save my usual times for the week.

## How I use it

For a **one-off booking**, I pick a room and an hour, review the details and confirm. The extension opens a separate Edge window, fills in the form and waits for the release time. I can keep working in my original window, though I still need to step in if a CAPTCHA challenge appears.

For **weekly practice**, I save a timetable. By default I get reminders and decide whether to go ahead each time. If I switch on automatic booking, it checks my login about 30 minutes before release and warns me if I need to sign in again. It can then try my saved bookings without asking me each week.

Afterwards I can read the portal’s reply in the log. If the portal clearly rejects the booking for a reason that might be fixed by trying again, the extension can make one more attempt. If the result is unclear, I check HKUFBS myself to avoid booking twice.

## Trying it out

1. Extract the ZIP and open `edge://extensions` in Microsoft Edge.
2. Enable **Developer mode**, click **Load unpacked** and select the folder containing `manifest.json`.
3. Open **Portal login**, sign in and fill in your details under **Reservation**.
4. Tick **Test only** for a rehearsal. It’s off by default, so check before confirming.

Keep Edge running and your computer awake for scheduled bookings. This is an unofficial student project. Check HKU’s booking rules before using it. A room is never guaranteed.

The [full guide](USER_GUIDE.md) covers updates, permissions and scheduling. The [privacy notes](SECURITY.md) explain what stays on your device.

## How it grew

One of the more useful lessons came from a checkbox. It passed a clean-install test, but when I tried to turn on automatic booking, it looked like nothing happened. A warning could appear way up the page, out of sight. In v2.3.1 the explanation appears beside the switch.

I kept a [development diary](HKU_Piano_Companion_Development_Case_Study.txt) about working with AI on this project, including what went wrong, what I changed and how I tested it. There’s also a [short changelog](CHANGELOG.md) and a [test report](TEST_REPORT.md).
