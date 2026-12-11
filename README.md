# Capped

A simple shared budgeting app focused on spending. Built with React, Vite and Firebase (phone auth + Firestore).

## How it works

- **Sign in** with just a phone number (SMS code).
- **Budget groups**: create one or more groups (the first sign-in leads straight to creating one), or join with a 6-character code from the host. Hosts can add a password and set how many people can join (default 2).
- **Categories**: each has a name, a budget per period, an optional description, an icon, an icon color and a card color. Everyone in the group shares the same balance. Tap a category (on the spending page or in group settings) to see its spending history.
- **Flex**: every group gets an automatic Flex category at the end. Its budget is the group's income (everyone's income in a shared group, converted to the budget period) minus what all the categories budget. Spending on Flex comes out of that money. If the categories budget more than the income, Flex is $0 and its history says by how much. Flex isn't stored: its spending uses the category id `flex` (entries from the older ids `excess`, `total` and `leeway` count as Flex).
- **Records & stats**: before each reset (Reset now, a new reset date, or the end of a daily/weekly/monthly/yearly cycle) the finished cycle is saved. Group settings → **Records & stats** opens a page for everyone in the group: pick the current cycle or any saved one to see how it compares with the one before ("You spent 12% less than in October"; a cycle in progress is compared per day), tiles for spent, left, per day and top category, each category against its budget (blue within budget, amber over 80%, red over budget, with a label), who spent what, a table of the categories, and a column chart and table of every cycle. Cycles that end on their own are saved the next time someone in the group opens the app, with the categories' budgets at that time.
- **Timeframe**: budgets reset daily, weekly, monthly or yearly, on a date you pick, or never (tap **Reset now** in group settings whenever you want a fresh start). Your income is required: after your name, Capped asks for it, and Profile won't let you clear it. Set it once and every group uses it, converted to that group's budget period; you can set a different amount in any one group. The group shows everyone's combined income.
- **Spending page**: pick an amount (type it, or hold − / +), swipe or tap through the category cards (the list goes round: after the last card comes the first), and tap **Spend**. You can undo right after. Today's date and the month show at the top (choose what's shown in App settings); tap the date to log spending on an earlier day in the current budget period.
  - Top left: your profile and app settings (Sign out at the top left; a profile card with your photo, name and phone number, edited in place; your income; a Device / Light / Dark slider; default group).
  - Top right: group settings (categories, currency, timeframe, income; **Activity** opens everything spent this period, by day, with who spent it). The **Group** menu there holds the group name, Default (open this group first), **Members** (spots, members, and the invite code to share), **Password** (host only: add, change or remove), and delete or leave.
  - Photos under the group name: tap one to see that person's spending in the group and which category each entry was in. You can delete your own entries; the host can delete anyone's.
  - After you tap **Spend**, the amount flies from the number onto the selected card and the card bounces.
  - Group name at the top: swipe it, or use the arrows, to switch groups (it goes round from the last group to the first) (the page below the header slides left or right).
  - The footer shows what's left in total (every card added up, Flex included), what's been spent, the next reset and income.
  - Top middle **+**: add a category to this group, create a new group, or join one with a code.
  - Tap the selected card (the clock in its corner) to see that category's spending history.
  - The page fits on one screen. On shorter screens it shrinks text and spacing step by step, moves the card icon beside its name and hides extras (descriptions, the second footer line); it only scrolls on very small or sideways screens.

### On big screens

When the window is at least 1200px wide, Profile, Spending and Group settings show side by side as three columns, so there's no need to tap between them. The Profile column tightens step by step (hints first, then spacing, then control sizes) so it fits the screen without scrolling. Switching groups in the middle column switches the Group settings column too. Smaller windows show one page at a time as before.

### On your phone

Capped works in mobile browsers and can be added to the home screen as an app:

- **iPhone / iPad (Safari):** Share → **Add to Home Screen**. It opens full screen with its own icon.
- **Android (Chrome):** menu → **Add to Home screen** / **Install app**.

The home-screen app needs the site served over HTTPS (Firebase Hosting does this).

## Setup

1. `npm install`
2. In the Firebase console for the **capped-budget** project:
   - **Authentication → Sign-in method**: enable **Phone**. Optionally add test phone numbers for development.
   - **Firestore Database**: create a database.
   - **Project settings → Your apps**: add a Web app and copy its config.
   - **Authentication → Settings → SMS region policy**: allow every country your users' phone numbers are from. Texts to any other country are refused.
3. Copy `.env.example` to `.env.local` and fill in the values.
4. Deploy the security rules: `npx firebase login`, then `npx firebase deploy --only firestore`
5. `npm run dev`

### Signing in on localhost

There are three ways to sign in while developing. The first two use your real Firebase project; the
sign-in page shows a **Local sign-in** switch for them (only in `npm run dev`, never in a production build).

- **Test numbers** (`VITE_AUTH_TEST_MODE=true` starts here): in **Authentication → Sign-in method → Phone → Phone numbers for testing**, add a number and a 6-digit code, for example `+1 650-555-1234` / `123456`. Sign in with that number and code. No text is sent, and any other number is refused with a message saying so.
- **Real texts**: any number gets a real text after the “I’m not a robot” check. Firebase sometimes rejects that check on `localhost` (`auth/invalid-app-credential`); if it does, test real texts on the deployed site. Use `http://localhost:5173`, not `127.0.0.1` (only `localhost` is an authorized domain by default).
- **Emulators** (no Firebase project, nothing real is touched): run `npm run emulators` in one terminal and `npm run dev:emulators` in another. Any number works; after **Send code** the code is shown on screen with a **Fill in** button. The data disappears when the emulators stop.

The switch remembers your choice in this browser.

### Deploy to Firebase

```sh
npx firebase login   # once
npm run deploy
```

`npm run deploy` builds the app and deploys hosting plus the Firestore rules and indexes to `capped-budget`. The build reads the Firebase web settings from `.env.production` (public values, safe to commit).

#### From GitHub (deploy pipeline)

`.github/workflows/deploy.yml` runs the rules tests and then `npm run deploy` on every push to `main`. You can also start it by hand: **Actions → Deploy → Run workflow** on `main` (it won’t deploy other branches). If the rules tests fail, nothing is deployed.

One-time setup:

1. In Google Cloud console → IAM & Admin → Service accounts (project `capped-budget`), create a service account with the roles **Firebase Admin** and **Service Usage Consumer**, and create a JSON key for it.
2. In the GitHub repository → Settings → Secrets and variables → Actions, add a secret named `FIREBASE_SERVICE_ACCOUNT` with the whole JSON key as its value. Then delete the downloaded key file.

Add your hosting domain under **Authentication → Settings → Authorized domains** if it isn't there already.

## Local development without a Firebase project

The emulators need Java 21+.

```sh
npm run emulators        # terminal 1: Auth + Firestore emulators (UI at http://127.0.0.1:4000)
npm run dev:emulators    # terminal 2: app wired to the emulators
```

No real SMS is sent: the code shows in the emulator terminal and in the Auth tab of the emulator UI.

## Security rules tests

```sh
npm run test:rules
```

Covers group creation, join codes, passwords, member limits, leaving and removing members, member-only data, and deleting a group.

## Data model

| Path | Contents |
| --- | --- |
| `users/{uid}` | name, phone, photoURL (small data URL), defaultGroupId, theme, dateDisplay |
| `groups/{gid}` | name, ownerId, members[], maxMembers, currency, timeframe (day/week/month/year/date/manual), periodStartAt, resetAt, code, hasPassword, archivedUntil (cycles saved up to here), incomes{uid: amount} (a member's own amount for this group), profileIncomes{uid: {amount, per}} (copied from their profile) |
| `groups/{gid}/categories/{id}` | name, budget, description, order, icon, iconColor, color (card color) |
| `users/{uid}/private/finance` | income {amount, per}: the profile income, readable only by its owner |
| `groups/{gid}/transactions/{id}` | uid, categoryId, amount, createdAt |
| `groups/{gid}/periods/{startMs}` | a saved cycle: start, end, timeframe, currency, income, budgeted, categories[{id, name, icon, budget, spent}], flex{budget, spent}, other (deleted categories), spent, entries, members{uid: amount}, reason, savedBy, savedAt. Members read and write them; only the host deletes |
| `groups/{gid}/secret/config` | passwordHash (host only) |
| `groups/{gid}/joins/{uid}` | join ticket; the rules check the password when it is written |
| `joinCodes/{code}` | groupId, name, hasPassword (lookup by code only) |
